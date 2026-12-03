import { format } from 'date-fns'
import { describe, expect, it } from 'vitest'
import { brands, createScheduleInput, defaultSettings, employees, processes, publicHolidays, unavailabilityScenario } from '../data/mock.ts'
import { generateRoster } from '../engine/schedule.ts'
import { getDashboardSummary } from './metrics.ts'
import { applyScenarioToDraft, applyStoredEdit, discardDraft, draftGapWarning, holdDraft, publishDraft } from './rosterWorkflow.ts'
import { ROSTER_DATA_VERSION } from './storage.ts'
import type { StoredRoster } from './storage.ts'

const rules = { minRestHours: defaultSettings.minRestHours, maxConsecutiveDays: defaultSettings.maxConsecutiveDays }
const december = new Date(2026, 11, 1)
const january = new Date(2027, 0, 1)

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

function summary(roster: StoredRoster, month: Date) {
  return getDashboardSummary(employees, brands, processes, roster.assignments, roster.conflicts, publicHolidays, month)
}

describe('draft and publish', () => {
  it('keeps the published roster when a draft is generated', () => {
    const published = asRoster(january, generateRoster(createScheduleInput(january, rules)))
    const draft = asRoster(december, generateRoster(createScheduleInput(december, rules)))
    const saved = structuredClone(published.assignments)
    const workspace = holdDraft(published, draft)
    expect(workspace.published).toBe(published)
    expect(workspace.draft?.month).toBe('2026-12')
    expect(workspace.published.assignments).toEqual(saved)
    expect(workspace.published.month).toBe('2027-01')
  })

  it('updates draft coverage when a valid edit is saved', () => {
    const published = asRoster(january, generateRoster(createScheduleInput(january, rules)))
    const draft = asRoster(december, generateRoster(createScheduleInput(december, rules)))
    const before = summary(draft, december)
    const publishedAssignments = structuredClone(published.assignments)
    const edited = applyStoredEdit(
      draft,
      { ...createScheduleInput(december, rules), shifts: defaultSettings.shifts },
      { employeeId: 'E-1001', date: '2026-12-01', shift: 'O', processId: null },
    )
    expect(edited.saved).toBe(true)
    if (!edited.saved) return
    const after = summary(edited.roster, december)
    expect(after.filledSeats).toBe(before.filledSeats - 1)
    expect(after.openConflicts).toBe(before.openConflicts + 1)
    expect(draft.assignments).not.toBe(edited.roster.assignments)
    expect(published.assignments).toEqual(publishedAssignments)
  })

  it('replaces the published roster only when the draft is published', () => {
    const published = asRoster(january, generateRoster(createScheduleInput(january, rules)))
    const draft = asRoster(december, generateRoster(createScheduleInput(december, rules)))
    const workspace = holdDraft(published, draft)
    const next = publishDraft(workspace)
    expect(next.draft).toBeNull()
    expect(next.published.month).toBe('2026-12')
    expect(next.published.assignments).toEqual(draft.assignments)
    expect(next.published.conflicts).toEqual(draft.conflicts)
    expect(workspace.published).toBe(published)
  })

  it('leaves the published roster in place when the draft is discarded', () => {
    const published = asRoster(january, generateRoster(createScheduleInput(january, rules)))
    const draft = asRoster(december, generateRoster(createScheduleInput(december, rules)))
    const saved = structuredClone(published.assignments)
    const next = discardDraft(holdDraft(published, draft))
    expect(next.draft).toBeNull()
    expect(next.published).toBe(published)
    expect(next.published.assignments).toEqual(saved)
    expect(next.published.month).toBe('2027-01')
  })

  it('applies the unavailability scenario to the draft and leaves the published roster unchanged', () => {
    const published = asRoster(december, generateRoster(createScheduleInput(december, rules)))
    const draft = asRoster(december, generateRoster(createScheduleInput(december, rules)))
    const saved = structuredClone(published.assignments)
    const before = summary(draft, december)
    const next = applyScenarioToDraft(
      holdDraft(published, draft),
      draft,
      { ...createScheduleInput(december, rules, [unavailabilityScenario]), shifts: defaultSettings.shifts },
      { name: unavailabilityScenario.name, dates: unavailabilityScenario.dates, processId: 'sable-ret' },
    )
    expect(next.published).toBe(published)
    expect(next.published.assignments).toEqual(saved)
    expect(next.published.unavailableApplied).toBe(false)
    expect(next.draft?.unavailableApplied).toBe(true)
    expect(next.draft?.scenarioSummary).toBe('This draft marks Jordan Hale unavailable on 15–17 Dec. The published roster is unchanged. Sable Retention is short on 15 Dec 2026, 16 Dec 2026, 17 Dec 2026.')
    expect(summary(next.draft!, december).openConflicts).toBe(before.openConflicts + 3)
    for (const date of unavailabilityScenario.dates) {
      expect(next.draft?.assignments.find(item => item.employeeId === unavailabilityScenario.employeeId && item.date === date)?.kind).toBe('unavailable')
      expect(published.assignments.find(item => item.employeeId === unavailabilityScenario.employeeId && item.date === date)?.kind).toBe('shift')
    }
  })

  it('creates the unavailability scenario on a new draft when none exists', () => {
    const published = asRoster(december, generateRoster(createScheduleInput(december, rules)))
    const source = asRoster(december, generateRoster(createScheduleInput(december, rules)))
    const saved = structuredClone(published.assignments)
    const next = applyScenarioToDraft(
      { published, draft: null },
      source,
      { ...createScheduleInput(december, rules, [unavailabilityScenario]), shifts: defaultSettings.shifts },
      { name: unavailabilityScenario.name, dates: unavailabilityScenario.dates, processId: 'sable-ret' },
    )
    expect(next.published).toBe(published)
    expect(next.published.assignments).toEqual(saved)
    expect(next.published.unavailableApplied).toBe(false)
    expect(next.draft?.unavailableApplied).toBe(true)
    expect(next.draft?.scenarioSummary).toContain('The published roster is unchanged.')
  })

  it('does not replace a draft for another month when the scenario is requested', () => {
    const published = asRoster(december, generateRoster(createScheduleInput(december, rules)))
    const draft = asRoster(january, generateRoster(createScheduleInput(january, rules)))
    const saved = structuredClone(published.assignments)
    const next = applyScenarioToDraft(
      holdDraft(published, draft),
      asRoster(december, generateRoster(createScheduleInput(december, rules))),
      { ...createScheduleInput(december, rules, [unavailabilityScenario]), shifts: defaultSettings.shifts },
      { name: unavailabilityScenario.name, dates: unavailabilityScenario.dates, processId: 'sable-ret' },
    )
    expect(next.published).toBe(published)
    expect(next.published.assignments).toEqual(saved)
    expect(next.draft).toBe(draft)
    expect(next.draft?.month).toBe('2027-01')
    expect(next.draft?.unavailableApplied).toBe(false)
  })

  it('warns before publishing a draft that still has coverage gaps', () => {
    const draft = asRoster(december, generateRoster(createScheduleInput(december, rules)))
    const coverage = summary(draft, december)
    const warning = draftGapWarning(coverage.openConflicts, coverage.requiredSeats - coverage.filledSeats)
    expect(warning).toBe('This draft has 4 open coverage gaps and 4 open seats. Publishing replaces the published roster and keeps these gaps.')
    expect(draftGapWarning(0, 0)).toBeNull()
  })
})
