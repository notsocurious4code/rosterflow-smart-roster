import { format } from 'date-fns'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { brands, createScheduleInput, defaultSettings, employees, processes, publicHolidays } from '../data/mock.ts'
import { generateRoster } from '../engine/schedule.ts'
import { applyAvailabilityToDraft, applyProcessSettingsToDraft, holdDraft, publishDraft } from './rosterWorkflow.ts'
import { AVAILABILITY_DATA_VERSION, mergeAvailability } from './availability.ts'
import { getDashboardSummary } from './metrics.ts'
import {
  acceptStoredProcessSettings,
  loadProcessSettings,
  mergeProcessSettings,
  PROCESS_DATA_VERSION,
  putProcessSettings,
  saveProcessSettings,
} from './processSettings.ts'
import type { ProcessSettings, ProcessSettingsRecord } from './processSettings.ts'
import { ROSTER_DATA_VERSION } from './storage.ts'
import type { StoredRoster } from './storage.ts'

const rules = { minRestHours: defaultSettings.minRestHours, maxConsecutiveDays: defaultSettings.maxConsecutiveDays }
const december = new Date(2026, 11, 1)
const knownIds = processes.map(process => process.id)
const catalogs = { employees, brands, holidays: publicHolidays }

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

function summary(roster: StoredRoster, processList = processes) {
  return getDashboardSummary(employees, brands, processList, roster.assignments, roster.conflicts, publicHolidays, december)
}

function decemberPair() {
  const result = generateRoster(createScheduleInput(december, rules))
  return {
    published: asRoster(december, result),
    draft: asRoster(december, { ...result, assignments: result.assignments.map(item => ({ ...item })), conflicts: result.conflicts.map(item => ({ ...item })) }),
  }
}

function northline(patch: Partial<ProcessSettings> = {}): ProcessSettings {
  return {
    openDays: [1, 2, 3, 4, 5],
    closedOnHolidays: true,
    requiredHeadcount: 1,
    saturdayHeadcount: 0,
    hours: '09:00–18:00',
    ...patch,
  }
}

function recordFor(settings: ProcessSettings): ProcessSettingsRecord {
  const stored = putProcessSettings(null, 'northline-cs', settings, knownIds)
  if (!stored.ok) throw new Error(stored.message)
  return stored.record
}

function applyNorthline(workspace: ReturnType<typeof holdDraft> | { published: StoredRoster; draft: StoredRoster | null }, settings: ProcessSettings) {
  const record = recordFor(settings)
  const merged = mergeProcessSettings(processes, record)
  return {
    merged,
    next: applyProcessSettingsToDraft(
      workspace,
      { ...createScheduleInput(december, rules, [], employees, merged), shifts: defaultSettings.shifts },
      { processId: 'northline-cs', name: 'Northline Insurance CS', ...settings },
      { ...catalogs, processesBefore: processes, processesAfter: merged },
    ),
  }
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('process working days and coverage', () => {
  it('persists a process edit and leaves unrelated processes unchanged', () => {
    vi.stubGlobal('localStorage', memoryStorage())
    const stored = putProcessSettings(null, 'northline-cs', northline({
      openDays: [1, 3, 4, 5],
      requiredHeadcount: 2,
      hours: '08:00-17:00',
    }), knownIds)
    expect(stored.ok).toBe(true)
    if (!stored.ok) return
    saveProcessSettings(stored.record)
    const loaded = loadProcessSettings(knownIds)
    expect(loaded?.processes['northline-cs']).toEqual({
      openDays: [1, 3, 4, 5],
      closedOnHolidays: true,
      requiredHeadcount: 2,
      saturdayHeadcount: 0,
      hours: '08:00–17:00',
    })
    const merged = mergeProcessSettings(processes, loaded)
    expect(merged.find(process => process.id === 'northline-cs')?.requiredHeadcount).toBe(2)
    expect(merged.find(process => process.id === 'northline-cs')?.name).toBe('CS')
    expect(merged.find(process => process.id === 'harbor-cs')?.requiredHeadcount).toBe(1)
    expect(processes.find(process => process.id === 'northline-cs')?.requiredHeadcount).toBe(1)
    expect(acceptStoredProcessSettings({ dataVersion: PROCESS_DATA_VERSION - 1, processes: stored.record.processes }, knownIds)).toBeNull()
  })

  it('ignores missing, unknown, and invalid saved process settings', () => {
    const accepted = acceptStoredProcessSettings({
      dataVersion: PROCESS_DATA_VERSION,
      processes: {
        'northline-cs': northline({ requiredHeadcount: -1 }),
        'missing-cs': northline({ requiredHeadcount: 3 }),
        'harbor-cs': northline({ hours: 'all day' }),
        'lumen-acc': northline({ requiredHeadcount: 2, hours: '10:00–16:00' }),
      },
    }, knownIds)
    expect(accepted?.processes['northline-cs']).toBeUndefined()
    expect(accepted?.processes['missing-cs']).toBeUndefined()
    expect(accepted?.processes['harbor-cs']).toBeUndefined()
    expect(accepted?.processes['lumen-acc']?.requiredHeadcount).toBe(2)
    expect(putProcessSettings(null, 'northline-cs', northline({ requiredHeadcount: 1.5 }), knownIds).ok).toBe(false)
    expect(putProcessSettings(null, 'northline-cs', northline({ hours: '' }), knownIds).ok).toBe(false)
    expect(acceptStoredProcessSettings(null, knownIds)).toBeNull()
  })

  it('removes draft assignments when a process day is closed and keeps the published roster', () => {
    const { published, draft } = decemberPair()
    const saved = structuredClone(published.assignments)
    const before = summary(draft)
    const settings = northline({ openDays: [1, 3, 4, 5] })
    const { merged, next } = applyNorthline(holdDraft(published, draft), settings)
    expect(next.workspace.published).toBe(published)
    expect(published.assignments).toEqual(saved)
    expect(next.workspace.draft?.assignments.find(item => item.employeeId === 'E-1001' && item.date === '2026-12-01')?.kind).not.toBe('shift')
    expect(published.assignments.find(item => item.employeeId === 'E-1001' && item.date === '2026-12-01')?.kind).toBe('shift')
    const after = summary(next.workspace.draft!, merged)
    expect(after.filledSeats).toBeLessThan(before.filledSeats)
    expect(next.workspace.draft?.conflicts.some(conflict => conflict.id === 'gap-northline-cs-2026-12-08')).toBe(false)
    expect(published.conflicts.some(conflict => conflict.id === 'gap-northline-cs-2026-12-08')).toBe(true)
    expect(next.message).toContain('The published roster is unchanged.')
    expect(next.message).toContain('1 Dec 2026')
    expect(next.message).toContain('does not fill newly required seats')
  })

  it('opens extra coverage gaps when weekday headcount increases', () => {
    const { published, draft } = decemberPair()
    const saved = structuredClone(published.assignments)
    const before = summary(draft)
    const settings = northline({ requiredHeadcount: 2 })
    const { merged, next } = applyNorthline(holdDraft(published, draft), settings)
    expect(next.workspace.published).toBe(published)
    expect(published.assignments).toEqual(saved)
    const after = summary(next.workspace.draft!, merged)
    expect(after.requiredSeats).toBeGreaterThan(before.requiredSeats)
    expect(after.filledSeats).toBe(before.filledSeats)
    expect(after.openConflicts).toBeGreaterThan(before.openConflicts)
    expect(after.openConflicts).toBe(next.workspace.draft?.conflicts.filter(conflict => conflict.status === 'open').length)
    expect(next.message).toContain(`Required seats went from ${before.requiredSeats} to ${after.requiredSeats}.`)
    expect(next.message).toContain('does not fill newly required seats')
    expect(next.message).toContain('Generate a new draft to fill available demand')
    expect(next.message).toContain('The published roster is unchanged.')
  })

  it('reduces required seats and coverage gaps when weekday headcount decreases', () => {
    const { published, draft } = decemberPair()
    const saved = structuredClone(published.assignments)
    const before = summary(draft)
    const settings = northline({ requiredHeadcount: 0 })
    const { merged, next } = applyNorthline(holdDraft(published, draft), settings)
    expect(next.workspace.published).toBe(published)
    expect(published.assignments).toEqual(saved)
    const after = summary(next.workspace.draft!, merged)
    expect(after.requiredSeats).toBeLessThan(before.requiredSeats)
    expect(after.filledSeats).toBeLessThan(before.filledSeats)
    expect(after.openConflicts).toBeLessThan(before.openConflicts)
    expect(after.openConflicts).toBe(next.workspace.draft?.conflicts.filter(conflict => conflict.status === 'open').length)
    expect(next.workspace.draft?.conflicts.some(conflict => conflict.id.startsWith('gap-northline-cs-'))).toBe(false)
    expect(published.conflicts.some(conflict => conflict.id.startsWith('gap-northline-cs-'))).toBe(true)
    expect(next.message).toContain(`Required seats went from ${before.requiredSeats} to ${after.requiredSeats}.`)
    expect(next.message).toContain('The published roster is unchanged.')
  })

  it('saves process settings for the next generation when no draft exists', () => {
    const published = asRoster(december, generateRoster(createScheduleInput(december, rules)))
    const saved = structuredClone(published.assignments)
    const settings = northline({ openDays: [1, 3, 4, 5] })
    const { merged, next } = applyNorthline({ published, draft: null }, settings)
    expect(next.workspace.published).toBe(published)
    expect(next.workspace.draft).toBeNull()
    expect(published.assignments).toEqual(saved)
    expect(next.message).toContain('Generate a draft to apply these process settings.')
    expect(next.message).toContain('The published roster is unchanged.')
    const generated = generateRoster(createScheduleInput(december, rules, [], employees, merged))
    expect(generated.assignments.find(item => item.employeeId === 'E-1001' && item.date === '2026-12-01')?.kind).not.toBe('shift')
  })

  it('still publishes only when the revalidated draft is explicitly published', () => {
    const { published, draft } = decemberPair()
    const saved = structuredClone(published.assignments)
    const { next } = applyNorthline(holdDraft(published, draft), northline({ requiredHeadcount: 2 }))
    expect(next.workspace.published).toBe(published)
    const released = publishDraft(next.workspace)
    expect(released.draft).toBeNull()
    expect(released.published.assignments).toEqual(next.workspace.draft?.assignments)
    expect(published.assignments).toEqual(saved)
  })

  it('still applies availability to a draft after process settings are saved', () => {
    const { published, draft } = decemberPair()
    const saved = structuredClone(published.assignments)
    const { merged, next } = applyNorthline(holdDraft(published, draft), northline({ requiredHeadcount: 2 }))
    const withLeave = mergeAvailability(employees, {
      dataVersion: AVAILABILITY_DATA_VERSION,
      employees: { 'E-1001': { weeklyOff: [0], leaveDates: ['2026-12-01', '2026-12-08', '2026-12-09', '2026-12-10'], compOffDates: [] } },
    })
    const availability = applyAvailabilityToDraft(
      next.workspace,
      { ...createScheduleInput(december, rules, [], withLeave, merged), shifts: defaultSettings.shifts },
      { employeeId: 'E-1001', name: 'Maya Chen', weeklyOff: [0], leaveDates: ['2026-12-01', '2026-12-08', '2026-12-09', '2026-12-10'], compOffDates: [] },
    )
    expect(availability.workspace.published).toBe(published)
    expect(published.assignments).toEqual(saved)
    expect(availability.workspace.draft?.assignments.find(item => item.employeeId === 'E-1001' && item.date === '2026-12-01')?.kind).toBe('leave')
  })
})
