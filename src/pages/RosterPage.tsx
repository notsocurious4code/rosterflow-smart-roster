import { useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { addMonths, format } from 'date-fns'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { Badge } from '../components/Badge.tsx'
import { Button } from '../components/Button.tsx'
import { Card } from '../components/Card.tsx'
import { EmptyState } from '../components/EmptyState.tsx'
import { HowToUse } from '../components/HowToUse.tsx'
import { PageHeader } from '../components/PageHeader.tsx'
import { SearchField } from '../components/SearchField.tsx'
import { SelectField } from '../components/SelectField.tsx'
import type { RosterEdit } from '../engine/schedule.ts'
import type { Catalog, RosterViewFilters, SaveResult } from '../lib/catalog.ts'
import { allocatedProcesses, EMPTY_ROSTER_FILTERS, employeeMatchesFilters, filtersAreClear, findCatalogBrand, findCatalogEmployee, findCatalogProcess, rosterViewLabel } from '../lib/catalog.ts'
import { APP_TODAY_KEY, dateKey, daysInMonth, monthFromKey, parseDateKey, ROSTER_MONTH } from '../lib/dates.ts'
import { getDailyCoverage } from '../lib/metrics.ts'
import { PAGE_META } from '../lib/navigation.ts'
import { SHIFT_CLASS, shiftHours, shiftLabel } from '../lib/shifts.ts'
import type { Assignment, Settings, ShiftCode } from '../types.ts'

function scenarioExplanation(monthKey: string, draftMonth: string | null, draftUnavailableApplied: boolean): string {
  if (draftMonth !== null && draftMonth !== '2026-12') {
    return `A draft for ${format(monthFromKey(draftMonth), 'MMMM yyyy')} is open. Discard that draft before marking Jordan Hale unavailable on a December draft. The published roster is not changed.`
  }
  if (monthKey !== '2026-12') {
    return 'Mark Jordan Hale unavailable applies to a December draft. Open December 2026. The published roster is not changed.'
  }
  if (draftMonth === '2026-12' && draftUnavailableApplied) {
    return 'This draft already marks Jordan Hale unavailable on 15–17 Dec. The published roster is unchanged.'
  }
  if (draftMonth === null) {
    return 'This creates a December draft and marks Jordan Hale unavailable on 15–17 Dec. The published roster stays unchanged.'
  }
  return 'This updates the December draft and marks Jordan Hale unavailable on 15–17 Dec. The published roster stays unchanged.'
}

const SHIFT_FILTERS: { id: 'all' | ShiftCode; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'M', label: 'Morning' },
  { id: 'A', label: 'Afternoon' },
  { id: 'N', label: 'Night' },
  { id: 'L', label: 'Leave' },
  { id: 'O', label: 'Off' },
]

export function RosterPage({
  catalog,
  assignments,
  rosterMonth,
  generated,
  scenarioSummary,
  draftMonth,
  draftUnavailableApplied,
  settings,
  reviewingDraft,
  confirmPublish,
  gapWarning,
  onGenerate,
  onRequestPublish,
  onConfirmPublish,
  onCancelPublish,
  onDiscardDraft,
  onSimulateUnavailability,
  onEdit,
}: {
  catalog: Catalog
  assignments: Assignment[]
  rosterMonth: string
  generated: boolean
  scenarioSummary: string | null
  draftMonth: string | null
  draftUnavailableApplied: boolean
  settings: Settings
  reviewingDraft: boolean
  confirmPublish: boolean
  gapWarning: string | null
  onGenerate: (month: Date) => Promise<SaveResult>
  onRequestPublish: () => void
  onConfirmPublish: () => Promise<SaveResult>
  onCancelPublish: () => void
  onDiscardDraft: () => Promise<SaveResult>
  onSimulateUnavailability: () => Promise<SaveResult>
  onEdit: (edit: RosterEdit) => Promise<SaveResult>
}) {
  const [month, setMonth] = useState(ROSTER_MONTH)
  const [query, setQuery] = useState('')
  const [filters, setFilters] = useState<RosterViewFilters>(EMPTY_ROSTER_FILTERS)
  const [shiftFilter, setShiftFilter] = useState<'all' | ShiftCode>('all')
  const [draft, setDraft] = useState<Draft | null>(null)
  const [rejection, setRejection] = useState<string | null>(null)
  const [confirmation, setConfirmation] = useState<string | null>(null)
  const publishedMonth = monthFromKey(rosterMonth)
  const monthKey = format(month, 'yyyy-MM')
  const published = monthKey === rosterMonth
  const scenarioOnDecemberDraft = draftMonth === '2026-12' && draftUnavailableApplied
  const scenarioBlockedByOtherDraft = draftMonth !== null && draftMonth !== '2026-12'
  const canSimulate = monthKey === '2026-12' && !scenarioOnDecemberDraft && !scenarioBlockedByOtherDraft
    && catalog.employees.some(employee => employee.id === 'E-1008')
  const scenarioHint = scenarioExplanation(monthKey, draftMonth, draftUnavailableApplied)
  const days = daysInMonth(month)
  const needle = query.trim().toLowerCase()
  const byCell = useMemo(() => {
    const map = new Map<string, Assignment>()
    for (const assignment of assignments) map.set(`${assignment.employeeId}|${assignment.date}`, assignment)
    return map
  }, [assignments])

  const draftOptions = draft ? allocatedProcesses(catalog, draft.employeeId) : []
  const viewLabel = rosterViewLabel(catalog, filters)
  const selectedEmployee = filters.employeeId === 'all' ? null : findCatalogEmployee(catalog, filters.employeeId) ?? null
  const filtersActive = !filtersAreClear(filters) || needle.length > 0 || shiftFilter !== 'all'

  function setFilter<K extends keyof RosterViewFilters>(key: K, value: RosterViewFilters[K]) {
    setFilters(current => ({ ...current, [key]: value }))
  }

  function resetFilters() {
    setFilters(EMPTY_ROSTER_FILTERS)
    setQuery('')
    setShiftFilter('all')
  }

  function openCell(employeeId: string, date: string, assignment: Assignment | undefined) {
    const options = allocatedProcesses(catalog, employeeId)
    const shift = assignment?.shift === 'M' || assignment?.shift === 'A' || assignment?.shift === 'N' ? assignment.shift : 'O'
    setDraft({
      employeeId,
      date,
      shift,
      processId: assignment?.processId && options.some(process => process.id === assignment.processId)
        ? assignment.processId
        : options[0]?.id ?? '',
    })
    setRejection(null)
  }

  async function saveDraft(event: FormEvent) {
    event.preventDefault()
    if (!draft) return
    const result = await onEdit({
      employeeId: draft.employeeId,
      date: draft.date,
      shift: draft.shift,
      processId: draft.shift === 'O' ? null : draft.processId || null,
    })
    if (!result.saved) {
      setRejection(result.message)
      setConfirmation(null)
      return
    }
    setDraft(null)
    setRejection(null)
    setConfirmation(result.message)
  }

  const dayCoverage = useMemo(
    () => new Map(getDailyCoverage(days, assignments, catalog.processes, catalog.holidays).map(day => [day.key, day])),
    [assignments, days, catalog.processes, catalog.holidays],
  )
  const publishedLabel = format(month, 'MMMM yyyy')
  const rosterReady = published && generated

  const rows = catalog.employees.filter(employee => {
    if (!employeeMatchesFilters(catalog, employee, filters)) return false
    const processName = findCatalogProcess(catalog, employee.processId)?.name ?? ''
    if (needle && !`${employee.name} ${employee.id} ${processName}`.toLowerCase().includes(needle)) return false
    if (!published || shiftFilter === 'all') return true
    return assignments.some(item => item.employeeId === employee.id && item.shift === shiftFilter)
  })

  return (
    <div className="space-y-6">
      <PageHeader
        title={PAGE_META.roster.title}
        description={reviewingDraft
          ? `${publishedLabel} is a draft. Generate roster builds another draft. Publish roster replaces the published roster after confirmation.`
          : rosterReady
            ? `${publishedLabel} is published. Generate roster creates a draft and leaves this roster in place.`
            : `${publishedLabel} has not been generated. Generate roster builds a draft for this month.`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={reviewingDraft ? 'amber' : rosterReady ? 'green' : 'amber'}>
              {reviewingDraft ? 'Draft' : rosterReady ? 'Roster published' : 'Not generated'}
            </Badge>
            <Button variant="secondary" title={scenarioHint} onClick={() => { setConfirmation(null); setRejection(null); setDraft(null); void onSimulateUnavailability() }} disabled={!canSimulate}>
              {scenarioOnDecemberDraft ? 'Jordan Hale unavailable 15–17 Dec' : 'Mark Jordan Hale unavailable 15–17 Dec'}
            </Button>
            {reviewingDraft && (
              <Button onClick={() => { setConfirmation(null); setRejection(null); setDraft(null); void onDiscardDraft() }}>
                Discard draft
              </Button>
            )}
            <Button variant={reviewingDraft ? 'secondary' : 'primary'} onClick={() => { setConfirmation(null); setRejection(null); setDraft(null); void onGenerate(month) }}>
              Generate roster
            </Button>
            {reviewingDraft && (
              <Button variant="primary" onClick={onRequestPublish}>
                Publish roster
              </Button>
            )}
          </div>
        }
      />
      <p className="text-sm text-muted">{scenarioHint}</p>
      {confirmPublish && reviewingDraft && (
        <section className="rounded-xl border border-line bg-white px-5 py-4 shadow-sm">
          {gapWarning && <p role="alert" className="text-sm text-amber-950">{gapWarning}</p>}
          <p className="mt-1 text-sm text-ink">Publish this draft and replace the published roster?</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button variant="primary" onClick={() => { void onConfirmPublish() }}>Publish roster</Button>
            <Button onClick={onCancelPublish}>Keep reviewing</Button>
          </div>
        </section>
      )}
      <HowToUse />

      <div className="flex flex-col gap-3 lg:flex-row lg:items-end">
        <div className="flex items-center gap-2">
          <Button aria-label="Previous month" onClick={() => setMonth(current => addMonths(current, -1))}>
            <ChevronLeft size={16} />
          </Button>
          <p className="min-w-40 text-center text-sm font-semibold text-ink">{format(month, 'MMMM yyyy')}</p>
          <Button aria-label="Next month" onClick={() => setMonth(current => addMonths(current, 1))}>
            <ChevronRight size={16} />
          </Button>
        </div>
        {!published && (
          <Button variant="primary" onClick={() => setMonth(publishedMonth)}>
            Show {format(publishedMonth, 'MMMM yyyy')}
          </Button>
        )}
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <SearchField label="Search" value={query} onChange={setQuery} placeholder="Name, ID, or process" />
        <SelectField label="Brand" value={filters.brandId} onChange={value => setFilter('brandId', value)}>
          <option value="all">All brands</option>
          {catalog.brands.map(brand => (
            <option key={brand.id} value={brand.id}>
              {brand.name}
            </option>
          ))}
        </SelectField>
        <SelectField label="Pod" value={filters.podId} onChange={value => setFilter('podId', value)}>
          <option value="all">All pods</option>
          {catalog.pods.map(pod => (
            <option key={pod.id} value={pod.id}>
              {pod.name}
            </option>
          ))}
        </SelectField>
        <SelectField label="Process" value={filters.processId} onChange={value => setFilter('processId', value)}>
          <option value="all">All processes</option>
          {catalog.processes.map(process => (
            <option key={process.id} value={process.id}>
              {findCatalogBrand(catalog, process.brandId)?.name ?? process.brandId} · {process.name}
            </option>
          ))}
        </SelectField>
        <SelectField label="Employee" value={filters.employeeId} onChange={value => setFilter('employeeId', value)}>
          <option value="all">All employees</option>
          {catalog.employees.slice().sort((a, b) => a.name.localeCompare(b.name)).map(employee => (
            <option key={employee.id} value={employee.id}>
              {employee.name}
            </option>
          ))}
        </SelectField>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted">{viewLabel}. Combine brand, pod, process, and employee filters when you need a narrower cut.</p>
        {filtersActive && (
          <Button onClick={resetFilters}>Reset filters</Button>
        )}
      </div>

      {confirmation && (
        <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-900">{confirmation}</p>
      )}
      {scenarioSummary && published && (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-950">{scenarioSummary}</p>
      )}

      {selectedEmployee && published && (
        <Card
          title={`Daily assignments · ${selectedEmployee.name}`}
          description={`${publishedLabel}. Each day of this month for the selected employee.`}
        >
          <ul className="grid gap-1 sm:grid-cols-2 lg:grid-cols-3">
            {days.map(day => {
              const key = dateKey(day)
              const assignment = byCell.get(`${selectedEmployee.id}|${key}`)
              const process = assignment?.processId ? findCatalogProcess(catalog, assignment.processId) : undefined
              const brand = process ? findCatalogBrand(catalog, process.brandId) : undefined
              return (
                <li key={key} className="flex items-baseline justify-between gap-3 rounded-lg bg-slate-50 px-3 py-2 text-sm">
                  <span className="text-ink">{format(day, 'EEE d')}</span>
                  <span className="text-right text-muted">
                    {cellLabel(assignment, settings)}
                    {assignment && (assignment.shift === 'M' || assignment.shift === 'A' || assignment.shift === 'N') && process
                      ? ` · ${brand?.name ?? process.brandId} ${process.name}`
                      : ''}
                  </span>
                </li>
              )
            })}
          </ul>
        </Card>
      )}

      {published ? (
        <Card
          title={`${rows.length} ${rows.length === 1 ? 'employee' : 'employees'}`}
          description={`${viewLabel}. Click a cell to edit it. Today is highlighted. A short day still has an empty required seat.`}
          action={
            <div className="flex flex-wrap justify-end gap-1.5">
              {SHIFT_FILTERS.map(filter => {
                const active = shiftFilter === filter.id
                return (
                  <button
                    key={filter.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setShiftFilter(filter.id)}
                    className={`cursor-pointer rounded-full px-2.5 py-1 text-xs font-medium ${active ? 'bg-navy-900 text-white' : 'bg-slate-100 text-muted hover:text-ink'}`}
                  >
                    {filter.label}
                  </button>
                )
              })}
            </div>
          }
          bodyClassName="p-0"
        >
          {draft && (
            <form className="flex flex-wrap items-end gap-3 border-b border-line bg-slate-50 px-5 py-3" onSubmit={saveDraft}>
              <p className="w-full text-sm text-muted">
                Choose Morning, Afternoon, Night, or Off. Off clears the working shift. Save checks the rules stored with this roster. If the shift is not allowed, the roster stays as it was.
              </p>
              <p className="min-w-40 pb-2 text-sm font-medium text-ink">
                {catalog.employees.find(employee => employee.id === draft.employeeId)?.name ?? draft.employeeId}
                <span className="mt-0.5 block text-xs font-normal text-muted">{format(parseDateKey(draft.date), 'd MMM yyyy')}</span>
              </p>
              <div className="w-40">
                <SelectField label="Shift" value={draft.shift} onChange={shift => setDraft(current => current ? { ...current, shift: shift as Draft['shift'] } : current)}>
                  <option value="M">Morning</option>
                  <option value="A">Afternoon</option>
                  <option value="N">Night</option>
                  <option value="O">Off</option>
                </SelectField>
              </div>
              {draft.shift !== 'O' && draftOptions.length > 1 && (
                <div className="w-64">
                  <SelectField label="Process" value={draft.processId} onChange={processId => setDraft(current => current ? { ...current, processId } : current)}>
                    {draftOptions.map(process => (
                      <option key={process.id} value={process.id}>
                        {findCatalogBrand(catalog, process.brandId)?.name ?? process.brandId} · {process.code}
                      </option>
                    ))}
                  </SelectField>
                </div>
              )}
              {draft.shift !== 'O' && draftOptions.length === 1 && draftOptions[0] && (
                <p className="pb-2 text-sm text-muted">
                  {findCatalogBrand(catalog, draftOptions[0].brandId)?.name ?? draftOptions[0].brandId} · {draftOptions[0].code}
                </p>
              )}
              <Button variant="primary" type="submit">Save edit</Button>
              <Button type="button" onClick={() => { setDraft(null); setRejection(null) }}>Cancel</Button>
              {rejection && (
                <p role="alert" className="w-full rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-800">{rejection}</p>
              )}
            </form>
          )}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line px-5 py-3">
            {(['M', 'A', 'N', 'O', 'L'] as const).map(code => {
              const hours = shiftHours(code, settings)
              return (
                <span key={code} className="inline-flex items-center gap-2 text-xs text-ink">
                  <span className={`grid h-6 w-6 place-items-center rounded text-[11px] font-semibold ${SHIFT_CLASS[code]}`}>
                    {code}
                  </span>
                  <span>
                    <span className="font-medium">{shiftLabel(code, settings)}</span>
                    {hours ? <span className="text-muted"> {hours}</span> : null}
                  </span>
                </span>
              )
            })}
            <span className="inline-flex items-center gap-2 text-xs text-muted">
              <span className="h-6 w-6 rounded bg-slate-100" />
              Weekend
            </span>
            <span className="inline-flex items-center gap-2 text-xs text-muted">
              <span className="h-6 w-6 rounded bg-rose-50 ring-1 ring-rose-200 ring-inset" />
              Public holiday
            </span>
            <span className="inline-flex items-center gap-2 text-xs text-muted">
              <span className="h-1.5 w-1.5 rounded-full bg-rose-600" />
              Short day
            </span>
            <span className="text-xs text-muted">O can be a weekly off, public holiday, comp-off, or unavailable day. The cell name says which.</span>
          </div>
          {rows.length === 0 ? (
            <div className="px-5 py-10">
              <EmptyState title="No employees match" detail="Reset filters or choose another brand, pod, process, employee, or shift." />
            </div>
          ) : (
            <div className="max-h-[calc(100vh-18rem)] overflow-auto">
              <table className="border-separate border-spacing-0 text-sm">
                <caption className="sr-only">{format(month, 'MMMM yyyy')} roster by employee and day</caption>
                <thead className="sticky top-0 z-20">
                  <tr>
                    <th className="sticky left-0 z-30 min-w-56 border-b border-line bg-slate-50 px-4 py-2 text-left text-xs font-semibold uppercase tracking-wide text-muted">
                      Employee
                    </th>
                    {days.map(day => {
                      const key = dateKey(day)
                      const today = key === APP_TODAY_KEY
                      const weekend = day.getDay() === 0 || day.getDay() === 6
                      const holiday = catalog.holidays.includes(key)
                      const coverage = dayCoverage.get(key)
                      const short = Boolean(coverage && coverage.required > 0 && coverage.filled < coverage.required)
                      const title = [
                        holiday ? 'Public holiday' : null,
                        weekend && !holiday ? 'Weekend' : null,
                        short && coverage ? `${coverage.filled} of ${coverage.required} seats filled` : null,
                      ].filter(part => part).join('. ')
                      return (
                        <th
                          key={key}
                          title={title || undefined}
                          className={`w-10 border-b border-line px-0 py-2 text-center text-[11px] font-medium ${today || holiday || weekend || short ? columnClass(today, holiday, weekend, short) : 'bg-slate-50 text-muted'}`}
                        >
                          <span className="block">{format(day, 'EEEEE')}</span>
                          <span className="block tabular-nums">{format(day, 'd')}</span>
                          {short && <span className="mx-auto mt-0.5 block h-1 w-1 rounded-full bg-rose-600" />}
                        </th>
                      )
                    })}
                  </tr>
                </thead>
                <tbody>
                  {rows.map(employee => {
                    const processName = findCatalogProcess(catalog, employee.processId)?.name ?? ''
                    return (
                      <tr key={employee.id}>
                        <th className="sticky left-0 z-10 border-t border-line bg-white px-4 py-2 text-left font-medium" scope="row">
                          <span className="block text-sm text-ink">{employee.name}</span>
                          <span className="block text-xs font-normal text-muted">{processName}</span>
                        </th>
                        {days.map(day => {
                          const key = dateKey(day)
                          const assignment = byCell.get(`${employee.id}|${key}`)
                          const shift = assignment?.shift ?? 'O'
                          const today = key === APP_TODAY_KEY
                          const weekend = day.getDay() === 0 || day.getDay() === 6
                          const holiday = catalog.holidays.includes(key)
                          const selected = draft?.employeeId === employee.id && draft.date === key
                          return (
                            <td key={key} className={`border-t border-line p-0.5 text-center ${columnClass(today, holiday, weekend, false)}`}>
                              <button
                                type="button"
                                aria-label={`Edit ${employee.name} on ${format(day, 'd MMM')}`}
                                title={`${employee.name} · ${cellLabel(assignment, settings)} · ${format(day, 'd MMM')}`}
                                onClick={() => openCell(employee.id, key, assignment)}
                                className={`grid h-7 w-9 cursor-pointer place-items-center rounded text-[11px] font-semibold ${SHIFT_CLASS[shift]} ${selected ? 'ring-2 ring-accent' : today ? 'ring-1 ring-sky-400 ring-inset' : ''}`}
                              >
                                {shift}
                              </button>
                            </td>
                          )
                        })}
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      ) : (
        <>
          <EmptyState
            title={`No roster generated for ${publishedLabel}`}
            detail="Generate roster builds this month from the current allocations, weekly offs, leave, comp-offs, and process calendars."
          />
          <div className="flex justify-center">
            <Button variant="primary" onClick={() => { void onGenerate(month) }}>
              Generate roster
            </Button>
          </div>
        </>
      )}
    </div>
  )
}

type Draft = {
  employeeId: string
  date: string
  shift: 'M' | 'A' | 'N' | 'O'
  processId: string
}

function columnClass(today: boolean, holiday: boolean, weekend: boolean, short: boolean): string {
  if (today) return 'bg-sky-50 text-accent'
  if (holiday) return 'bg-rose-50 text-rose-900'
  if (short) return 'bg-amber-50 text-amber-950'
  if (weekend) return 'bg-slate-100 text-slate-500'
  return 'bg-white text-muted'
}

function cellLabel(assignment: Assignment | undefined, settings: Settings): string {
  if (!assignment) return 'Off'
  if (assignment.kind === 'comp-off') return 'Comp-off'
  if (assignment.kind === 'unavailable') return 'Unavailable'
  if (assignment.kind === 'holiday') return 'Public holiday'
  if (assignment.kind === 'weekly-off') return 'Weekly off'
  return shiftLabel(assignment.shift, settings)
}
