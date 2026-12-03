import { format } from 'date-fns'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { brands, createScheduleInput, defaultSettings, employees, processes, publicHolidays } from '../data/mock.ts'
import { generateRoster } from '../engine/schedule.ts'
import { CATALOG_DATA_VERSION, EMPTY_ROSTER_FILTERS, acceptStoredCatalog, employeeInputFrom, filterRosterEmployees, filtersAreClear, loadCatalog, nextEmployeeId, removeBrand, removeEmployee, removePod, removeProcess, rosterViewKind, rosterViewLabel, saveCatalog, seedCatalog, upsertEmployee, upsertPod, upsertProcess } from './catalog.ts'
import { putEmployeeAvailability, saveAvailability } from './availability.ts'
import { getDashboardSummary } from './metrics.ts'
import { applyCatalogChangeToDraft, discardDraft, holdDraft, publishDraft } from './rosterWorkflow.ts'
import { ROSTER_DATA_VERSION } from './storage.ts'
import type { StoredRoster } from './storage.ts'

const rules = { minRestHours: defaultSettings.minRestHours, maxConsecutiveDays: defaultSettings.maxConsecutiveDays }
const december = new Date(2026, 11, 1)

function memoryStorage(): Storage {
  const items = new Map<string, string>()
  return {
    get length() { return items.size },
    clear() { items.clear() },
    getItem(key: string) { return items.get(key) ?? null },
    key(index: number) { return [...items.keys()][index] ?? null },
    removeItem(key: string) { items.delete(key) },
    setItem(key: string, value: string) { items.set(key, value) },
  }
}

function asRoster(month: Date, result: ReturnType<typeof generateRoster>): StoredRoster {
  return {
    month: format(month, 'yyyy-MM'),
    dataVersion: ROSTER_DATA_VERSION,
    generated: true,
    unavailableApplied: false,
    assignments: result.assignments,
    conflicts: result.conflicts,
    rules: {
      minRestHours: defaultSettings.minRestHours,
      maxConsecutiveDays: defaultSettings.maxConsecutiveDays,
      shifts: defaultSettings.shifts,
    },
  }
}

function inputFrom(catalog: ReturnType<typeof seedCatalog>, extra: { employeeId: string; dates: string[] }[] = []) {
  return createScheduleInput(december, rules, extra, catalog.employees, catalog.processes, catalog.allocations, catalog.brands)
}

function processIdsOf(catalog: ReturnType<typeof seedCatalog>, employeeId: string): string[] {
  return catalog.allocations.filter(item => item.employeeId === employeeId).map(item => item.processId).sort()
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('catalog seed and persistence', () => {
  it('seeds the assessment sample with pod leads', () => {
    const catalog = seedCatalog()
    expect(catalog.employees.length).toBeGreaterThanOrEqual(30)
    expect(catalog.pods.length).toBeGreaterThanOrEqual(5)
    expect(catalog.brands.length).toBeGreaterThanOrEqual(10)
    expect(catalog.pods.every(pod => pod.lead.length > 0)).toBe(true)
    expect(catalog.allocations.length).toBeGreaterThan(0)
    expect(catalog.holidays).toContain('2026-12-25')
  })

  it('persists a catalog edit and restores it after reload', () => {
    vi.stubGlobal('localStorage', memoryStorage())
    const added = upsertPod(seedCatalog(), { name: 'Pod Fern', lead: 'Ivy Cole' })
    expect(added.ok).toBe(true)
    if (!added.ok) return
    saveCatalog(added.catalog)
    const loaded = loadCatalog()
    expect(loaded.pods.some(pod => pod.name === 'Pod Fern' && pod.lead === 'Ivy Cole')).toBe(true)
    expect(loaded.employees).toHaveLength(added.catalog.employees.length)
  })

  it('overlays saved availability onto the seed when no catalog is stored', () => {
    vi.stubGlobal('localStorage', memoryStorage())
    const stored = putEmployeeAvailability(null, 'E-1001', {
      weeklyOff: [0, 2],
      leaveDates: ['2026-12-08', '2026-12-09', '2026-12-10'],
      compOffDates: [],
    }, employees.map(employee => employee.id))
    expect(stored.ok).toBe(true)
    if (!stored.ok) return
    saveAvailability(stored.record)
    const loaded = loadCatalog()
    const maya = loaded.employees.find(employee => employee.id === 'E-1001')
    expect(maya?.weeklyOff).toEqual([0, 2])
  })

  it('keeps a stored catalog when a stale availability overlay is also present', () => {
    vi.stubGlobal('localStorage', memoryStorage())
    const catalog = seedCatalog()
    const mayaIndex = catalog.employees.findIndex(employee => employee.id === 'E-1001')
    catalog.employees[mayaIndex] = { ...catalog.employees[mayaIndex]!, weeklyOff: [0, 2] }
    saveCatalog(catalog)
    const stored = putEmployeeAvailability(null, 'E-1001', {
      weeklyOff: [0],
      leaveDates: ['2026-12-08', '2026-12-09', '2026-12-10'],
      compOffDates: [],
    }, employees.map(employee => employee.id))
    expect(stored.ok).toBe(true)
    if (!stored.ok) return
    saveAvailability(stored.record)
    expect(loadCatalog().employees.find(employee => employee.id === 'E-1001')?.weeklyOff).toEqual([0, 2])
  })

  it('rejects an invalid stored catalog', () => {
    expect(acceptStoredCatalog({ dataVersion: CATALOG_DATA_VERSION })).toBeNull()
    expect(acceptStoredCatalog({ dataVersion: 99, pods: [], brands: [], processes: [], employees: [], allocations: [] })).toBeNull()
  })
})

describe('master-data operations', () => {
  it('adds an employee with a generated id and required allocations', () => {
    const catalog = seedCatalog()
    const added = upsertEmployee(catalog, {
      name: 'Quinn Patel',
      role: 'Agent',
      email: 'quinn.patel@datastraw.example',
      brandId: 'northline',
      processId: 'northline-cs',
      podId: 'aster',
      dedicated: true,
      status: 'active',
      shiftPreference: 'M',
      skills: ['CS'],
      hiredOn: '2026-01-12',
      weeklyOff: [0],
      leaveDates: [],
      compOffDates: [],
      allocationIds: ['northline-cs'],
    })
    expect(added.ok).toBe(true)
    if (!added.ok) return
    expect(added.catalog.employees.some(employee => employee.id === nextEmployeeId(catalog.employees) && employee.name === 'Quinn Patel')).toBe(true)
    expect(added.catalog.allocations.some(item => item.employeeId === nextEmployeeId(catalog.employees) && item.processId === 'northline-cs')).toBe(true)
    expect(added.message).toContain('Quinn Patel')
  })

  it('adds a dedicated employee with more than one same-brand allocation', () => {
    const catalog = seedCatalog()
    const added = upsertEmployee(catalog, {
      name: 'Quinn Patel',
      role: 'Agent',
      email: 'quinn.patel@datastraw.example',
      brandId: 'northline',
      processId: 'northline-cs',
      podId: 'aster',
      dedicated: true,
      status: 'active',
      shiftPreference: 'M',
      skills: ['CS', 'NDR'],
      hiredOn: '2026-01-12',
      weeklyOff: [0],
      leaveDates: [],
      compOffDates: [],
      allocationIds: ['northline-cs', 'northline-ndr'],
    })
    expect(added.ok).toBe(true)
    if (!added.ok) return
    expect(processIdsOf(added.catalog, nextEmployeeId(catalog.employees))).toEqual(['northline-cs', 'northline-ndr'])
  })

  it('rejects a dedicated employee without a brand or process', () => {
    const missingBrand = upsertEmployee(seedCatalog(), {
      name: 'No Brand',
      role: 'Agent',
      email: 'nobody@datastraw.example',
      brandId: '',
      processId: 'northline-cs',
      podId: 'aster',
      dedicated: true,
      status: 'active',
      shiftPreference: 'M',
      skills: [],
      hiredOn: '2026-01-12',
      weeklyOff: [0],
      leaveDates: [],
      compOffDates: [],
      allocationIds: [],
    })
    expect(missingBrand.ok).toBe(false)
    if (missingBrand.ok) return
    expect(missingBrand.message).toContain('brand')
  })

  it('keeps extra process allocations when ordinary employee details are saved', () => {
    const catalog = seedCatalog()
    const samples = [
      { id: 'E-1001', allocations: ['northline-cs', 'northline-ndr'] },
      { id: 'E-1010', allocations: ['brightline-always', 'brightline-cs'] },
      { id: 'E-1013', allocations: ['meridian-ops', 'meridian-ret'] },
    ]
    for (const sample of samples) {
      const employee = catalog.employees.find(entry => entry.id === sample.id)
      expect(employee, sample.id).toBeTruthy()
      if (!employee) return
      const saved = upsertEmployee(catalog, employeeInputFrom(catalog, employee, { role: `${employee.role} Lead` }))
      expect(saved.ok, sample.id).toBe(true)
      if (!saved.ok) return
      expect(saved.catalog.employees.find(entry => entry.id === sample.id)?.role).toBe(`${employee.role} Lead`)
      expect(saved.catalog.employees.find(entry => entry.id === sample.id)?.processId).toBe(employee.processId)
      expect(processIdsOf(saved.catalog, sample.id)).toEqual(sample.allocations)
    }
  })

  it('adds and removes dedicated extra allocations only when those ids are in the save payload', () => {
    const catalog = seedCatalog()
    const chloe = catalog.employees.find(employee => employee.id === 'E-1009')
    expect(chloe).toBeTruthy()
    if (!chloe) return
    const added = upsertEmployee(catalog, employeeInputFrom(catalog, chloe, {
      allocationIds: ['brightline-cs', 'brightline-always'],
    }))
    expect(added.ok).toBe(true)
    if (!added.ok) return
    expect(processIdsOf(added.catalog, 'E-1009')).toEqual(['brightline-always', 'brightline-cs'])

    const noah = catalog.employees.find(employee => employee.id === 'E-1010')
    expect(noah).toBeTruthy()
    if (!noah) return
    const removed = upsertEmployee(catalog, employeeInputFrom(catalog, noah, {
      allocationIds: ['brightline-cs'],
    }))
    expect(removed.ok).toBe(true)
    if (!removed.ok) return
    expect(processIdsOf(removed.catalog, 'E-1010')).toEqual(['brightline-cs'])
    expect(processIdsOf(removed.catalog, 'E-1001')).toEqual(['northline-cs', 'northline-ndr'])
  })

  it('rejects a dedicated extra allocation on another brand', () => {
    const catalog = seedCatalog()
    const maya = catalog.employees.find(employee => employee.id === 'E-1001')
    expect(maya).toBeTruthy()
    if (!maya) return
    const blocked = upsertEmployee(catalog, employeeInputFrom(catalog, maya, {
      allocationIds: ['northline-cs', 'northline-ndr', 'harbor-cs'],
    }))
    expect(blocked.ok).toBe(false)
    if (blocked.ok) return
    expect(blocked.message).toContain('their brand')
    expect(processIdsOf(catalog, 'E-1001')).toEqual(['northline-cs', 'northline-ndr'])
  })

  it('keeps shared process allocations when a shared employee is renamed', () => {
    const catalog = seedCatalog()
    const nora = catalog.employees.find(employee => employee.id === 'E-1028')
    expect(nora).toBeTruthy()
    if (!nora) return
    const saved = upsertEmployee(catalog, employeeInputFrom(catalog, nora, { name: 'Nora Quinn-Ellis' }))
    expect(saved.ok).toBe(true)
    if (!saved.ok) return
    expect(saved.catalog.employees.find(employee => employee.id === 'E-1028')?.name).toBe('Nora Quinn-Ellis')
    expect(processIdsOf(saved.catalog, 'E-1028')).toEqual(['brightline-always', 'meridian-ops'])
  })

  it('refuses to delete an employee who still has published assignments', () => {
    const result = generateRoster(createScheduleInput(december, rules))
    const published = asRoster(december, result)
    const blocked = removeEmployee(seedCatalog(), 'E-1001', { published: published.assignments, draft: null })
    expect(blocked.ok).toBe(false)
    if (blocked.ok) return
    expect(blocked.message).toContain('published roster')
    expect(blocked.message).toContain('were not removed')
  })

  it('deletes an unreferenced employee and their allocations together', () => {
    const catalog = seedCatalog()
    const added = upsertEmployee(catalog, {
      name: 'Quinn Patel',
      role: 'Agent',
      email: 'quinn.patel@datastraw.example',
      brandId: '',
      processId: '',
      podId: 'aster',
      dedicated: false,
      status: 'active',
      shiftPreference: 'A',
      skills: ['Operations'],
      hiredOn: '2026-01-12',
      weeklyOff: [0],
      leaveDates: [],
      compOffDates: [],
      allocationIds: ['meridian-ops', 'brightline-always'],
    })
    expect(added.ok).toBe(true)
    if (!added.ok) return
    const id = nextEmployeeId(catalog.employees)
    const removed = removeEmployee(added.catalog, id, { published: [], draft: null })
    expect(removed.ok).toBe(true)
    if (!removed.ok) return
    expect(removed.catalog.employees.some(employee => employee.id === id)).toBe(false)
    expect(removed.catalog.allocations.some(item => item.employeeId === id)).toBe(false)
    expect(removed.message).toContain('process allocation')
  })

  it('refuses to delete a process that still has allocations', () => {
    const blocked = removeProcess(seedCatalog(), 'northline-cs', { published: [], draft: null })
    expect(blocked.ok).toBe(false)
    if (blocked.ok) return
    expect(blocked.message).toContain('allocation')
    expect(blocked.message).toContain('were not removed')
  })

  it('adds a process and refuses to delete a brand that still has processes', () => {
    const added = upsertProcess(seedCatalog(), {
      brandId: 'northline',
      name: 'Overflow',
      code: 'CS',
      channel: 'Chat',
      shared: false,
      requiredHeadcount: 1,
      saturdayHeadcount: 0,
      hours: '09:00–18:00',
      openDays: [1, 2, 3, 4, 5],
      closedOnHolidays: true,
    })
    expect(added.ok).toBe(true)
    if (!added.ok) return
    expect(added.catalog.processes.some(process => process.name === 'Overflow' && process.brandId === 'northline')).toBe(true)
    const blocked = removeBrand(added.catalog, 'northline')
    expect(blocked.ok).toBe(false)
    if (blocked.ok) return
    expect(blocked.message).toContain('process')
  })

  it('updates a pod lead and refuses to delete a pod that still has brands', () => {
    const saved = upsertPod(seedCatalog(), { id: 'aster', name: 'Pod Aster', lead: 'Jordan Hale' })
    expect(saved.ok).toBe(true)
    if (!saved.ok) return
    expect(saved.catalog.pods.find(pod => pod.id === 'aster')?.lead).toBe('Jordan Hale')
    const blocked = removePod(saved.catalog, 'aster')
    expect(blocked.ok).toBe(false)
    if (blocked.ok) return
    expect(blocked.message).toContain('brand')
  })

  it('removes a process that has no allocations and no roster cells', () => {
    const added = upsertProcess(seedCatalog(), {
      brandId: 'harbor',
      name: 'Overflow',
      code: 'ACC',
      channel: 'Email',
      shared: false,
      requiredHeadcount: 1,
      saturdayHeadcount: 0,
      hours: '09:00-18:00',
      openDays: [1, 2, 3, 4, 5],
      closedOnHolidays: true,
    })
    expect(added.ok).toBe(true)
    if (!added.ok) return
    const process = added.catalog.processes.find(entry => entry.name === 'Overflow' && entry.brandId === 'harbor')
    expect(process).toBeTruthy()
    const removed = removeProcess(added.catalog, process!.id, { published: [], draft: [] })
    expect(removed.ok).toBe(true)
  })
})

describe('roster views', () => {
  const catalog = seedCatalog()

  it('treats cleared filters as the company-wide schedule', () => {
    expect(filtersAreClear(EMPTY_ROSTER_FILTERS)).toBe(true)
    expect(rosterViewKind(EMPTY_ROSTER_FILTERS)).toBe('company')
    expect(rosterViewLabel(catalog, EMPTY_ROSTER_FILTERS)).toBe('Company-wide schedule')
    expect(filterRosterEmployees(catalog, EMPTY_ROSTER_FILTERS)).toHaveLength(catalog.employees.length)
  })

  it('filters the pod, brand, process, and individual employee views', () => {
    const pod = filterRosterEmployees(catalog, { ...EMPTY_ROSTER_FILTERS, podId: 'aster' })
    expect(pod.length).toBeGreaterThan(0)
    expect(pod.every(employee => employee.podId === 'aster')).toBe(true)
    expect(rosterViewKind({ ...EMPTY_ROSTER_FILTERS, podId: 'aster' })).toBe('pod')

    const brand = filterRosterEmployees(catalog, { ...EMPTY_ROSTER_FILTERS, brandId: 'northline' })
    expect(brand.some(employee => employee.id === 'E-1001')).toBe(true)
    expect(brand.every(employee => catalog.allocations.some(item => {
      if (item.employeeId !== employee.id) return false
      const process = catalog.processes.find(entry => entry.id === item.processId)
      return process?.brandId === 'northline'
    }))).toBe(true)
    expect(rosterViewKind({ ...EMPTY_ROSTER_FILTERS, brandId: 'northline' })).toBe('brand')

    const process = filterRosterEmployees(catalog, { ...EMPTY_ROSTER_FILTERS, processId: 'brightline-always' })
    expect(process.length).toBeGreaterThan(1)
    expect(process.every(employee => catalog.allocations.some(item => item.employeeId === employee.id && item.processId === 'brightline-always'))).toBe(true)
    expect(rosterViewKind({ ...EMPTY_ROSTER_FILTERS, processId: 'brightline-always' })).toBe('process')

    const individual = filterRosterEmployees(catalog, { ...EMPTY_ROSTER_FILTERS, employeeId: 'E-1008' })
    expect(individual.map(employee => employee.id)).toEqual(['E-1008'])
    expect(rosterViewLabel(catalog, { ...EMPTY_ROSTER_FILTERS, employeeId: 'E-1008' })).toContain('Jordan Hale')
  })

  it('combines filters when more than one dimension is set', () => {
    const filters = { ...EMPTY_ROSTER_FILTERS, podId: 'ember', processId: 'brightline-always' }
    expect(rosterViewKind(filters)).toBe('combined')
    const rows = filterRosterEmployees(catalog, filters)
    expect(rows.length).toBeGreaterThan(0)
    expect(rows.every(employee => employee.podId === 'ember')).toBe(true)
    expect(rows.every(employee => catalog.allocations.some(item => item.employeeId === employee.id && item.processId === 'brightline-always'))).toBe(true)
  })
})

describe('catalog changes and draft safety', () => {
  it('revalidates the draft when an allocation is removed and leaves the published roster unchanged', () => {
    const catalog = seedCatalog()
    const generated = generateRoster(inputFrom(catalog))
    const published = asRoster(december, generated)
    const draft = asRoster(december, {
      ...generated,
      assignments: generated.assignments.map(item => ({ ...item })),
      conflicts: generated.conflicts.map(item => ({ ...item })),
    })
    const alwaysShift = draft.assignments.find(item => item.processId === 'brightline-always' && (item.shift === 'M' || item.shift === 'A' || item.shift === 'N'))
    expect(alwaysShift).toBeTruthy()
    const employeeId = alwaysShift!.employeeId
    const nextCatalog = {
      ...catalog,
      allocations: catalog.allocations.filter(item => !(item.employeeId === employeeId && item.processId === 'brightline-always')),
    }
    const publishedCopy = published.assignments.map(item => ({ ...item }))
    const outcome = applyCatalogChangeToDraft(
      holdDraft(published, draft),
      inputFrom(nextCatalog),
      { summary: `Saved allocations for ${employeeId}.` },
      {
        employees: nextCatalog.employees,
        brands: nextCatalog.brands,
        holidays: publicHolidays,
        processesBefore: catalog.processes,
        processesAfter: nextCatalog.processes,
      },
    )
    expect(outcome.workspace.published).toBe(published)
    expect(outcome.workspace.published.assignments).toEqual(publishedCopy)
    expect(outcome.workspace.draft?.assignments.some(item => item.employeeId === employeeId && item.processId === 'brightline-always' && (item.shift === 'M' || item.shift === 'A' || item.shift === 'N'))).toBe(false)
    expect(outcome.message).toContain('no longer legal')
    expect(outcome.message).toContain('Revalidation does not fill newly required seats')
    expect(outcome.message).toContain('published roster is unchanged')
    const before = getDashboardSummary(employees, brands, processes, draft.assignments, draft.conflicts, publicHolidays, december)
    const after = getDashboardSummary(nextCatalog.employees, nextCatalog.brands, nextCatalog.processes, outcome.workspace.draft!.assignments, outcome.workspace.draft!.conflicts, publicHolidays, december)
    expect(after.openConflicts).toBeGreaterThanOrEqual(before.openConflicts)
  })

  it('does not claim that revalidation fills seats after a catalog edit with no draft', () => {
    const catalog = seedCatalog()
    const generated = generateRoster(inputFrom(catalog))
    const published = asRoster(december, generated)
    const outcome = applyCatalogChangeToDraft(
      { published, draft: null },
      inputFrom(catalog),
      { summary: 'Saved Quinn Patel.' },
      {
        employees: catalog.employees,
        brands: catalog.brands,
        holidays: publicHolidays,
        processesBefore: catalog.processes,
        processesAfter: catalog.processes,
      },
    )
    expect(outcome.workspace.draft).toBeNull()
    expect(outcome.workspace.published).toBe(published)
    expect(outcome.message).toContain('Generate a draft to apply this change')
    expect(outcome.message).toContain('published roster is unchanged')
  })

  it('schedules an added employee only after generate, and publish/discard still isolate the published roster', () => {
    const catalog = seedCatalog()
    const added = upsertEmployee(catalog, {
      name: 'Quinn Patel',
      role: 'Agent',
      email: 'quinn.patel@datastraw.example',
      brandId: 'northline',
      processId: 'northline-cs',
      podId: 'aster',
      dedicated: true,
      status: 'active',
      shiftPreference: 'M',
      skills: ['CS'],
      hiredOn: '2026-01-12',
      weeklyOff: [0],
      leaveDates: [],
      compOffDates: [],
      allocationIds: ['northline-cs'],
    })
    expect(added.ok).toBe(true)
    if (!added.ok) return
    const id = nextEmployeeId(catalog.employees)
    const published = asRoster(december, generateRoster(inputFrom(catalog)))
    expect(published.assignments.some(item => item.employeeId === id)).toBe(false)
    const draft = asRoster(december, generateRoster(inputFrom(added.catalog)))
    expect(draft.assignments.some(item => item.employeeId === id)).toBe(true)
    const held = holdDraft(published, draft)
    expect(discardDraft(held).published).toBe(published)
    expect(publishDraft(held).published.assignments.some(item => item.employeeId === id)).toBe(true)
  })
})
