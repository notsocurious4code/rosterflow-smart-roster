import { describe, expect, it } from 'vitest'
import { createScheduleInput, defaultSettings, publicHolidays, unavailabilityScenario } from '../data/mock.ts'
import { dateKey } from '../lib/dates.ts'
import { getDashboardSummary } from '../lib/metrics.ts'
import { isWorkingShift } from '../lib/shifts.ts'
import {
  applyRosterEdit,
  findOverlaps,
  generateRoster,
  restHoursBetween,
  revalidateRoster,
} from './schedule.ts'
import type { ScheduleDemand, ScheduleEmployee, ScheduleInput } from './schedule.ts'
import type { Assignment, Process } from '../types.ts'

const rules = { minRestHours: defaultSettings.minRestHours, maxConsecutiveDays: defaultSettings.maxConsecutiveDays }

function demand(partial: Partial<ScheduleDemand> & Pick<ScheduleDemand, 'id' | 'code'>): ScheduleDemand {
  return {
    brandId: 'brand-a',
    brandName: 'Brand A',
    shared: false,
    requiredHeadcount: 1,
    saturdayHeadcount: 0,
    openDays: [1, 2, 3, 4, 5],
    closedOnHolidays: true,
    ...partial,
  }
}

function person(partial: Partial<ScheduleEmployee> & Pick<ScheduleEmployee, 'id'>): ScheduleEmployee {
  return {
    name: partial.id,
    shift: 'M',
    status: 'active',
    weeklyOff: [0],
    leaveDates: [],
    compOffDates: [],
    unavailableDates: [],
    allocationIds: ['process-a'],
    ...partial,
  }
}

function input(partial: Partial<ScheduleInput>): ScheduleInput {
  return {
    month: new Date(2026, 11, 1),
    demands: [demand({ id: 'process-a', code: 'CS' })],
    employees: [person({ id: 'E-1' })],
    holidays: [],
    minRestHours: 11,
    maxConsecutiveDays: 5,
    ...partial,
  }
}

function expectRejection(result: ReturnType<typeof applyRosterEdit>, reason: string, message: string) {
  expect(result.ok).toBe(false)
  if (result.ok) return
  expect(result.reason).toBe(reason)
  expect(result.message).toBe(message)
  expect(result.message.toLowerCase()).not.toContain('hard rule')
}

function workingOn(result: ReturnType<typeof generateRoster>, employeeId: string, date: string) {
  return result.assignments.find(item => item.employeeId === employeeId && item.date === date && isWorkingShift(item.shift))
}

describe('restHoursBetween', () => {
  it('treats a night shift followed by a morning shift as 1 hour of rest', () => {
    expect(restHoursBetween('N', 'M')).toBe(1)
    expect(restHoursBetween('A', 'M')).toBe(11)
    expect(restHoursBetween('N', 'N')).toBe(15)
  })
})

describe('generateRoster', () => {
  it('returns the same roster on every run', () => {
    const first = generateRoster(input({}))
    const second = generateRoster(input({}))
    expect(first.assignments).toEqual(second.assignments)
    expect(first.gaps).toEqual(second.gaps)
  })

  it('does not schedule a weekly off, approved leave, or comp-off', () => {
    const result = generateRoster(input({
      employees: [person({
        id: 'E-1',
        weeklyOff: [0, 3],
        leaveDates: ['2026-12-08'],
        compOffDates: ['2026-12-10'],
      })],
    }))

    const wednesday = result.assignments.find(item => item.employeeId === 'E-1' && item.date === '2026-12-02')
    const leave = result.assignments.find(item => item.employeeId === 'E-1' && item.date === '2026-12-08')
    const compOff = result.assignments.find(item => item.employeeId === 'E-1' && item.date === '2026-12-10')
    expect(wednesday?.kind).toBe('weekly-off')
    expect(isWorkingShift(wednesday?.shift ?? 'O')).toBe(false)
    expect(leave).toMatchObject({ shift: 'L', kind: 'leave' })
    expect(compOff).toMatchObject({ shift: 'O', kind: 'comp-off' })
    expect(result.gaps.map(gap => gap.date)).toEqual(expect.arrayContaining(['2026-12-02', '2026-12-08', '2026-12-10']))
  })

  it('closes demand on a public holiday', () => {
    const result = generateRoster(input({ holidays: ['2026-12-25'] }))
    const holiday = result.assignments.filter(item => item.date === '2026-12-25')
    expect(holiday.every(item => !isWorkingShift(item.shift))).toBe(true)
    expect(result.gaps.some(gap => gap.date === '2026-12-25')).toBe(false)
  })

  it('assigns an employee only to an allocated process and never twice on the same day', () => {
    const result = generateRoster(input({
      demands: [
        demand({ id: 'process-a', code: 'CS', brandId: 'brand-a', brandName: 'Brand A' }),
        demand({ id: 'process-b', code: 'NDR', brandId: 'brand-b', brandName: 'Brand B' }),
      ],
      employees: [person({ id: 'E-1', allocationIds: ['process-a'] })],
    }))

    expect(findOverlaps(result.assignments)).toEqual([])
    const worked = result.assignments.filter(item => item.employeeId === 'E-1' && isWorkingShift(item.shift))
    expect(worked.every(item => item.processId === 'process-a')).toBe(true)
    expect(result.gaps.every(gap => gap.processId === 'process-b')).toBe(true)
  })

  it('meets staffing when enough allocated people are available', () => {
    const result = generateRoster(input({
      demands: [demand({ id: 'process-a', code: 'CS', requiredHeadcount: 2 })],
      employees: [person({ id: 'E-1' }), person({ id: 'E-2' })],
      maxConsecutiveDays: 6,
    }))
    const openDays = result.gaps
    expect(openDays).toEqual([])
  })

  it('balances seats across people who can do the same work', () => {
    const result = generateRoster(input({
      demands: [demand({ id: 'process-a', code: 'CS', openDays: [1, 2, 3, 4] })],
      employees: [person({ id: 'E-1', weeklyOff: [] }), person({ id: 'E-2', weeklyOff: [] })],
      maxConsecutiveDays: 31,
    }))
    const loads = ['E-1', 'E-2'].map(id => result.assignments.filter(item => item.employeeId === id && isWorkingShift(item.shift)).length)
    expect(Math.abs((loads[0] ?? 0) - (loads[1] ?? 0))).toBeLessThanOrEqual(1)
  })

  it('stops a run of shifts at the consecutive-day cap and records the gap', () => {
    const result = generateRoster(input({
      employees: [person({ id: 'E-1', weeklyOff: [] })],
      maxConsecutiveDays: 2,
    }))
    const worked = result.assignments
      .filter(item => item.employeeId === 'E-1' && isWorkingShift(item.shift))
      .map(item => item.date)
      .sort()
    let streak = 1
    for (let index = 1; index < worked.length; index += 1) {
      const previous = new Date(`${worked[index - 1]}T00:00:00`)
      const current = new Date(`${worked[index]}T00:00:00`)
      const adjacent = current.getTime() - previous.getTime() === 86_400_000
      streak = adjacent ? streak + 1 : 1
      expect(streak).toBeLessThanOrEqual(2)
    }
    expect(result.gaps.length).toBeGreaterThan(0)
  })

  it('keeps a night worker on nights, which stays inside the rest rule', () => {
    const result = generateRoster(input({
      employees: [person({ id: 'E-1', shift: 'N' })],
    }))
    const shifts = result.assignments.filter(item => item.employeeId === 'E-1' && isWorkingShift(item.shift))
    expect(shifts.every(item => item.shift === 'N')).toBe(true)
    expect(restHoursBetween('N', 'N')).toBeGreaterThanOrEqual(11)
  })

  it('generates the month it is given', () => {
    const january = generateRoster(input({
      month: new Date(2026, 0, 1),
      holidays: ['2026-12-25'],
      employees: [person({ id: 'E-1', leaveDates: ['2026-12-08'], compOffDates: ['2026-12-16'] })],
    }))
    expect(january.assignments).toHaveLength(31)
    expect(new Set(january.assignments.map(item => item.date.slice(0, 7)))).toEqual(new Set(['2026-01']))
    expect(workingOn(january, 'E-1', '2026-01-08')?.shift).toBe('M')
    expect(january.gaps.some(gap => gap.date.startsWith('2026-12'))).toBe(false)
  })

  it('staffs a 365-day process on Sunday and on a public holiday', () => {
    const result = generateRoster(input({
      holidays: ['2026-12-25'],
      maxConsecutiveDays: 31,
      demands: [demand({
        id: 'process-a',
        code: 'Operations',
        openDays: [0, 1, 2, 3, 4, 5, 6],
        closedOnHolidays: false,
      })],
      employees: [person({ id: 'E-1', weeklyOff: [] })],
    }))
    expect(workingOn(result, 'E-1', '2026-12-06')?.shift).toBe('M')
    expect(workingOn(result, 'E-1', '2026-12-25')?.shift).toBe('M')
    expect(result.gaps).toEqual([])
  })

  it('leaves Sunday and public holidays empty when those calendars are closed', () => {
    const result = generateRoster(input({
      holidays: ['2026-12-25'],
      maxConsecutiveDays: 31,
      demands: [demand({ id: 'process-a', code: 'CS', openDays: [1, 2, 3, 4, 5, 6], closedOnHolidays: true })],
      employees: [person({ id: 'E-1', weeklyOff: [] })],
    }))
    expect(result.assignments.some(item => item.date === '2026-12-06' && isWorkingShift(item.shift))).toBe(false)
    expect(result.assignments.find(item => item.date === '2026-12-25')?.kind).toBe('holiday')
    expect(result.gaps.some(gap => gap.date === '2026-12-06' || gap.date === '2026-12-25')).toBe(false)
    expect(workingOn(result, 'E-1', '2026-12-07')?.shift).toBe('M')
  })

  it('still honours a Sunday weekly off when the process is open that day', () => {
    const result = generateRoster(input({
      maxConsecutiveDays: 31,
      demands: [demand({ id: 'process-a', code: 'Operations', openDays: [0, 1, 2, 3, 4, 5, 6], closedOnHolidays: false })],
      employees: [person({ id: 'E-1', weeklyOff: [0] })],
    }))
    const sunday = result.assignments.find(item => item.employeeId === 'E-1' && item.date === '2026-12-06')
    expect(sunday?.kind).toBe('weekly-off')
    expect(result.gaps).toContainEqual(expect.objectContaining({ date: '2026-12-06', filled: 0, required: 1 }))
  })

  it('fills a second seat when two allocated employees are available, and records a partial gap when only one is', () => {
    const covered = generateRoster(input({
      demands: [demand({ id: 'process-a', code: 'CS', requiredHeadcount: 2 })],
      employees: [person({ id: 'E-1' }), person({ id: 'E-2' })],
      maxConsecutiveDays: 6,
    }))
    const wednesday = covered.assignments.filter(item => item.date === '2026-12-02' && isWorkingShift(item.shift))
    expect(wednesday).toHaveLength(2)

    const short = generateRoster(input({
      demands: [demand({ id: 'process-a', code: 'CS', requiredHeadcount: 2 })],
      employees: [person({ id: 'E-1' })],
      maxConsecutiveDays: 31,
    }))
    expect(short.gaps.find(gap => gap.date === '2026-12-02')).toMatchObject({ required: 2, filled: 1 })
    expect(short.conflicts.find(conflict => conflict.date === '2026-12-02')?.severity).toBe('medium')
  })

  it('does not let workload preference override leave', () => {
    const result = generateRoster(input({
      employees: [
        person({ id: 'E-1', leaveDates: ['2026-12-02'] }),
        person({ id: 'E-2' }),
      ],
    }))
    expect(workingOn(result, 'E-1', '2026-12-02')).toBeUndefined()
    expect(workingOn(result, 'E-2', '2026-12-02')?.processId).toBe('process-a')
    expect(result.gaps.some(gap => gap.date === '2026-12-02')).toBe(false)
  })

  it('lets one shared-process employee cover more than one brand, but not on the same day', () => {
    const result = generateRoster(input({
      demands: [
        demand({ id: 'ops-a', code: 'Operations', brandId: 'brand-a', brandName: 'Brand A', shared: true }),
        demand({ id: 'ops-b', code: 'Operations', brandId: 'brand-b', brandName: 'Brand B', shared: true }),
      ],
      employees: [person({ id: 'E-1', allocationIds: ['ops-a', 'ops-b'] })],
    }))
    const worked = result.assignments.filter(item => item.employeeId === 'E-1' && isWorkingShift(item.shift))
    const brands = new Set(worked.map(item => item.brandId))
    expect(brands).toEqual(new Set(['brand-a', 'brand-b']))
    expect(findOverlaps(result.assignments)).toEqual([])
    expect(result.gaps.length).toBeGreaterThan(0)
  })
})

describe('revalidateRoster', () => {
  it('returns the same roster when nothing violates a hard rule', () => {
    const schedule = input({})
    const generated = generateRoster(schedule)
    expect(revalidateRoster(schedule, generated.assignments)).toEqual(generated)
  })

  it('removes the newly unavailable shifts and reports the coverage gap', () => {
    const schedule = input({})
    const generated = generateRoster(schedule)
    const sample = generated.assignments.find(item => item.employeeId === 'E-1' && isWorkingShift(item.shift))
    expect(sample).toBeDefined()
    const blocked = {
      ...schedule,
      employees: schedule.employees.map(employee => employee.id === 'E-1'
        ? { ...employee, unavailableDates: [sample?.date ?? ''] }
        : employee),
    }
    const checked = revalidateRoster(blocked, generated.assignments)
    const cell = checked.assignments.find(item => item.employeeId === 'E-1' && item.date === sample?.date)
    expect(cell).toMatchObject({ shift: 'O', kind: 'unavailable' })
    expect(checked.gaps.some(gap => gap.date === sample?.date && gap.filled === 0)).toBe(true)
    const untouched = generated.assignments.filter(item => item.date !== sample?.date && isWorkingShift(item.shift))
    for (const shift of untouched) {
      expect(workingOn(checked, shift.employeeId, shift.date)?.shift).toBe(shift.shift)
    }
  })

  it('drops a second brand on the same day and does not refill it', () => {
    const schedule = input({
      demands: [
        demand({ id: 'process-a', code: 'CS', brandId: 'brand-a', brandName: 'Brand A' }),
        demand({ id: 'process-b', code: 'NDR', brandId: 'brand-b', brandName: 'Brand B' }),
      ],
      employees: [person({ id: 'E-1', allocationIds: ['process-a', 'process-b'], weeklyOff: [] })],
      maxConsecutiveDays: 31,
    })
    const generated = generateRoster(schedule)
    const day = '2026-12-01'
    const edited = [
      ...generated.assignments.filter(item => !(item.employeeId === 'E-1' && item.date === day)),
      { employeeId: 'E-1', date: day, shift: 'M' as const, brandId: 'brand-a', processId: 'process-a', kind: 'shift' as const },
      { employeeId: 'E-1', date: day, shift: 'A' as const, brandId: 'brand-b', processId: 'process-b', kind: 'shift' as const },
    ]
    const checked = revalidateRoster(schedule, edited)
    const cells = checked.assignments.filter(item => item.employeeId === 'E-1' && item.date === day)
    expect(cells).toEqual([expect.objectContaining({ shift: 'M', brandId: 'brand-a', processId: 'process-a' })])
    expect(findOverlaps(checked.assignments)).toEqual([])
    expect(checked.gaps).toContainEqual(expect.objectContaining({ date: day, processId: 'process-b', filled: 0 }))
  })

  it('removes a shift the employee is not allocated to', () => {
    const schedule = input({})
    const generated = generateRoster(schedule)
    const edited = generated.assignments.map(item => item.employeeId === 'E-1' && item.date === '2026-12-01'
      ? { ...item, shift: 'M' as const, brandId: 'brand-b', processId: 'process-b', kind: 'shift' as const }
      : item)
    const checked = revalidateRoster(schedule, edited)
    expect(isWorkingShift(checked.assignments.find(item => item.date === '2026-12-01')?.shift ?? 'O')).toBe(false)
    expect(checked.gaps).toContainEqual(expect.objectContaining({ date: '2026-12-01', processId: 'process-a', filled: 0 }))
  })

  it('removes shifts that fall on a closed Sunday or a closed public holiday', () => {
    const schedule = input({
      holidays: ['2026-12-25'],
      maxConsecutiveDays: 31,
      employees: [person({ id: 'E-1', weeklyOff: [] })],
    })
    const generated = generateRoster(schedule)
    const edited = generated.assignments.map(item => item.date === '2026-12-06' || item.date === '2026-12-25'
      ? { ...item, shift: 'M' as const, brandId: 'brand-a', processId: 'process-a', kind: 'shift' as const }
      : item)
    const checked = revalidateRoster(schedule, edited)
    expect(checked.assignments.find(item => item.date === '2026-12-06')?.kind).toBe('open')
    expect(checked.assignments.find(item => item.date === '2026-12-25')?.kind).toBe('holiday')
    expect(checked.gaps.some(gap => gap.date === '2026-12-06' || gap.date === '2026-12-25')).toBe(false)
  })

  it('keeps a legal non-preferred shift and removes one that breaks minimum rest', () => {
    const schedule = input({})
    const generated = generateRoster(schedule)
    const preferred = generated.assignments.map(item => item.employeeId === 'E-1' && item.date === '2026-12-03'
      ? { ...item, shift: 'A' as const }
      : item)
    const kept = revalidateRoster(schedule, preferred)
    expect(kept.assignments.find(item => item.date === '2026-12-03')?.shift).toBe('A')
    expect(kept.gaps.some(gap => gap.date === '2026-12-03')).toBe(false)

    const tired = generated.assignments.map(item => {
      if (item.employeeId === 'E-1' && item.date === '2026-12-01') return { ...item, shift: 'N' as const }
      if (item.employeeId === 'E-1' && item.date === '2026-12-02') return { ...item, shift: 'M' as const }
      return item
    })
    const checked = revalidateRoster(schedule, tired)
    expect(checked.assignments.find(item => item.date === '2026-12-01')?.shift).toBe('N')
    expect(isWorkingShift(checked.assignments.find(item => item.date === '2026-12-02')?.shift ?? 'O')).toBe(false)
    expect(checked.gaps).toContainEqual(expect.objectContaining({ date: '2026-12-02', filled: 0, required: 1 }))
  })

  it('marks approved leave and comp-off without moving anyone else onto those seats', () => {
    const schedule = input({
      employees: [person({ id: 'E-1' }), person({ id: 'E-2' })],
    })
    const generated = generateRoster(schedule)
    const changed = {
      ...schedule,
      employees: schedule.employees.map(employee => employee.id === 'E-1'
        ? { ...employee, leaveDates: ['2026-12-01'], compOffDates: ['2026-12-03'] }
        : employee),
    }
    const checked = revalidateRoster(changed, generated.assignments)
    expect(checked.assignments.find(item => item.employeeId === 'E-1' && item.date === '2026-12-01')).toMatchObject({ shift: 'L', kind: 'leave' })
    expect(checked.assignments.find(item => item.employeeId === 'E-1' && item.date === '2026-12-03')?.kind).toBe('comp-off')
    for (const cell of generated.assignments.filter(item => item.employeeId === 'E-2')) {
      expect(checked.assignments.find(item => item.employeeId === 'E-2' && item.date === cell.date)).toEqual(cell)
    }
  })
})

describe('December dataset', () => {
  const december = new Date(2026, 11, 1)
  const generated = generateRoster(createScheduleInput(december, rules))

  it('publishes one cell per employee per day with no overlaps', () => {
    expect(generated.assignments).toHaveLength(30 * 31)
    expect(findOverlaps(generated.assignments)).toEqual([])
  })

  it('leaves Christmas unstaffed without calling it a gap', () => {
    expect(publicHolidays).toContain('2026-12-25')
    expect(generated.assignments.some(item => item.date === '2026-12-25' && isWorkingShift(item.shift))).toBe(false)
    expect(generated.gaps.some(gap => gap.date === '2026-12-25')).toBe(false)
  })

  it('returns gaps for approved leave and the comp-off, and nowhere else', () => {
    expect(generated.gaps.map(gap => `${gap.processId}:${gap.date}`).sort()).toEqual([
      'harbor-cs:2026-12-16',
      'northline-cs:2026-12-08',
      'northline-cs:2026-12-09',
      'northline-cs:2026-12-10',
    ])
  })

  it('only schedules people onto processes they are allocated to', () => {
    const source = createScheduleInput(december, rules)
    for (const assignment of generated.assignments) {
      if (!isWorkingShift(assignment.shift) || !assignment.processId) continue
      const employee = source.employees.find(entry => entry.id === assignment.employeeId)
      expect(employee?.allocationIds).toContain(assignment.processId)
    }
  })

  it('opens a coverage gap when Jordan Hale becomes unavailable after generation', () => {
    const before = workingOn(generated, unavailabilityScenario.employeeId, '2026-12-15')
    expect(before?.shift).toBe('M')
    const checked = revalidateRoster(
      createScheduleInput(december, rules, [unavailabilityScenario]),
      generated.assignments,
    )
    for (const date of unavailabilityScenario.dates) {
      expect(checked.assignments.find(item => item.employeeId === unavailabilityScenario.employeeId && item.date === date)?.kind).toBe('unavailable')
      expect(checked.gaps).toContainEqual(expect.objectContaining({ processId: 'sable-ret', date, filled: 0, required: 1 }))
    }
    expect(checked.conflicts.some(conflict => conflict.date === '2026-12-15' && conflict.employeeId === 'E-1008')).toBe(true)
    const others = generated.assignments.filter(item => item.employeeId !== unavailabilityScenario.employeeId)
    for (const cell of others) {
      expect(checked.assignments.find(item => item.employeeId === cell.employeeId && item.date === cell.date)).toEqual(cell)
    }
  })

  it('builds January on its own calendar and does not replay December leave', () => {
    const january = generateRoster(createScheduleInput(new Date(2026, 0, 1), rules))
    expect(january.assignments).toHaveLength(30 * 31)
    expect(january.assignments.every(item => item.date.startsWith('2026-01'))).toBe(true)
    expect(january.gaps).toEqual([])
    expect(workingOn(january, 'E-1001', '2026-01-08')?.shift).toBe('M')
  })

  it('regenerating the month clears the unavailability scenario', () => {
    const generated = generateRoster(createScheduleInput(december, rules))
    const checked = revalidateRoster(createScheduleInput(december, rules, [unavailabilityScenario]), generated.assignments)
    expect(checked.gaps.some(gap => gap.processId === 'sable-ret' && gap.date === '2026-12-15')).toBe(true)
    const reset = generateRoster(createScheduleInput(december, rules))
    expect(reset.assignments).toEqual(generated.assignments)
    expect(reset.gaps.some(gap => gap.processId === 'sable-ret')).toBe(false)
  })
})

function snapshot(assignments: Assignment[]): Assignment[] {
  return assignments.map(item => ({ ...item }))
}

function priorShift(date: string, shift: 'M' | 'A' | 'N'): Assignment {
  return { employeeId: 'E-1', date, shift, brandId: 'brand-a', processId: 'process-a', kind: 'shift' }
}

const deskProcess: Process = {
  id: 'process-a',
  brandId: 'brand-a',
  name: 'CS',
  code: 'CS',
  channel: 'Voice',
  shared: false,
  requiredHeadcount: 1,
  saturdayHeadcount: 0,
  hours: '09:00–18:00',
  openDays: [1, 2, 3, 4, 5],
  closedOnHolidays: true,
}

describe('Saturday headcount', () => {
  it('creates no Saturday demand when Saturday is closed', () => {
    const result = generateRoster(input({
      maxConsecutiveDays: 31,
      demands: [demand({ id: 'process-a', code: 'CS', openDays: [1, 2, 3, 4, 5], saturdayHeadcount: 4 })],
      employees: [person({ id: 'E-1', weeklyOff: [] }), person({ id: 'E-2', weeklyOff: [] })],
    }))
    expect(result.assignments.some(item => item.date === '2026-12-05' && isWorkingShift(item.shift))).toBe(false)
    expect(result.gaps.some(gap => gap.date === '2026-12-05')).toBe(false)
  })

  it('staffs an open Saturday to the configured headcount', () => {
    const result = generateRoster(input({
      maxConsecutiveDays: 31,
      demands: [demand({
        id: 'process-a',
        code: 'CS',
        openDays: [1, 2, 3, 4, 5, 6],
        requiredHeadcount: 1,
        saturdayHeadcount: 2,
      })],
      employees: [person({ id: 'E-1', weeklyOff: [] }), person({ id: 'E-2', weeklyOff: [] })],
    }))
    expect(result.assignments.filter(item => item.date === '2026-12-02' && isWorkingShift(item.shift))).toHaveLength(1)
    expect(result.assignments.filter(item => item.date === '2026-12-05' && isWorkingShift(item.shift))).toHaveLength(2)
    expect(result.gaps.some(gap => gap.date === '2026-12-05')).toBe(false)

    const short = generateRoster(input({
      maxConsecutiveDays: 31,
      demands: [demand({ id: 'process-a', code: 'CS', openDays: [6], saturdayHeadcount: 2 })],
      employees: [person({ id: 'E-1', weeklyOff: [] })],
    }))
    expect(short.gaps.find(gap => gap.date === '2026-12-05')).toMatchObject({ required: 2, filled: 1 })
    expect(short.gaps.some(gap => gap.date === '2026-12-02')).toBe(false)
  })
})

describe('applyRosterEdit', () => {
  it('saves a valid shift change and refreshes coverage and conflicts', () => {
    const schedule = input({})
    const generated = generateRoster(schedule)
    const saved = snapshot(generated.assignments)
    const changed = applyRosterEdit(schedule, generated.assignments, {
      employeeId: 'E-1',
      date: '2026-12-04',
      shift: 'A',
      processId: 'process-a',
    })
    expect(changed.ok).toBe(true)
    if (!changed.ok) return
    expect(changed.assignments.find(item => item.date === '2026-12-04')).toMatchObject({
      shift: 'A',
      processId: 'process-a',
      brandId: 'brand-a',
      kind: 'shift',
    })
    expect(generated.assignments).toEqual(saved)

    const cleared = applyRosterEdit(schedule, changed.assignments, {
      employeeId: 'E-1',
      date: '2026-12-02',
      shift: 'O',
      processId: null,
    })
    expect(cleared.ok).toBe(true)
    if (!cleared.ok) return
    expect(cleared.assignments.find(item => item.date === '2026-12-02')).toMatchObject({ shift: 'O', kind: 'open' })
    expect(cleared.gaps).toContainEqual(expect.objectContaining({ date: '2026-12-02', processId: 'process-a', filled: 0, required: 1 }))
    expect(cleared.conflicts.some(conflict => conflict.date === '2026-12-02' && conflict.type === 'Coverage gap')).toBe(true)

    const before = getDashboardSummary([], [], [deskProcess], changed.assignments, changed.conflicts, [], schedule.month)
    const after = getDashboardSummary([], [], [deskProcess], cleared.assignments, cleared.conflicts, [], schedule.month)
    expect(after.filledSeats).toBe(before.filledSeats - 1)
    expect(after.requiredSeats).toBe(before.requiredSeats)
    expect(after.openConflicts).toBe(before.openConflicts + 1)
    expect(after.coveragePercent).toBeLessThan(before.coveragePercent)
  })

  it('rejects an invalid edit and leaves the roster untouched', () => {
    const schedule = input({
      employees: [person({ id: 'E-1', leaveDates: ['2026-12-08'], compOffDates: ['2026-12-10'] })],
    })
    const generated = generateRoster(schedule)
    const saved = snapshot(generated.assignments)

    expectRejection(applyRosterEdit(schedule, generated.assignments, {
      employeeId: 'E-1', date: '2026-12-06', shift: 'M', processId: 'process-a',
    }), 'weekly off', 'E-1 has a weekly off on 6 Dec 2026, so this shift was not saved.')
    expectRejection(applyRosterEdit(schedule, generated.assignments, {
      employeeId: 'E-1', date: '2026-12-08', shift: 'M', processId: 'process-a',
    }), 'leave', 'E-1 is on approved leave on 8 Dec 2026, so this shift was not saved.')
    expectRejection(applyRosterEdit(schedule, generated.assignments, {
      employeeId: 'E-1', date: '2026-12-10', shift: 'A', processId: 'process-a',
    }), 'comp-off', 'E-1 has a comp-off on 10 Dec 2026, so this shift was not saved.')
    expectRejection(applyRosterEdit(schedule, generated.assignments, {
      employeeId: 'E-1', date: '2026-12-01', shift: 'M', processId: 'process-b',
    }), 'allocation violation', 'E-1 is not allocated to that process, so this shift was not saved.')
    expectRejection(applyRosterEdit(schedule, generated.assignments, {
      employeeId: 'E-1', date: '2026-12-01', shift: 'N', processId: 'process-a',
    }), 'insufficient rest', 'E-1 would have less than 11 hours of rest around 1 Dec 2026, so this shift was not saved.')

    const closed = input({ employees: [person({ id: 'E-1', weeklyOff: [] })] })
    const openSunday = generateRoster(closed)
    const sundaySaved = snapshot(openSunday.assignments)
    expectRejection(applyRosterEdit(closed, openSunday.assignments, {
      employeeId: 'E-1', date: '2026-12-06', shift: 'M', processId: 'process-a',
    }), 'process closed', 'That process is closed on 6 Dec 2026, so this shift was not saved.')
    expect(openSunday.assignments).toEqual(sundaySaved)

    const duplicated = [
      ...generated.assignments,
      { employeeId: 'E-1', date: '2026-12-01', shift: 'A' as const, brandId: 'brand-a', processId: 'process-a', kind: 'shift' as const },
    ]
    const duplicatedSaved = snapshot(duplicated)
    expectRejection(applyRosterEdit(schedule, duplicated, {
      employeeId: 'E-1', date: '2026-12-01', shift: 'A', processId: 'process-a',
    }), 'duplicate assignment', 'E-1 already has a shift on 1 Dec 2026, so this change was not saved.')
    expect(duplicated).toEqual(duplicatedSaved)
    expect(generated.assignments).toEqual(saved)
  })

  it('rejects a shift that would break the consecutive-day cap on either side', () => {
    const schedule = input({
      maxConsecutiveDays: 2,
      employees: [person({ id: 'E-1', weeklyOff: [] })],
    })
    const generated = generateRoster(schedule)
    const saved = snapshot(generated.assignments)
    const edited = applyRosterEdit(schedule, generated.assignments, {
      employeeId: 'E-1',
      date: '2026-12-03',
      shift: 'M',
      processId: 'process-a',
    })
    expectRejection(edited, 'consecutive days', 'E-1 would work more than 2 consecutive days on 3 Dec 2026, so this shift was not saved.')
    expect(generated.assignments).toEqual(saved)
  })
})

describe('process reassignment', () => {
  it('saves a move between two allocated processes and moves the coverage gap', () => {
    const schedule = input({
      demands: [
        demand({ id: 'ops-a', code: 'Operations', brandId: 'brand-a', brandName: 'Brand A', shared: true }),
        demand({ id: 'ops-b', code: 'Operations', brandId: 'brand-b', brandName: 'Brand B', shared: true }),
      ],
      employees: [person({ id: 'E-1', allocationIds: ['ops-a', 'ops-b'] })],
    })
    const generated = generateRoster(schedule)
    const current = generated.assignments.find(item => item.employeeId === 'E-1' && item.date === '2026-12-01')
    const other = current?.processId === 'ops-a' ? 'ops-b' : 'ops-a'
    const saved = snapshot(generated.assignments)
    const edited = applyRosterEdit(schedule, generated.assignments, {
      employeeId: 'E-1',
      date: '2026-12-01',
      shift: 'M',
      processId: other,
    })
    expect(edited.ok).toBe(true)
    if (!edited.ok) return
    expect(edited.assignments.find(item => item.date === '2026-12-01')).toMatchObject({
      processId: other,
      brandId: other === 'ops-a' ? 'brand-a' : 'brand-b',
      shift: 'M',
      kind: 'shift',
    })
    expect(edited.gaps).toContainEqual(expect.objectContaining({ date: '2026-12-01', processId: current?.processId, filled: 0 }))
    expect(edited.conflicts.some(conflict => conflict.date === '2026-12-01' && conflict.summary.includes('0 of 1'))).toBe(true)
    expect(generated.assignments).toEqual(saved)
  })
})

describe('month boundaries', () => {
  it('applies the previous month to rest and the consecutive-day cap', () => {
    const tired = input({
      priorAssignments: [priorShift('2026-11-30', 'N')],
    })
    const rested = generateRoster(tired)
    expect(workingOn(rested, 'E-1', '2026-12-01')).toBeUndefined()
    expect(rested.gaps).toContainEqual(expect.objectContaining({ date: '2026-12-01', filled: 0, required: 1 }))
    expect(revalidateRoster(tired, rested.assignments).assignments).toEqual(rested.assignments)
    const saved = snapshot(rested.assignments)
    expectRejection(applyRosterEdit(tired, rested.assignments, {
      employeeId: 'E-1', date: '2026-12-01', shift: 'M', processId: 'process-a',
    }), 'insufficient rest', 'E-1 would have less than 11 hours of rest around 1 Dec 2026, so this shift was not saved.')
    expect(rested.assignments).toEqual(saved)

    const streak = input({
      maxConsecutiveDays: 2,
      employees: [person({ id: 'E-1', weeklyOff: [] })],
      priorAssignments: [priorShift('2026-11-29', 'M'), priorShift('2026-11-30', 'M')],
    })
    const generated = generateRoster(streak)
    expect(workingOn(generated, 'E-1', '2026-12-01')).toBeUndefined()
    expectRejection(applyRosterEdit(streak, generated.assignments, {
      employeeId: 'E-1', date: '2026-12-01', shift: 'M', processId: 'process-a',
    }), 'consecutive days', 'E-1 would work more than 2 consecutive days on 1 Dec 2026, so this shift was not saved.')
  })
})

describe('published shift windows', () => {
  const laterMorning = {
    M: { start: '12:00', end: '20:00' },
    A: { start: '13:00', end: '21:00' },
    N: { start: '22:00', end: '07:00' },
  }
  const priorNight = [{
    employeeId: 'E-1',
    date: '2026-11-30',
    shift: 'N' as const,
    brandId: 'brand-a',
    processId: 'process-a',
    kind: 'shift' as const,
  }]

  it('measures rest from the windows supplied with the schedule', () => {
    expect(restHoursBetween('N', 'M')).toBe(1)
    expect(restHoursBetween('N', 'M', laterMorning)).toBe(5)
  })

  it('staffs the morning after a night when the published rest or window allows it', () => {
    const blocked = generateRoster(input({ minRestHours: 4, priorAssignments: priorNight }))
    expect(workingOn(blocked, 'E-1', '2026-12-01')).toBeUndefined()

    const shorterRest = generateRoster(input({ minRestHours: 1, priorAssignments: priorNight }))
    expect(workingOn(shorterRest, 'E-1', '2026-12-01')?.shift).toBe('M')

    const laterStart = generateRoster(input({ minRestHours: 4, shifts: laterMorning, priorAssignments: priorNight }))
    expect(workingOn(laterStart, 'E-1', '2026-12-01')?.shift).toBe('M')
  })
})

describe('coverage explanations', () => {
  it('names approved leave when that is why the seat is empty', () => {
    const result = generateRoster(input({
      employees: [person({ id: 'E-1', name: 'Maya Chen', leaveDates: ['2026-12-08'] })],
    }))
    const gap = result.conflicts.find(conflict => conflict.date === '2026-12-08')
    expect(gap?.detail).toContain('Maya Chen is on approved leave.')
    expect(gap?.detail).not.toContain('minimum rest')
    expect(gap?.detail).not.toContain('consecutive-day')
  })

  it('names a rest gap from the previous shift and a consecutive-day gap from the working streak', () => {
    const rested = generateRoster(input({
      priorAssignments: [{
        employeeId: 'E-1',
        date: '2026-11-30',
        shift: 'N',
        brandId: 'brand-a',
        processId: 'process-a',
        kind: 'shift',
      }],
    }))
    expect(rested.conflicts.find(conflict => conflict.date === '2026-12-01')?.detail).toContain('E-1 would have less than the minimum rest.')

    const streak = generateRoster(input({
      maxConsecutiveDays: 2,
      employees: [person({ id: 'E-1', weeklyOff: [] })],
    }))
    expect(streak.conflicts.find(conflict => conflict.date === '2026-12-03')?.detail).toContain('E-1 would exceed the consecutive-day limit.')
  })
})

describe('date helper', () => {
  it('formats local calendar dates without shifting the day', () => {
    expect(dateKey(new Date(2026, 11, 15))).toBe('2026-12-15')
  })
})
