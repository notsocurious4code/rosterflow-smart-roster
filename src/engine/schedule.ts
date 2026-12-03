import { dateKey, daysInMonth, formatLongDate } from '../lib/dates.ts'
import { isWorkingShift } from '../lib/shifts.ts'
import type { Assignment, AssignmentKind, Conflict, ProcessCode, ShiftCode } from '../types.ts'

export type ScheduleDemand = {
  id: string
  brandId: string
  brandName: string
  code: ProcessCode
  shared: boolean
  requiredHeadcount: number
  /** Used only when Saturday is one of openDays. Closed Saturdays stay at zero. */
  saturdayHeadcount: number
  openDays: number[]
  closedOnHolidays: boolean
}

export type ScheduleEmployee = {
  id: string
  name: string
  shift: 'M' | 'A' | 'N'
  status: 'active' | 'on-leave' | 'training'
  weeklyOff: number[]
  leaveDates: string[]
  compOffDates: string[]
  unavailableDates: string[]
  allocationIds: string[]
}

export type ScheduleInput = {
  month: Date
  demands: ScheduleDemand[]
  employees: ScheduleEmployee[]
  holidays: string[]
  minRestHours: number
  maxConsecutiveDays: number
  /** Windows used when this roster was generated. Defaults match the built-in Morning, Afternoon, and Night clocks. */
  shifts?: ShiftClocks
  /** Working cells from the previous month, used for rest and consecutive-day checks. */
  priorAssignments?: Assignment[]
}

export type RosterEdit = {
  employeeId: string
  date: string
  shift: 'M' | 'A' | 'N' | 'O'
  processId: string | null
}

export type EditReason =
  | 'leave'
  | 'comp-off'
  | 'unavailable'
  | 'weekly off'
  | 'not active'
  | 'process closed'
  | 'allocation violation'
  | 'insufficient rest'
  | 'consecutive days'
  | 'duplicate assignment'
  | 'roster check'

export type EditDecision =
  | { ok: true; assignments: Assignment[]; gaps: CoverageGap[]; conflicts: Conflict[] }
  | { ok: false; reason: EditReason; message: string }

export type ShiftClocks = {
  M: { start: string; end: string }
  A: { start: string; end: string }
  N: { start: string; end: string }
}

export type CoverageGap = {
  date: string
  brandId: string
  processId: string
  code: ProcessCode
  required: number
  filled: number
}

export type ScheduleResult = {
  assignments: Assignment[]
  gaps: CoverageGap[]
  conflicts: Conflict[]
}

const DEFAULT_CLOCKS: ShiftClocks = {
  M: { start: '08:00', end: '16:00' },
  A: { start: '13:00', end: '21:00' },
  N: { start: '22:00', end: '07:00' },
}

function clockMinutes(value: string): number | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value.trim())
  if (!match) return null
  const hours = Number(match[1])
  const minutes = Number(match[2])
  if (hours > 23 || minutes > 59) return null
  return hours * 60 + minutes
}

function clocksOf(input: ScheduleInput): ShiftClocks {
  return input.shifts ?? DEFAULT_CLOCKS
}

/** Hours between the end of one shift and the start of the next calendar day's shift. */
export function restHoursBetween(previous: ShiftCode, next: ShiftCode, clocks: ShiftClocks = DEFAULT_CLOCKS): number | null {
  if (!isWorkingShift(previous) || !isWorkingShift(next)) return null
  const start = clockMinutes(clocks[next].start)
  const previousStart = clockMinutes(clocks[previous].start)
  const previousEnd = clockMinutes(clocks[previous].end)
  if (start === null || previousStart === null || previousEnd === null) return null
  const endOnShiftDay = previousEnd <= previousStart ? previousEnd + 24 * 60 : previousEnd
  return (start + 24 * 60 - endOnShiftDay) / 60
}

export function generateRoster(input: ScheduleInput): ScheduleResult {
  const assignments = assignMonth(input)
  const gaps = findGaps(input, assignments)
  return { assignments, gaps, conflicts: gapsToConflicts(input, assignments, gaps) }
}

/**
 * Check every published cell against the hard rules, drop shifts that violate
 * them, and recompute coverage. Preferences are left alone. Seats are not refilled.
 * A repeated employee/date keeps the first shift that is still legal.
 */
export function revalidateRoster(input: ScheduleInput, assignments: Assignment[]): ScheduleResult {
  const accepted = new Map<string, Assignment>()
  rememberPrior(input, accepted)
  const order = assignments
    .map((assignment, index) => ({ assignment, index }))
    .sort((a, b) => a.assignment.date.localeCompare(b.assignment.date) || a.index - b.index)

  for (const { assignment } of order) {
    const key = cellKey(assignment.employeeId, assignment.date)
    if (accepted.has(key)) continue
    accepted.set(key, resolveCell(input, assignment, assignments, accepted))
  }

  const seen = new Set<string>()
  const next: Assignment[] = []
  for (const assignment of assignments) {
    const key = cellKey(assignment.employeeId, assignment.date)
    if (seen.has(key)) continue
    seen.add(key)
    const chosen = accepted.get(key)
    if (chosen) next.push(chosen)
  }

  const gaps = findGaps(input, next)
  return { assignments: next, gaps, conflicts: gapsToConflicts(input, next, gaps) }
}

/**
 * Apply one cell change when it passes the hard rules.
 * An illegal change returns a reason and does not modify the given assignments.
 * Coverage and conflicts are recalculated only for an edit that revalidation keeps.
 */
export function applyRosterEdit(input: ScheduleInput, assignments: Assignment[], edit: RosterEdit): EditDecision {
  const reason = diagnoseEdit(input, assignments, edit)
  if (reason) return { ok: false, reason, message: rejectionMessage(input, edit, reason) }
  const proposed = projectEdit(input, assignments, edit)
  const checked = revalidateRoster(input, proposed)
  if (!cellsMatch(proposed, checked.assignments)) {
    return { ok: false, reason: 'roster check', message: rosterCheckMessage(input, edit, proposed, checked.assignments) }
  }
  return { ok: true, assignments: checked.assignments, gaps: checked.gaps, conflicts: checked.conflicts }
}

export function findOverlaps(assignments: Assignment[]): string[] {
  const seen = new Set<string>()
  const duplicates: string[] = []
  for (const assignment of assignments) {
    const key = `${assignment.employeeId}|${assignment.date}`
    if (seen.has(key)) duplicates.push(key)
    seen.add(key)
  }
  return duplicates
}

function assignMonth(input: ScheduleInput): Assignment[] {
  const people = [...input.employees].sort((a, b) => a.id.localeCompare(b.id))
  const byKey = new Map<string, Assignment>()
  rememberPrior(input, byKey)
  const load = new Map<string, number>()
  const covered = new Map<string, number>()
  const rows: Assignment[] = []

  for (const day of daysInMonth(input.month)) {
    const key = dateKey(day)
    const holiday = input.holidays.includes(key)
    const demands = [...input.demands].sort((a, b) => {
      const diff = (covered.get(a.id) ?? 0) - (covered.get(b.id) ?? 0)
      return diff || a.id.localeCompare(b.id)
    })

    for (const demand of demands) {
      const required = requiredFor(demand, day, holiday)
      if (required === 0) continue
      const eligible = people.filter(employee => canWork(employee, demand, employee.shift, day, key, holiday, byKey, input))
      eligible.sort((a, b) => preferenceOrder(a, b, load))
      for (const employee of eligible.slice(0, required)) {
        const assignment: Assignment = {
          employeeId: employee.id,
          date: key,
          shift: employee.shift,
          brandId: demand.brandId,
          processId: demand.id,
          kind: 'shift',
        }
        byKey.set(cellKey(employee.id, key), assignment)
        load.set(employee.id, (load.get(employee.id) ?? 0) + 1)
        covered.set(demand.id, (covered.get(demand.id) ?? 0) + 1)
      }
    }

    for (const employee of people) {
      const existing = byKey.get(cellKey(employee.id, key))
      if (existing) {
        rows.push(existing)
        continue
      }
      rows.push(blankAssignment(employee.id, key, idleKind(employee, day, key, holiday, input.demands)))
    }
  }

  return rows
}

/** Workload balance. Applied only after the hard rules have filtered the candidates. */
function preferenceOrder(a: ScheduleEmployee, b: ScheduleEmployee, load: Map<string, number>): number {
  return (load.get(a.id) ?? 0) - (load.get(b.id) ?? 0) || a.id.localeCompare(b.id)
}

function canWork(
  employee: ScheduleEmployee,
  demand: ScheduleDemand,
  shift: 'M' | 'A' | 'N',
  day: Date,
  key: string,
  holiday: boolean,
  placed: Map<string, Assignment>,
  input: ScheduleInput,
): boolean {
  return !violatesHardRules(employee, demand, shift, day, key, holiday, placed, input)
}

/**
 * Hard rules reject a shift. Shift preference and workload never do.
 * A public holiday is a process-calendar rule, handled by requiredFor.
 */
function violatesHardRules(
  employee: ScheduleEmployee,
  demand: ScheduleDemand,
  shift: 'M' | 'A' | 'N',
  day: Date,
  key: string,
  holiday: boolean,
  placed: Map<string, Assignment>,
  input: ScheduleInput,
): boolean {
  if (hardBlock(employee, day, key)) return true
  if (!employee.allocationIds.includes(demand.id)) return true
  if (requiredFor(demand, day, holiday) === 0) return true
  const existing = placed.get(cellKey(employee.id, key))
  if (existing && isWorkingShift(existing.shift)) return true
  if (consecutiveBefore(employee.id, day, placed) >= input.maxConsecutiveDays) return true
  const previous = placed.get(cellKey(employee.id, dateKey(previousDay(day))))
  if (previous && isWorkingShift(previous.shift)) {
    const rest = restHoursBetween(previous.shift, shift, clocksOf(input))
    if (rest !== null && rest < input.minRestHours) return true
  }
  return false
}

function resolveCell(
  input: ScheduleInput,
  first: Assignment,
  all: Assignment[],
  placed: Map<string, Assignment>,
): Assignment {
  const day = parseKey(first.date)
  const holiday = input.holidays.includes(first.date)
  const employee = input.employees.find(entry => entry.id === first.employeeId)
  const candidates = all.filter(item => item.employeeId === first.employeeId && item.date === first.date)
  if (employee) {
    for (const candidate of candidates) {
      if (candidate.shift !== 'M' && candidate.shift !== 'A' && candidate.shift !== 'N') continue
      const demand = input.demands.find(entry => entry.id === candidate.processId && entry.brandId === candidate.brandId)
      if (!demand) continue
      if (violatesHardRules(employee, demand, candidate.shift, day, first.date, holiday, placed, input)) continue
      return { ...candidate, kind: 'shift' }
    }
  }
  return blankAssignment(first.employeeId, first.date, employee ? idleKind(employee, day, first.date, holiday, input.demands) : 'open')
}

function findGaps(input: ScheduleInput, assignments: Assignment[]): CoverageGap[] {
  const gaps: CoverageGap[] = []
  for (const day of daysInMonth(input.month)) {
    const key = dateKey(day)
    const holiday = input.holidays.includes(key)
    for (const demand of input.demands) {
      const required = requiredFor(demand, day, holiday)
      if (required === 0) continue
      const filled = assignments.filter(item => item.date === key && item.processId === demand.id && isWorkingShift(item.shift)).length
      if (filled < required) {
        gaps.push({
          date: key,
          brandId: demand.brandId,
          processId: demand.id,
          code: demand.code,
          required,
          filled,
        })
      }
    }
  }
  return gaps
}

function gapsToConflicts(input: ScheduleInput, assignments: Assignment[], gaps: CoverageGap[]): Conflict[] {
  const placed = contextMap(input, assignments)
  return gaps.map(gap => {
    const demand = input.demands.find(entry => entry.id === gap.processId)
    const date = parseKey(gap.date)
    const allocated = input.employees.filter(employee => employee.allocationIds.includes(gap.processId))
    const reasons: string[] = []
    let unexplained = false
    for (const employee of allocated) {
      const cause = seatCause(employee, demand, date, gap.date, input.holidays.includes(gap.date), placed, input)
      const sentence = cause ? causeSentence(employee.name, cause) : null
      if (sentence) reasons.push(sentence)
      else unexplained = true
    }
    const only = allocated.length === 1 ? allocated[0] : undefined
    const employeeId = only && hardBlock(only, date, gap.date) ? only.id : null
    const brandName = demand?.brandName ?? gap.brandId
    const code = demand?.code ?? gap.code
    const seats = `${brandName} ${code} needs ${gap.required} on this operating day and ${gap.filled} ${gap.filled === 1 ? 'seat is' : 'seats are'} filled.`
    let because = ''
    if (allocated.length === 0) because = ' No employees are allocated to this process.'
    else if (reasons.length === 0) because = ' No blocking rule was recorded.'
    else if (unexplained) because = ` ${reasons.join(' ')} No further blocking rule was recorded.`
    else because = ` ${reasons.join(' ')}`
    return {
      id: `gap-${gap.processId}-${gap.date}`,
      type: 'Coverage gap',
      severity: gap.filled === 0 ? 'high' : 'medium',
      status: 'open',
      employeeId,
      brandId: gap.brandId,
      date: gap.date,
      summary: `${brandName} ${code} is short on ${formatLongDate(gap.date)}: ${gap.filled} of ${gap.required}.`,
      detail: `${seats}${because}`,
    }
  })
}

function seatCause(
  employee: ScheduleEmployee,
  demand: ScheduleDemand | undefined,
  day: Date,
  key: string,
  holiday: boolean,
  placed: Map<string, Assignment>,
  input: ScheduleInput,
): string | null {
  const block = hardBlock(employee, day, key)
  if (block) return block
  if (!demand || !employee.allocationIds.includes(demand.id)) return null
  if (requiredFor(demand, day, holiday) === 0) return null
  const existing = placed.get(cellKey(employee.id, key))
  if (existing && isWorkingShift(existing.shift)) {
    return existing.processId === demand.id ? 'already covering this process' : 'already assigned to another process'
  }
  if (consecutiveBefore(employee.id, day, placed) >= input.maxConsecutiveDays) return 'consecutive-day limit'
  const previous = placed.get(cellKey(employee.id, dateKey(previousDay(day))))
  if (previous && isWorkingShift(previous.shift) && isWorkingShift(employee.shift)) {
    const rest = restHoursBetween(previous.shift, employee.shift, clocksOf(input))
    if (rest !== null && rest < input.minRestHours) return 'insufficient rest'
  }
  return null
}

function causeSentence(name: string, cause: string): string | null {
  if (cause === 'approved leave') return `${name} is on approved leave.`
  if (cause === 'comp-off') return `${name} has a comp-off.`
  if (cause === 'unavailable') return `${name} is unavailable.`
  if (cause === 'weekly off') return `${name} has a weekly off.`
  if (cause === 'not active') return `${name} is not active.`
  if (cause === 'insufficient rest') return `${name} would have less than the minimum rest.`
  if (cause === 'consecutive-day limit') return `${name} would exceed the consecutive-day limit.`
  if (cause === 'already assigned to another process') return `${name} is already assigned to another process.`
  if (cause === 'already covering this process') return `${name} is already covering this process.`
  return null
}

function requiredFor(demand: ScheduleDemand, day: Date, holiday: boolean): number {
  if (holiday && demand.closedOnHolidays) return 0
  if (!demand.openDays.includes(day.getDay())) return 0
  if (day.getDay() === 6) return demand.saturdayHeadcount
  return demand.requiredHeadcount
}

function hardBlock(employee: ScheduleEmployee, date: Date, key: string): string | null {
  if (employee.status === 'on-leave' || employee.leaveDates.includes(key)) return 'approved leave'
  if (employee.compOffDates.includes(key)) return 'comp-off'
  if (employee.unavailableDates.includes(key)) return 'unavailable'
  if (employee.weeklyOff.includes(date.getDay())) return 'weekly off'
  if (employee.status !== 'active') return 'not active'
  return null
}

function idleKind(
  employee: ScheduleEmployee,
  date: Date,
  key: string,
  holiday: boolean,
  demands: ScheduleDemand[],
): AssignmentKind {
  const reason = hardBlock(employee, date, key)
  if (reason === 'approved leave') return 'leave'
  if (reason === 'comp-off') return 'comp-off'
  if (reason === 'unavailable') return 'unavailable'
  if (reason === 'weekly off') return 'weekly-off'
  if (holiday && !allocatedDemandOpen(employee, demands, date, holiday)) return 'holiday'
  return 'open'
}

function allocatedDemandOpen(employee: ScheduleEmployee, demands: ScheduleDemand[], day: Date, holiday: boolean): boolean {
  return demands.some(demand => employee.allocationIds.includes(demand.id) && requiredFor(demand, day, holiday) > 0)
}

function blankAssignment(employeeId: string, date: string, kind: AssignmentKind): Assignment {
  return {
    employeeId,
    date,
    shift: kind === 'leave' ? 'L' : 'O',
    brandId: null,
    processId: null,
    kind,
  }
}

function consecutiveBefore(employeeId: string, day: Date, byKey: Map<string, Assignment>): number {
  let count = 0
  let cursor = previousDay(day)
  while (count <= 31) {
    const hit = byKey.get(cellKey(employeeId, dateKey(cursor)))
    if (!hit || !isWorkingShift(hit.shift)) break
    count += 1
    cursor = previousDay(cursor)
  }
  return count
}

function previousDay(day: Date): Date {
  return new Date(day.getFullYear(), day.getMonth(), day.getDate() - 1)
}

function nextDay(day: Date): Date {
  return new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1)
}

function rememberPrior(input: ScheduleInput, placed: Map<string, Assignment>) {
  const monthKey = dateKey(new Date(input.month.getFullYear(), input.month.getMonth(), 1))
  for (const assignment of input.priorAssignments ?? []) {
    if (assignment.date >= monthKey) continue
    placed.set(cellKey(assignment.employeeId, assignment.date), assignment)
  }
}

function diagnoseEdit(input: ScheduleInput, assignments: Assignment[], edit: RosterEdit): EditReason | null {
  if (edit.shift !== 'M' && edit.shift !== 'A' && edit.shift !== 'N') return null
  const duplicates = assignments.filter(item => item.employeeId === edit.employeeId && item.date === edit.date && isWorkingShift(item.shift))
  if (duplicates.length > 1) return 'duplicate assignment'
  const employee = input.employees.find(entry => entry.id === edit.employeeId)
  if (!employee) return 'allocation violation'
  const day = parseKey(edit.date)
  const blocked = hardBlock(employee, day, edit.date)
  if (blocked === 'approved leave') return 'leave'
  if (blocked === 'comp-off') return 'comp-off'
  if (blocked === 'unavailable') return 'unavailable'
  if (blocked === 'weekly off') return 'weekly off'
  if (blocked) return 'not active'
  if (!edit.processId || !employee.allocationIds.includes(edit.processId)) return 'allocation violation'
  const demand = input.demands.find(entry => entry.id === edit.processId)
  if (!demand) return 'allocation violation'
  const holiday = input.holidays.includes(edit.date)
  if (requiredFor(demand, day, holiday) === 0) return 'process closed'
  const placed = contextMap(input, assignments)
  placed.delete(cellKey(edit.employeeId, edit.date))
  if (restBroken(edit.employeeId, day, edit.shift, placed, input.minRestHours, clocksOf(input))) return 'insufficient rest'
  const streak = consecutiveBefore(edit.employeeId, day, placed) + 1 + consecutiveAfter(edit.employeeId, day, placed)
  if (streak > input.maxConsecutiveDays) return 'consecutive days'
  return null
}

function projectEdit(input: ScheduleInput, assignments: Assignment[], edit: RosterEdit): Assignment[] {
  const employee = input.employees.find(entry => entry.id === edit.employeeId)
  const day = parseKey(edit.date)
  const holiday = input.holidays.includes(edit.date)
  const demand = input.demands.find(entry => entry.id === edit.processId)
  const replacement: Assignment = edit.shift === 'M' || edit.shift === 'A' || edit.shift === 'N'
    ? {
      employeeId: edit.employeeId,
      date: edit.date,
      shift: edit.shift,
      brandId: demand?.brandId ?? null,
      processId: edit.processId,
      kind: 'shift',
    }
    : blankAssignment(edit.employeeId, edit.date, employee ? idleKind(employee, day, edit.date, holiday, input.demands) : 'open')
  let replaced = false
  const next: Assignment[] = []
  for (const item of assignments) {
    if (item.employeeId !== edit.employeeId || item.date !== edit.date) {
      next.push(item)
      continue
    }
    if (replaced) continue
    replaced = true
    next.push(replacement)
  }
  if (!replaced) next.push(replacement)
  return next
}

function cellsMatch(left: Assignment[], right: Assignment[]): boolean {
  if (left.length !== right.length) return false
  return left.every((item, index) => {
    const other = right[index]
    return other?.employeeId === item.employeeId
      && other.date === item.date
      && other.shift === item.shift
      && other.processId === item.processId
      && other.brandId === item.brandId
      && other.kind === item.kind
  })
}

function contextMap(input: ScheduleInput, assignments: Assignment[]): Map<string, Assignment> {
  const placed = new Map<string, Assignment>()
  rememberPrior(input, placed)
  for (const assignment of assignments) placed.set(cellKey(assignment.employeeId, assignment.date), assignment)
  return placed
}

function restBroken(
  employeeId: string,
  day: Date,
  shift: 'M' | 'A' | 'N',
  placed: Map<string, Assignment>,
  minRestHours: number,
  clocks: ShiftClocks,
): boolean {
  const previous = placed.get(cellKey(employeeId, dateKey(previousDay(day))))
  const next = placed.get(cellKey(employeeId, dateKey(nextDay(day))))
  if (previous && isWorkingShift(previous.shift)) {
    const rest = restHoursBetween(previous.shift, shift, clocks)
    if (rest !== null && rest < minRestHours) return true
  }
  if (next && isWorkingShift(next.shift)) {
    const rest = restHoursBetween(shift, next.shift, clocks)
    if (rest !== null && rest < minRestHours) return true
  }
  return false
}

function rejectionMessage(input: ScheduleInput, edit: RosterEdit, reason: EditReason): string {
  const name = input.employees.find(entry => entry.id === edit.employeeId)?.name ?? 'This employee'
  const when = formatLongDate(edit.date)
  if (reason === 'leave') return `${name} is on approved leave on ${when}, so this shift was not saved.`
  if (reason === 'comp-off') return `${name} has a comp-off on ${when}, so this shift was not saved.`
  if (reason === 'unavailable') return `${name} is unavailable on ${when}, so this shift was not saved.`
  if (reason === 'weekly off') return `${name} has a weekly off on ${when}, so this shift was not saved.`
  if (reason === 'not active') return `${name} is not active on ${when}, so this shift was not saved.`
  if (reason === 'process closed') return `That process is closed on ${when}, so this shift was not saved.`
  if (reason === 'allocation violation') return `${name} is not allocated to that process, so this shift was not saved.`
  if (reason === 'insufficient rest') return `${name} would have less than ${input.minRestHours} hours of rest around ${when}, so this shift was not saved.`
  if (reason === 'consecutive days') return `${name} would work more than ${input.maxConsecutiveDays} consecutive days on ${when}, so this shift was not saved.`
  if (reason === 'duplicate assignment') return `${name} already has a shift on ${when}, so this change was not saved.`
  return `This shift for ${name} on ${when} could not be kept after the roster was checked, so it was not saved.`
}

function rosterCheckMessage(input: ScheduleInput, edit: RosterEdit, proposed: Assignment[], checked: Assignment[]): string {
  const name = input.employees.find(entry => entry.id === edit.employeeId)?.name ?? 'This employee'
  const when = formatLongDate(edit.date)
  const changed = proposed.find((item, index) => {
    const other = checked[index]
    return !other || other.employeeId !== item.employeeId || other.date !== item.date || other.shift !== item.shift
  })
  if (changed && (changed.employeeId !== edit.employeeId || changed.date !== edit.date)) {
    const who = input.employees.find(entry => entry.id === changed.employeeId)?.name ?? 'another employee'
    return `Saving this shift for ${name} on ${when} would change ${who}'s shift on ${formatLongDate(changed.date)}, so it was not saved.`
  }
  return rejectionMessage(input, edit, 'roster check')
}

function consecutiveAfter(employeeId: string, day: Date, byKey: Map<string, Assignment>): number {
  let count = 0
  let cursor = nextDay(day)
  while (count <= 31) {
    const hit = byKey.get(cellKey(employeeId, dateKey(cursor)))
    if (!hit || !isWorkingShift(hit.shift)) break
    count += 1
    cursor = nextDay(cursor)
  }
  return count
}

function parseKey(key: string): Date {
  const [year, month, day] = key.split('-').map(Number)
  return new Date(year ?? 2026, (month ?? 1) - 1, day ?? 1)
}

function cellKey(employeeId: string, date: string): string {
  return `${employeeId}|${date}`
}
