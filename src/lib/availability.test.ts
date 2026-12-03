import { format } from 'date-fns'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { brands, createScheduleInput, defaultSettings, employees, processes, publicHolidays } from '../data/mock.ts'
import { generateRoster } from '../engine/schedule.ts'
import {
  acceptStoredAvailability,
  AVAILABILITY_DATA_VERSION,
  loadAvailability,
  mergeAvailability,
  putEmployeeAvailability,
  saveAvailability,
} from './availability.ts'
import { getDashboardSummary } from './metrics.ts'
import { applyAvailabilityToDraft, holdDraft, publishDraft } from './rosterWorkflow.ts'
import { ROSTER_DATA_VERSION } from './storage.ts'
import type { StoredRoster } from './storage.ts'

const rules = { minRestHours: defaultSettings.minRestHours, maxConsecutiveDays: defaultSettings.maxConsecutiveDays }
const december = new Date(2026, 11, 1)
const knownIds = employees.map(employee => employee.id)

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

function summary(roster: StoredRoster) {
  return getDashboardSummary(employees, brands, processes, roster.assignments, roster.conflicts, publicHolidays, december)
}

function decemberPair() {
  const result = generateRoster(createScheduleInput(december, rules))
  return {
    published: asRoster(december, result),
    draft: asRoster(december, { ...result, assignments: result.assignments.map(item => ({ ...item })), conflicts: result.conflicts.map(item => ({ ...item })) }),
  }
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('employee availability', () => {
  it('persists an availability edit and leaves unrelated employee data unchanged', () => {
    vi.stubGlobal('localStorage', memoryStorage())
    const stored = putEmployeeAvailability(null, 'E-1001', {
      weeklyOff: [2, 0],
      leaveDates: ['2026-12-08', '2026-12-09', '2026-12-10'],
      compOffDates: [],
    }, knownIds)
    expect(stored.ok).toBe(true)
    if (!stored.ok) return
    saveAvailability(stored.record)
    const loaded = loadAvailability(knownIds)
    expect(loaded?.employees['E-1001']).toEqual({
      weeklyOff: [0, 2],
      leaveDates: ['2026-12-08', '2026-12-09', '2026-12-10'],
      compOffDates: [],
    })
    const merged = mergeAvailability(employees, loaded)
    const maya = merged.find(employee => employee.id === 'E-1001')
    expect(maya?.weeklyOff).toEqual([0, 2])
    expect(maya?.name).toBe('Maya Chen')
    expect(maya?.skills).toEqual(employees.find(employee => employee.id === 'E-1001')?.skills)
    expect(employees.find(employee => employee.id === 'E-1001')?.weeklyOff).toEqual([0])
    expect(acceptStoredAvailability({ dataVersion: AVAILABILITY_DATA_VERSION - 1, employees: stored.record.employees }, knownIds)).toBeNull()
    expect(loadAvailability(knownIds)?.dataVersion).toBe(AVAILABILITY_DATA_VERSION)
  })

  it('ignores missing, unknown, and invalid saved availability', () => {
    const accepted = acceptStoredAvailability({
      dataVersion: AVAILABILITY_DATA_VERSION,
      employees: {
        'E-1001': { weeklyOff: [0, 9], leaveDates: ['2026-12-08'], compOffDates: [] },
        'E-1002': { weeklyOff: [0], leaveDates: ['2026-12-02'], compOffDates: ['2026-12-02'] },
        'E-9999': { weeklyOff: [1], leaveDates: [], compOffDates: [] },
        'E-1003': { weeklyOff: [1], leaveDates: ['2026-12-04'], compOffDates: [] },
      },
    }, knownIds)
    expect(accepted?.employees['E-1001']).toBeUndefined()
    expect(accepted?.employees['E-1002']).toBeUndefined()
    expect(accepted?.employees['E-9999']).toBeUndefined()
    expect(accepted?.employees['E-1003']).toEqual({ weeklyOff: [1], leaveDates: ['2026-12-04'], compOffDates: [] })
    const merged = mergeAvailability(employees, accepted)
    expect(merged.find(employee => employee.id === 'E-1001')?.leaveDates).toEqual(['2026-12-08', '2026-12-09', '2026-12-10'])
    expect(merged.find(employee => employee.id === 'E-1003')?.name).toBe('Priya Nair')
    expect(merged.find(employee => employee.id === 'E-1003')?.weeklyOff).toEqual([1])
    expect(acceptStoredAvailability(null, knownIds)).toBeNull()
    expect(putEmployeeAvailability(null, 'E-1001', {
      weeklyOff: [0],
      leaveDates: ['2026-12-08', '2026-12-08'],
      compOffDates: [],
    }, knownIds).ok).toBe(false)
  })

  it('removes draft shifts on a new weekly off and keeps the published roster', () => {
    const { published, draft } = decemberPair()
    const saved = structuredClone(published.assignments)
    const before = summary(draft)
    const input = createScheduleInput(december, rules, [], mergeAvailability(employees, {
      dataVersion: AVAILABILITY_DATA_VERSION,
      employees: { 'E-1001': { weeklyOff: [0, 2], leaveDates: ['2026-12-08', '2026-12-09', '2026-12-10'], compOffDates: [] } },
    }))
    const next = applyAvailabilityToDraft(holdDraft(published, draft), { ...input, shifts: defaultSettings.shifts }, {
      employeeId: 'E-1001',
      name: 'Maya Chen',
      weeklyOff: [0, 2],
      leaveDates: ['2026-12-08', '2026-12-09', '2026-12-10'],
      compOffDates: [],
    })
    expect(next.workspace.published).toBe(published)
    expect(next.workspace.published.assignments).toEqual(saved)
    expect(next.workspace.draft?.assignments.find(item => item.employeeId === 'E-1001' && item.date === '2026-12-01')?.kind).toBe('weekly-off')
    expect(published.assignments.find(item => item.employeeId === 'E-1001' && item.date === '2026-12-01')?.kind).toBe('shift')
    expectCoverage(before, next.workspace.draft!, 4)
    expect(next.message).toContain('The published roster is unchanged.')
    expect(next.message).toContain('Revalidation does not fill seats.')
    expect(next.message).toContain('1 Dec 2026')
  })

  it('removes a draft shift on a new leave date and keeps the published roster', () => {
    const { published, draft } = decemberPair()
    const saved = structuredClone(published.assignments)
    const before = summary(draft)
    const leaveDates = ['2026-12-01', '2026-12-08', '2026-12-09', '2026-12-10']
    const input = createScheduleInput(december, rules, [], mergeAvailability(employees, {
      dataVersion: AVAILABILITY_DATA_VERSION,
      employees: { 'E-1001': { weeklyOff: [0], leaveDates, compOffDates: [] } },
    }))
    const next = applyAvailabilityToDraft(holdDraft(published, draft), { ...input, shifts: defaultSettings.shifts }, {
      employeeId: 'E-1001',
      name: 'Maya Chen',
      weeklyOff: [0],
      leaveDates,
      compOffDates: [],
    })
    expect(next.workspace.published).toBe(published)
    expect(published.assignments).toEqual(saved)
    expect(next.workspace.draft?.assignments.find(item => item.employeeId === 'E-1001' && item.date === '2026-12-01')?.kind).toBe('leave')
    expect(published.assignments.find(item => item.employeeId === 'E-1001' && item.date === '2026-12-01')?.kind).toBe('shift')
    expectCoverage(before, next.workspace.draft!, 1)
    expect(next.message).toContain('The published roster is unchanged.')
    expect(next.message).toContain('does not fill seats')
  })

  it('removes a draft shift on a new comp-off and keeps the published roster', () => {
    const { published, draft } = decemberPair()
    const saved = structuredClone(published.assignments)
    const before = summary(draft)
    const compOffDates = ['2026-12-01', '2026-12-16']
    const input = createScheduleInput(december, rules, [], mergeAvailability(employees, {
      dataVersion: AVAILABILITY_DATA_VERSION,
      employees: { 'E-1002': { weeklyOff: [0], leaveDates: [], compOffDates } },
    }))
    const next = applyAvailabilityToDraft(holdDraft(published, draft), { ...input, shifts: defaultSettings.shifts }, {
      employeeId: 'E-1002',
      name: 'Luis Ortega',
      weeklyOff: [0],
      leaveDates: [],
      compOffDates,
    })
    expect(next.workspace.published).toBe(published)
    expect(published.assignments).toEqual(saved)
    expect(next.workspace.draft?.assignments.find(item => item.employeeId === 'E-1002' && item.date === '2026-12-01')?.kind).toBe('comp-off')
    expect(published.assignments.find(item => item.employeeId === 'E-1002' && item.date === '2026-12-01')?.kind).toBe('shift')
    expectCoverage(before, next.workspace.draft!, 1)
    expect(next.message).toContain('The published roster is unchanged.')
    expect(next.message).toContain('does not fill seats')
  })

  it('saves availability for the next generation when no draft exists', () => {
    const published = asRoster(december, generateRoster(createScheduleInput(december, rules)))
    const saved = structuredClone(published.assignments)
    const record = putEmployeeAvailability(null, 'E-1001', {
      weeklyOff: [0, 2],
      leaveDates: ['2026-12-08', '2026-12-09', '2026-12-10'],
      compOffDates: [],
    }, knownIds)
    expect(record.ok).toBe(true)
    if (!record.ok) return
    const merged = mergeAvailability(employees, record.record)
    const next = applyAvailabilityToDraft(
      { published, draft: null },
      { ...createScheduleInput(december, rules, [], merged), shifts: defaultSettings.shifts },
      { employeeId: 'E-1001', name: 'Maya Chen', ...record.record.employees['E-1001']! },
    )
    expect(next.workspace.published).toBe(published)
    expect(next.workspace.draft).toBeNull()
    expect(published.assignments).toEqual(saved)
    expect(next.message).toContain('Generate a draft to apply this availability.')
    expect(next.message).toContain('The published roster is unchanged.')
    const generated = generateRoster(createScheduleInput(december, rules, [], merged))
    expect(generated.assignments.find(item => item.employeeId === 'E-1001' && item.date === '2026-12-01')?.kind).toBe('weekly-off')
  })

  it('still publishes only when the revalidated draft is explicitly published', () => {
    const { published, draft } = decemberPair()
    const saved = structuredClone(published.assignments)
    const leaveDates = ['2026-12-01', '2026-12-08', '2026-12-09', '2026-12-10']
    const input = createScheduleInput(december, rules, [], mergeAvailability(employees, {
      dataVersion: AVAILABILITY_DATA_VERSION,
      employees: { 'E-1001': { weeklyOff: [0], leaveDates, compOffDates: [] } },
    }))
    const revalidated = applyAvailabilityToDraft(holdDraft(published, draft), { ...input, shifts: defaultSettings.shifts }, {
      employeeId: 'E-1001',
      name: 'Maya Chen',
      weeklyOff: [0],
      leaveDates,
      compOffDates: [],
    })
    expect(revalidated.workspace.published).toBe(published)
    const released = publishDraft(revalidated.workspace)
    expect(released.draft).toBeNull()
    expect(released.published.assignments).toEqual(revalidated.workspace.draft?.assignments)
    expect(published.assignments).toEqual(saved)
    expect(released.published.assignments.find(item => item.employeeId === 'E-1001' && item.date === '2026-12-01')?.kind).toBe('leave')
  })
})

function expectCoverage(before: ReturnType<typeof summary>, draft: StoredRoster, newGaps: number) {
  const after = summary(draft)
  const open = draft.conflicts.filter(conflict => conflict.status === 'open').length
  expect(after.openConflicts).toBe(open)
  expect(after.openConflicts).toBe(before.openConflicts + newGaps)
  expect(after.filledSeats).toBe(before.filledSeats - newGaps)
}
