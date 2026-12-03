import { format } from 'date-fns'
import { applyRosterEdit, revalidateRoster } from '../engine/schedule.ts'
import type { RosterEdit, ScheduleInput } from '../engine/schedule.ts'
import type { EmployeeAvailability } from './availability.ts'
import { formatLongDate, monthFromKey } from './dates.ts'
import { getDashboardSummary } from './metrics.ts'
import { formatOpenDays } from './processSettings.ts'
import type { ProcessSettings } from './processSettings.ts'
import { isWorkingShift } from './shifts.ts'
import type { StoredRoster } from './storage.ts'
import type { Brand, Conflict, Employee, Process } from '../types.ts'

export type UnavailabilityScenario = {
  name: string
  dates: string[]
  processId: string
}

export type RosterWorkspace = {
  published: StoredRoster
  draft: StoredRoster | null
}

export function holdDraft(published: StoredRoster, draft: StoredRoster): RosterWorkspace {
  return { published, draft }
}

export function publishDraft(workspace: RosterWorkspace): RosterWorkspace {
  if (!workspace.draft) return { published: workspace.published, draft: null }
  return { published: { ...workspace.draft, generated: true }, draft: null }
}

export function discardDraft(workspace: RosterWorkspace): RosterWorkspace {
  return { published: workspace.published, draft: null }
}

export function draftGapWarning(openGaps: number, openSeats: number): string | null {
  if (openGaps <= 0) return null
  const gaps = openGaps === 1 ? '1 open coverage gap' : `${openGaps} open coverage gaps`
  const seats = openSeats === 1 ? '1 open seat' : `${openSeats} open seats`
  return `This draft has ${gaps} and ${seats}. Publishing replaces the published roster and keeps these gaps.`
}

/** Apply the scenario to the draft. A draft for another month is left as it is. */
export function applyScenarioToDraft(
  workspace: RosterWorkspace,
  source: StoredRoster,
  input: ScheduleInput,
  scenario: UnavailabilityScenario,
): RosterWorkspace {
  if (workspace.draft && workspace.draft.month !== source.month) {
    return { published: workspace.published, draft: workspace.draft }
  }
  const base = workspace.draft ?? source
  return holdDraft(workspace.published, applyUnavailabilityScenario(base, input, scenario))
}

export function applyUnavailabilityScenario(
  roster: StoredRoster,
  input: ScheduleInput,
  scenario: UnavailabilityScenario,
): StoredRoster {
  const result = revalidateRoster(input, roster.assignments)
  const dates = result.gaps
    .filter(gap => gap.processId === scenario.processId && scenario.dates.includes(gap.date))
    .map(gap => gap.date)
    .sort()
  const outcome = dates.length === 0
    ? 'No extra coverage gap was recorded on those days.'
    : `Sable Retention is short on ${dates.map(date => formatLongDate(date)).join(', ')}.`
  return {
    ...roster,
    generated: true,
    unavailableApplied: true,
    scenarioSummary: `This draft marks ${scenario.name} unavailable on 15–17 Dec. The published roster is unchanged. ${outcome}`,
    assignments: result.assignments,
    conflicts: withStatuses(roster.conflicts, result.conflicts),
  }
}

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

/**
 * Revalidate the current draft against updated availability.
 * A missing draft is left missing. The published roster is not replaced.
 */
export function applyAvailabilityToDraft(
  workspace: RosterWorkspace,
  input: ScheduleInput,
  change: { employeeId: string; name: string } & EmployeeAvailability,
): { workspace: RosterWorkspace; message: string } {
  if (!workspace.draft) {
    return { workspace: { published: workspace.published, draft: null }, message: availabilityMessage(change, null, [], 0) }
  }
  const result = revalidateRoster(input, workspace.draft.assignments)
  const nextDraft: StoredRoster = {
    ...workspace.draft,
    assignments: result.assignments,
    conflicts: withStatuses(workspace.draft.conflicts, result.conflicts),
  }
  const removed = workingDates(workspace.draft, change.employeeId).filter(date => !workingDates(nextDraft, change.employeeId).includes(date))
  const previousOpen = openIds(workspace.draft.conflicts)
  const newGaps = nextDraft.conflicts.filter(conflict => conflict.status === 'open' && !previousOpen.has(conflict.id)).length
  return {
    workspace: holdDraft(workspace.published, nextDraft),
    message: availabilityMessage(change, format(monthFromKey(workspace.draft.month), 'MMMM yyyy'), removed, newGaps),
  }
}

function availabilityMessage(
  change: { name: string } & EmployeeAvailability,
  draftLabel: string | null,
  removedDates: string[],
  newGaps: number,
): string {
  const saved = `Saved ${change.name}. Weekly off is ${englishList(change.weeklyOff.map(day => WEEKDAYS[day] ?? 'unknown'))}. Planned leave is ${englishList(change.leaveDates.map(date => formatLongDate(date)))}. Comp-off is ${englishList(change.compOffDates.map(date => formatLongDate(date)))}.`
  if (!draftLabel) return `${saved} The published roster is unchanged. Generate a draft to apply this availability.`
  const removed = removedDates.length === 0
    ? `The ${draftLabel} draft kept every working shift.`
    : `The ${draftLabel} draft removed ${removedDates.length === 1 ? '1 working shift that is' : `${removedDates.length} working shifts that are`} no longer legal: ${removedDates.map(date => formatLongDate(date)).join(', ')}.`
  const gaps = newGaps === 0
    ? 'No new coverage gap was opened.'
    : newGaps === 1
      ? '1 new coverage gap is open.'
      : `${newGaps} new coverage gaps are open.`
  return `${saved} ${removed} ${gaps} Revalidation does not fill seats. The published roster is unchanged.`
}

/**
 * Revalidate the current draft against updated process demand.
 * A missing draft is left missing. The published roster is not replaced.
 */
export function applyProcessSettingsToDraft(
  workspace: RosterWorkspace,
  input: ScheduleInput,
  change: { processId: string; name: string } & ProcessSettings,
  catalogs: {
    employees: Employee[]
    brands: Brand[]
    holidays: readonly string[]
    processesBefore: Process[]
    processesAfter: Process[]
  },
): { workspace: RosterWorkspace; message: string } {
  if (!workspace.draft) {
    return { workspace: { published: workspace.published, draft: null }, message: processMessage(change, null, [], null) }
  }
  const month = monthFromKey(workspace.draft.month)
  const before = getDashboardSummary(catalogs.employees, catalogs.brands, catalogs.processesBefore, workspace.draft.assignments, workspace.draft.conflicts, catalogs.holidays, month)
  const result = revalidateRoster(input, workspace.draft.assignments)
  const nextDraft: StoredRoster = {
    ...workspace.draft,
    assignments: result.assignments,
    conflicts: withStatuses(workspace.draft.conflicts, result.conflicts),
  }
  const afterDates = new Set(processWorking(nextDraft, change.processId))
  const removed = [...new Set(processWorking(workspace.draft, change.processId).filter(date => !afterDates.has(date)))]
  const after = getDashboardSummary(catalogs.employees, catalogs.brands, catalogs.processesAfter, nextDraft.assignments, nextDraft.conflicts, catalogs.holidays, month)
  return {
    workspace: holdDraft(workspace.published, nextDraft),
    message: processMessage(change, format(month, 'MMMM yyyy'), removed, { before, after }),
  }
}

function processMessage(
  change: { name: string } & ProcessSettings,
  draftLabel: string | null,
  removedDates: string[],
  coverage: { before: ReturnType<typeof getDashboardSummary>; after: ReturnType<typeof getDashboardSummary> } | null,
): string {
  const holiday = change.closedOnHolidays ? 'Closes on public holidays.' : 'Stays open on public holidays.'
  const saved = `Saved ${change.name}. Open days are ${formatOpenDays(change.openDays)}. ${holiday} Weekday seats ${change.requiredHeadcount}. Saturday seats ${change.saturdayHeadcount}. Hours ${change.hours}.`
  if (!draftLabel || !coverage) {
    return `${saved} The published roster is unchanged. Generate a draft to apply these process settings.`
  }
  const removed = removedDates.length === 0
    ? `The ${draftLabel} draft kept every working shift.`
    : `The ${draftLabel} draft removed ${removedDates.length === 1 ? '1 working shift that is' : `${removedDates.length} working shifts that are`} no longer legal because the process is closed: ${removedDates.map(date => formatLongDate(date)).join(', ')}.`
  return `${saved} ${removed} ${coverageSentence(coverage.before, coverage.after)} Revalidation does not fill newly required seats. Generate a new draft to fill available demand. The published roster is unchanged.`
}

/**
 * Revalidate the current draft after a catalog change (allocations, employees, processes).
 * A missing draft is left missing. The published roster is not replaced.
 */
export function applyCatalogChangeToDraft(
  workspace: RosterWorkspace,
  input: ScheduleInput,
  change: { summary: string },
  catalogs: {
    employees: Employee[]
    brands: Brand[]
    holidays: readonly string[]
    processesBefore: Process[]
    processesAfter: Process[]
  },
): { workspace: RosterWorkspace; message: string } {
  if (!workspace.draft) {
    return {
      workspace: { published: workspace.published, draft: null },
      message: `${change.summary} The published roster is unchanged. Generate a draft to apply this change.`,
    }
  }
  const month = monthFromKey(workspace.draft.month)
  const before = getDashboardSummary(catalogs.employees, catalogs.brands, catalogs.processesBefore, workspace.draft.assignments, workspace.draft.conflicts, catalogs.holidays, month)
  const result = revalidateRoster(input, workspace.draft.assignments)
  const nextDraft: StoredRoster = {
    ...workspace.draft,
    assignments: result.assignments,
    conflicts: withStatuses(workspace.draft.conflicts, result.conflicts),
  }
  const afterKeys = new Set(workingKeys(nextDraft))
  const removed = workingKeys(workspace.draft).filter(key => !afterKeys.has(key))
  const after = getDashboardSummary(catalogs.employees, catalogs.brands, catalogs.processesAfter, nextDraft.assignments, nextDraft.conflicts, catalogs.holidays, month)
  const draftLabel = format(month, 'MMMM yyyy')
  const removedSentence = removed.length === 0
    ? `The ${draftLabel} draft kept every working shift.`
    : `The ${draftLabel} draft removed ${removed.length === 1 ? '1 working shift that is' : `${removed.length} working shifts that are`} no longer legal.`
  return {
    workspace: holdDraft(workspace.published, nextDraft),
    message: `${change.summary} ${removedSentence} ${coverageSentence(before, after)} Revalidation does not fill newly required seats. Generate a new draft to fill available demand. The published roster is unchanged.`,
  }
}

function workingKeys(roster: StoredRoster): string[] {
  return roster.assignments
    .filter(item => isWorkingShift(item.shift))
    .map(item => `${item.employeeId}|${item.date}|${item.processId ?? ''}`)
}

function coverageSentence(
  before: ReturnType<typeof getDashboardSummary>,
  after: ReturnType<typeof getDashboardSummary>,
): string {
  const required = before.requiredSeats === after.requiredSeats
    ? `Required seats stayed at ${after.requiredSeats}.`
    : `Required seats went from ${before.requiredSeats} to ${after.requiredSeats}.`
  const filled = before.filledSeats === after.filledSeats
    ? `Filled seats stayed at ${after.filledSeats}.`
    : `Filled seats went from ${before.filledSeats} to ${after.filledSeats}.`
  const gaps = before.openConflicts === after.openConflicts
    ? `Open coverage gaps stayed at ${after.openConflicts}.`
    : `Open coverage gaps went from ${before.openConflicts} to ${after.openConflicts}.`
  return `${required} ${filled} ${gaps}`
}

function processWorking(roster: StoredRoster, processId: string): string[] {
  return roster.assignments
    .filter(item => item.processId === processId && isWorkingShift(item.shift))
    .map(item => item.date)
    .sort()
}

function workingDates(roster: StoredRoster, employeeId: string): string[] {
  return roster.assignments.filter(item => item.employeeId === employeeId && isWorkingShift(item.shift)).map(item => item.date)
}

function openIds(conflicts: Conflict[]): Set<string> {
  return new Set(conflicts.filter(conflict => conflict.status === 'open').map(conflict => conflict.id))
}

function englishList(items: string[]): string {
  if (items.length === 0) return 'none'
  if (items.length === 1) return items[0] ?? 'none'
  if (items.length === 2) return `${items[0]} and ${items[1]}`
  return `${items.slice(0, -1).join(', ')}, and ${items[items.length - 1]}`
}

export function applyStoredEdit(
  roster: StoredRoster,
  input: ScheduleInput,
  edit: RosterEdit,
): { saved: true; roster: StoredRoster; message: string } | { saved: false; roster: StoredRoster; message: string } {
  const before = openOn(roster.conflicts, edit.date)
  const result = applyRosterEdit(input, roster.assignments, edit)
  if (!result.ok) return { saved: false, roster, message: result.message }
  const conflicts = withStatuses(roster.conflicts, result.conflicts)
  const after = openOn(conflicts, edit.date)
  const coverage = after > before
    ? 'Coverage on this day is now short.'
    : after < before
      ? 'Coverage on this day improved.'
      : 'Coverage on this day is unchanged.'
  const name = input.employees.find(employee => employee.id === edit.employeeId)?.name ?? edit.employeeId
  return {
    saved: true,
    roster: { ...roster, assignments: result.assignments, conflicts },
    message: `Saved ${name} on ${formatLongDate(edit.date)}. ${coverage}`,
  }
}

function openOn(conflicts: Conflict[], date: string): number {
  return conflicts.filter(conflict => conflict.status === 'open' && conflict.date === date).length
}

function withStatuses(previous: Conflict[], next: Conflict[]): Conflict[] {
  const statuses = new Map(previous.map(conflict => [conflict.id, conflict.status]))
  return next.map(conflict => {
    const status = statuses.get(conflict.id)
    return status ? { ...conflict, status } : conflict
  })
}
