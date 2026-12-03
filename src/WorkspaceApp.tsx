import { useEffect, useState } from 'react'
import { format } from 'date-fns'
import { AppShell } from './components/AppShell.tsx'
import { ReviewBanner } from './components/ReviewBanner.tsx'
import { unavailabilityScenario } from './data/mock.ts'
import type { RosterEdit } from './engine/schedule.ts'
import { validateAvailability } from './lib/availability.ts'
import type { EmployeeAvailability } from './lib/availability.ts'
import type { BrandInput, Catalog, CatalogResult, EmployeeInput, PodInput, ProcessInput, SaveResult } from './lib/catalog.ts'
import { removeBrand, removeEmployee, removePod, removeProcess, upsertBrand, upsertEmployee, upsertPod, upsertProcess } from './lib/catalog.ts'
import type { DataStore } from './lib/dataStore.ts'
import { explainDatabaseError } from './lib/dataStore.ts'
import { deleteDraft, saveCatalog, saveDraft, savePublished, saveSettings } from './lib/database.ts'
import type { Workspace } from './lib/database.ts'
import { monthFromKey } from './lib/dates.ts'
import { getDashboardSummary } from './lib/metrics.ts'
import { PAGE_META } from './lib/navigation.ts'
import { validateProcessSettings } from './lib/processSettings.ts'
import type { ProcessSettings } from './lib/processSettings.ts'
import { generatedRoster, priorFor, scheduleInputFrom } from './lib/rosterBuild.ts'
import { applyAvailabilityToDraft, applyCatalogChangeToDraft, applyProcessSettingsToDraft, applyScenarioToDraft, applyStoredEdit, discardDraft, draftGapWarning, publishDraft } from './lib/rosterWorkflow.ts'
import type { StoredRoster } from './lib/storage.ts'
import { BrandsPage } from './pages/BrandsPage.tsx'
import { ConflictsPage } from './pages/ConflictsPage.tsx'
import { DashboardPage } from './pages/DashboardPage.tsx'
import { EmployeesPage } from './pages/EmployeesPage.tsx'
import { RosterPage } from './pages/RosterPage.tsx'
import { SettingsPage } from './pages/SettingsPage.tsx'
import type { ConflictStatus, PageId, Settings } from './types.ts'

export function WorkspaceApp({
  store,
  email,
  onSignOut,
  initial,
}: {
  store: DataStore
  email: string
  onSignOut: () => void
  initial: Workspace
}) {
  const [page, setPage] = useState<PageId>('dashboard')
  const [settings, setSettings] = useState<Settings>(initial.settings)
  const [catalog, setCatalog] = useState<Catalog>(initial.catalog)
  const [publishedRoster, setPublishedRoster] = useState<StoredRoster>(initial.published!)
  const [draftRoster, setDraftRoster] = useState<StoredRoster | null>(initial.draft)
  const [review, setReview] = useState<'draft' | 'published'>(initial.draft ? 'draft' : 'published')
  const [confirmPublish, setConfirmPublish] = useState(false)
  const [notice, setNotice] = useState<{ tone: 'ok' | 'error'; text: string } | null>(
    null,
  )
  const showingDraft = review === 'draft' && draftRoster !== null
  const active = showingDraft && draftRoster ? draftRoster : publishedRoster
  const openConflicts = active.conflicts.filter(conflict => conflict.status === 'open').length
  const rosterMonth = monthFromKey(active.month)
  const displaySettings: Settings = { ...settings, ...active.rules }
  const draftCoverage = draftRoster
    ? getDashboardSummary(
      catalog.employees,
      catalog.brands,
      catalog.processes,
      draftRoster.assignments,
      draftRoster.conflicts,
      catalog.holidays,
      monthFromKey(draftRoster.month),
    )
    : null
  const gapWarning = draftCoverage
    ? draftGapWarning(draftCoverage.openConflicts, draftCoverage.requiredSeats - draftCoverage.filledSeats)
    : null
  const rosterRefs = { published: publishedRoster.assignments, draft: draftRoster?.assignments ?? null }

  useEffect(() => {
    document.title = `${PAGE_META[page].title} · RosterFlow`
  }, [page])

  function inputFor(roster: StoredRoster, nextCatalog: Catalog = catalog) {
    const extra = roster.unavailableApplied
      ? [{ employeeId: unavailabilityScenario.employeeId, dates: unavailabilityScenario.dates }]
      : []
    return scheduleInputFrom(monthFromKey(roster.month), roster.rules, roster.priorAssignments, nextCatalog, extra)
  }

  async function applyCatalogResult(result: CatalogResult): Promise<SaveResult> {
    if (!result.ok) return { saved: false, message: result.message }
    const outcome = applyCatalogChangeToDraft(
      { published: publishedRoster, draft: draftRoster },
      inputFor(draftRoster ?? publishedRoster, result.catalog),
      { summary: result.message },
      {
        employees: result.catalog.employees,
        brands: result.catalog.brands,
        holidays: result.catalog.holidays,
        processesBefore: catalog.processes,
        processesAfter: result.catalog.processes,
      },
    )
    try {
      await saveCatalog(store, result.catalog)
      if (outcome.workspace.draft) await saveDraft(store, outcome.workspace.draft)
      setCatalog(result.catalog)
      if (outcome.workspace.draft) setDraftRoster(outcome.workspace.draft)
      setNotice({ tone: 'ok', text: outcome.message })
      return { saved: true, message: outcome.message }
    } catch (error) {
      const message = explainDatabaseError(error)
      setNotice({ tone: 'error', text: message })
      return { saved: false, message }
    }
  }

  async function generate(month: Date): Promise<SaveResult> {
    const next = generatedRoster(month, settings, catalog, priorFor(month, publishedRoster))
    try {
      await saveDraft(store, next)
      setDraftRoster(next)
      setReview('draft')
      setConfirmPublish(false)
      const message = `Draft created for ${format(month, 'MMMM yyyy')}. The published roster is unchanged.`
      setNotice({ tone: 'ok', text: message })
      return { saved: true, message }
    } catch (error) {
      const message = explainDatabaseError(error)
      setNotice({ tone: 'error', text: message })
      return { saved: false, message }
    }
  }

  async function simulateUnavailability(): Promise<SaveResult> {
    if (!catalog.employees.some(employee => employee.id === unavailabilityScenario.employeeId)) {
      return { saved: false, message: 'Jordan Hale is not in the directory.' }
    }
    if (draftRoster && draftRoster.month !== '2026-12') {
      return { saved: false, message: 'Discard the open draft before marking Jordan Hale unavailable on a December draft.' }
    }
    const month = monthFromKey('2026-12')
    const source = draftRoster ?? generatedRoster(month, settings, catalog, priorFor(month, publishedRoster))
    const next = applyScenarioToDraft(
      { published: publishedRoster, draft: draftRoster },
      source,
      scheduleInputFrom(month, source.rules, source.priorAssignments, catalog, [
        { employeeId: unavailabilityScenario.employeeId, dates: unavailabilityScenario.dates },
      ]),
      { name: unavailabilityScenario.name, dates: unavailabilityScenario.dates, processId: 'sable-ret' },
    )
    if (!next.draft || next.draft === draftRoster) {
      return { saved: false, message: 'The December draft was not changed.' }
    }
    try {
      await saveDraft(store, next.draft)
      setDraftRoster(next.draft)
      setReview('draft')
      setConfirmPublish(false)
      setNotice({ tone: 'ok', text: next.draft.scenarioSummary ?? 'Draft updated.' })
      return { saved: true, message: next.draft.scenarioSummary ?? 'Draft updated.' }
    } catch (error) {
      const message = explainDatabaseError(error)
      setNotice({ tone: 'error', text: message })
      return { saved: false, message }
    }
  }

  async function editCell(edit: RosterEdit): Promise<SaveResult> {
    const result = applyStoredEdit(active, inputFor(active), edit)
    if (!result.saved) return { saved: false, message: result.message }
    try {
      if (showingDraft) {
        await saveDraft(store, result.roster)
        setDraftRoster(result.roster)
      } else {
        await savePublished(store, result.roster)
        setPublishedRoster(result.roster)
      }
      return { saved: true, message: result.message }
    } catch (error) {
      const message = explainDatabaseError(error)
      setNotice({ tone: 'error', text: message })
      return { saved: false, message }
    }
  }

  async function updateConflict(id: string, status: ConflictStatus): Promise<SaveResult> {
    const next = {
      ...active,
      conflicts: active.conflicts.map(conflict => (conflict.id === id ? { ...conflict, status } : conflict)),
    }
    try {
      if (showingDraft) {
        await saveDraft(store, next)
        setDraftRoster(next)
      } else {
        await savePublished(store, next)
        setPublishedRoster(next)
      }
      return { saved: true, message: 'Conflict status saved to the database.' }
    } catch (error) {
      const message = explainDatabaseError(error)
      setNotice({ tone: 'error', text: message })
      return { saved: false, message }
    }
  }

  async function confirmPublishRoster(): Promise<SaveResult> {
    const next = publishDraft({ published: publishedRoster, draft: draftRoster })
    try {
      await savePublished(store, next.published)
      await deleteDraft(store)
      setPublishedRoster(next.published)
      setDraftRoster(null)
      setReview('published')
      setConfirmPublish(false)
      const message = 'Published roster saved to the shared database.'
      setNotice({ tone: 'ok', text: message })
      return { saved: true, message }
    } catch (error) {
      const message = explainDatabaseError(error)
      setNotice({ tone: 'error', text: message })
      return { saved: false, message }
    }
  }

  async function saveEmployeeAvailability(employeeId: string, value: EmployeeAvailability): Promise<SaveResult> {
    const person = catalog.employees.find(employee => employee.id === employeeId)
    const stored = validateAvailability(value)
    if (!stored.ok || !person) return { saved: false, message: stored.ok ? 'That employee is not in the directory.' : stored.message }
    const next: Catalog = {
      ...catalog,
      employees: catalog.employees.map(employee => employee.id === employeeId
        ? { ...employee, weeklyOff: stored.value.weeklyOff, leaveDates: stored.value.leaveDates, compOffDates: stored.value.compOffDates }
        : employee),
    }
    const outcome = applyAvailabilityToDraft(
      { published: publishedRoster, draft: draftRoster },
      inputFor(draftRoster ?? publishedRoster, next),
      { employeeId, name: person.name, ...stored.value },
    )
    try {
      await saveCatalog(store, next)
      if (outcome.workspace.draft) await saveDraft(store, outcome.workspace.draft)
      setCatalog(next)
      if (outcome.workspace.draft) setDraftRoster(outcome.workspace.draft)
      setNotice({ tone: 'ok', text: outcome.message })
      return { saved: true, message: outcome.message }
    } catch (error) {
      const message = explainDatabaseError(error)
      setNotice({ tone: 'error', text: message })
      return { saved: false, message }
    }
  }

  async function saveProcessCalendar(processId: string, value: ProcessSettings): Promise<SaveResult> {
    const process = catalog.processes.find(entry => entry.id === processId)
    const stored = validateProcessSettings(value)
    if (!stored.ok || !process) return { saved: false, message: stored.ok ? 'That process is not in the directory.' : stored.message }
    const merged = catalog.processes.map(entry => entry.id === processId ? { ...entry, ...stored.value } : entry)
    const next: Catalog = { ...catalog, processes: merged }
    const change = { processId, name: `${catalog.brands.find(brand => brand.id === process.brandId)?.name ?? process.brandId} ${process.name}`, ...stored.value }
    const catalogs = {
      employees: catalog.employees,
      brands: catalog.brands,
      holidays: catalog.holidays,
      processesBefore: catalog.processes,
      processesAfter: merged,
    }
    const outcome = applyProcessSettingsToDraft(
      { published: publishedRoster, draft: draftRoster },
      inputFor(draftRoster ?? publishedRoster, next),
      change,
      catalogs,
    )
    try {
      await saveCatalog(store, next)
      if (outcome.workspace.draft) await saveDraft(store, outcome.workspace.draft)
      setCatalog(next)
      if (outcome.workspace.draft) setDraftRoster(outcome.workspace.draft)
      setNotice({ tone: 'ok', text: outcome.message })
      return { saved: true, message: outcome.message }
    } catch (error) {
      const message = explainDatabaseError(error)
      setNotice({ tone: 'error', text: message })
      return { saved: false, message }
    }
  }

  function saveEmployeeRecord(input: EmployeeInput) {
    return applyCatalogResult(upsertEmployee(catalog, input))
  }

  function deleteEmployee(employeeId: string) {
    return applyCatalogResult(removeEmployee(catalog, employeeId, rosterRefs))
  }

  function savePodRecord(input: PodInput) {
    return applyCatalogResult(upsertPod(catalog, input))
  }

  function deletePod(podId: string) {
    return applyCatalogResult(removePod(catalog, podId))
  }

  function saveBrandRecord(input: BrandInput) {
    return applyCatalogResult(upsertBrand(catalog, input))
  }

  function deleteBrand(brandId: string) {
    return applyCatalogResult(removeBrand(catalog, brandId))
  }

  function saveProcessRecord(input: ProcessInput) {
    return applyCatalogResult(upsertProcess(catalog, input))
  }

  function deleteProcess(processId: string) {
    return applyCatalogResult(removeProcess(catalog, processId, rosterRefs))
  }

  async function cancelDraft(): Promise<SaveResult> {
    try {
      await deleteDraft(store)
      const next = discardDraft({ published: publishedRoster, draft: draftRoster })
      setDraftRoster(next.draft)
      setReview('published')
      setConfirmPublish(false)
      const message = 'Draft discarded. The published roster is unchanged.'
      setNotice({ tone: 'ok', text: message })
      return { saved: true, message }
    } catch (error) {
      const message = explainDatabaseError(error)
      setNotice({ tone: 'error', text: message })
      return { saved: false, message }
    }
  }

  async function saveWorkspaceSettings(next: Settings): Promise<SaveResult> {
    try {
      await saveSettings(store, next)
      setSettings(next)
      const message = 'Saved to the shared database. The next Generate roster uses these rules. The published roster keeps the rules it was built with.'
      setNotice({ tone: 'ok', text: message })
      return { saved: true, message }
    } catch (error) {
      const message = explainDatabaseError(error)
      setNotice({ tone: 'error', text: message })
      return { saved: false, message }
    }
  }

  return (
    <AppShell
      page={page}
      onNavigate={setPage}
      openConflicts={openConflicts}
      organisation={settings.organisation}
      site={settings.site}
      timezone={settings.timezone}
      userEmail={email}
      onSignOut={onSignOut}
    >
      <div className="space-y-6">
        {notice && (
          <p
            role={notice.tone === 'error' ? 'alert' : undefined}
            className={`rounded-lg px-3 py-2 text-sm ${notice.tone === 'error' ? 'bg-rose-50 text-rose-900' : 'bg-emerald-50 text-emerald-900'}`}
          >
            {notice.text}
          </p>
        )}
        <ReviewBanner
          mode={showingDraft ? 'draft' : 'published'}
          draftLabel={draftRoster ? format(monthFromKey(draftRoster.month), 'MMMM yyyy') : null}
          publishedLabel={format(monthFromKey(publishedRoster.month), 'MMMM yyyy')}
          warning={showingDraft ? gapWarning : null}
          onShowDraft={() => { setReview('draft'); setConfirmPublish(false) }}
          onShowPublished={() => { setReview('published'); setConfirmPublish(false) }}
        />
        {page === 'dashboard' && (
          <DashboardPage
            assignments={active.assignments}
            conflicts={active.conflicts}
            employees={catalog.employees}
            brands={catalog.brands}
            processes={catalog.processes}
            holidays={catalog.holidays}
            rosterMonth={rosterMonth}
            settings={displaySettings}
            source={showingDraft ? 'draft' : 'published'}
            onNavigate={setPage}
          />
        )}
        {page === 'roster' && (
          <RosterPage
            catalog={catalog}
            assignments={active.assignments}
            rosterMonth={active.month}
            generated={active.generated}
            scenarioSummary={active.scenarioSummary ?? null}
            draftMonth={draftRoster?.month ?? null}
            draftUnavailableApplied={draftRoster?.unavailableApplied ?? false}
            settings={displaySettings}
            reviewingDraft={showingDraft}
            confirmPublish={confirmPublish}
            gapWarning={gapWarning}
            onGenerate={generate}
            onRequestPublish={() => { setReview('draft'); setPage('roster'); setConfirmPublish(true) }}
            onConfirmPublish={confirmPublishRoster}
            onCancelPublish={() => setConfirmPublish(false)}
            onDiscardDraft={cancelDraft}
            onSimulateUnavailability={simulateUnavailability}
            onEdit={editCell}
          />
        )}
        {page === 'employees' && (
          <EmployeesPage
            catalog={catalog}
            assignments={active.assignments}
            rosterMonth={rosterMonth}
            settings={displaySettings}
            onSaveAvailability={saveEmployeeAvailability}
            onSaveEmployee={saveEmployeeRecord}
            onDeleteEmployee={deleteEmployee}
          />
        )}
        {page === 'brands' && (
          <BrandsPage
            catalog={catalog}
            assignments={active.assignments}
            rosterMonth={rosterMonth}
            onSaveProcessCalendar={saveProcessCalendar}
            onSavePod={savePodRecord}
            onDeletePod={deletePod}
            onSaveBrand={saveBrandRecord}
            onDeleteBrand={deleteBrand}
            onSaveProcess={saveProcessRecord}
            onDeleteProcess={deleteProcess}
          />
        )}
        {page === 'conflicts' && (
          <ConflictsPage
            catalog={catalog}
            conflicts={active.conflicts}
            rules={active.rules}
            source={showingDraft ? 'draft' : 'published'}
            onUpdate={(id, status) => { void updateConflict(id, status) }}
          />
        )}
        {page === 'settings' && <SettingsPage settings={settings} onSave={saveWorkspaceSettings} />}
      </div>
    </AppShell>
  )
}
