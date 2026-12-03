import { describe, expect, it } from 'vitest'
import { generateRoster, revalidateRoster } from '../engine/schedule.ts'
import { isWorkingShift } from '../lib/shifts.ts'
import {
  ALWAYS_ON_ONLY_IDS,
  brands,
  createScheduleInput,
  defaultSettings,
  employees,
  OPS_ONLY_IDS,
  pods,
  processAllocations,
  processes,
  publicHolidays,
  SHARED_OVERLAP_IDS,
  unavailabilityScenario,
} from './mock.ts'

const processCodes = ['CS', 'ACC', 'NDR', 'Retention', 'Operations'] as const
const rules = { minRestHours: defaultSettings.minRestHours, maxConsecutiveDays: defaultSettings.maxConsecutiveDays }

function allocatedTo(employeeId: string): string[] {
  return processAllocations.filter(item => item.employeeId === employeeId).map(item => item.processId).sort()
}

describe('assessment dataset', () => {
  it('has the required workforce, pods, brands, and processes', () => {
    expect(employees).toHaveLength(30)
    expect(pods).toHaveLength(5)
    expect(pods.every(pod => pod.lead.length > 0)).toBe(true)
    expect(brands).toHaveLength(10)
    expect(processes).toHaveLength(13)
    expect(new Set(processes.map(process => process.code))).toEqual(new Set(processCodes))
    expect(processes.filter(process => process.shared).map(process => process.id).sort()).toEqual([
      'brightline-always',
      'meridian-ops',
    ])
  })

  it('gives exactly 80% of brands one dedicated employee covering every owned process', () => {
    const counts = brands.map(brand => ({
      brand,
      dedicated: employees.filter(employee => employee.dedicated && employee.brandId === brand.id),
    }))
    const single = counts.filter(entry => entry.dedicated.length === 1)
    expect(single).toHaveLength(8)
    expect(counts.filter(entry => entry.dedicated.length !== 1).every(entry => entry.dedicated.length >= 2 && entry.dedicated.length <= 3)).toBe(true)
    for (const entry of single) {
      const person = entry.dedicated[0]!
      const owned = processes.filter(process => process.brandId === entry.brand.id && !process.shared)
      const allocated = new Set(allocatedTo(person.id))
      expect(owned.every(process => allocated.has(process.id))).toBe(true)
    }
  })

  it('makes Northline the multi-process single-employee example', () => {
    const cs = processes.find(process => process.id === 'northline-cs')
    const ndr = processes.find(process => process.id === 'northline-ndr')
    expect(cs?.openDays).toEqual([1, 2, 3, 4])
    expect(ndr?.openDays).toEqual([6])
    expect(ndr?.saturdayHeadcount).toBe(1)
    expect(allocatedTo('E-1001')).toEqual(['northline-cs', 'northline-ndr'])
    expect(employees.filter(employee => employee.dedicated && employee.brandId === 'northline')).toHaveLength(1)
  })

  it('splits Brightline and Meridian dedicated staff with intentional overlap', () => {
    expect(allocatedTo('E-1009')).toEqual(['brightline-cs'])
    expect(allocatedTo('E-1010')).toEqual(['brightline-always', 'brightline-cs'])
    expect(allocatedTo('E-1011')).toEqual(['meridian-ret'])
    expect(allocatedTo('E-1012')).toEqual(['meridian-ret'])
    expect(allocatedTo('E-1013')).toEqual(['meridian-ops', 'meridian-ret'])
    expect(processes.find(process => process.id === 'brightline-cs')?.requiredHeadcount).toBe(1)
    expect(processes.find(process => process.id === 'brightline-always')?.requiredHeadcount).toBe(2)
    expect(processes.find(process => process.id === 'brightline-always')?.saturdayHeadcount).toBe(2)
    expect(processes.find(process => process.id === 'meridian-ops')?.requiredHeadcount).toBe(2)
  })

  it('partitions shared staff instead of assigning everyone to every shared process', () => {
    expect(ALWAYS_ON_ONLY_IDS).toHaveLength(7)
    expect(OPS_ONLY_IDS).toHaveLength(7)
    expect(SHARED_OVERLAP_IDS).toHaveLength(3)
    for (const id of ALWAYS_ON_ONLY_IDS) expect(allocatedTo(id)).toEqual(['brightline-always'])
    for (const id of OPS_ONLY_IDS) expect(allocatedTo(id)).toEqual(['meridian-ops'])
    for (const id of SHARED_OVERLAP_IDS) expect(allocatedTo(id)).toEqual(['brightline-always', 'meridian-ops'])
    expect(processAllocations.filter(item => item.processId === 'brightline-always')).toHaveLength(11)
    expect(processAllocations.filter(item => item.processId === 'meridian-ops')).toHaveLength(11)
    const shared = employees.filter(employee => !employee.dedicated)
    expect(shared).toHaveLength(17)
    expect(shared.some(employee => allocatedTo(employee.id).length === 1)).toBe(true)
    expect(shared.some(employee => allocatedTo(employee.id).length === 2)).toBe(true)
  })

  it('keeps about 80% of brands to a single weekday resource', () => {
    const resources = brands.map(brand => processes
      .filter(process => process.brandId === brand.id && process.openDays.includes(1))
      .reduce((sum, process) => sum + process.requiredHeadcount, 0))
    const single = resources.filter(count => count === 1).length
    expect(single / brands.length).toBeCloseTo(0.8)
    expect(resources.every(count => count >= 1)).toBe(true)
  })

  it('includes a Saturday operation, a 365-day desk, and holiday closure', () => {
    const saturday = processes.filter(process => process.openDays.includes(6) && process.saturdayHeadcount > 0)
    expect(saturday.map(process => process.id).sort()).toEqual(['brightline-always', 'northline-ndr'])
    const alwaysOn = processes.find(process => process.id === 'brightline-always')
    expect(alwaysOn?.openDays).toEqual([0, 1, 2, 3, 4, 5, 6])
    expect(alwaysOn?.closedOnHolidays).toBe(true)
    const weekdayOnly = processes.filter(process => !process.openDays.includes(0) && !process.openDays.includes(6))
    expect(weekdayOnly.length).toBeGreaterThan(0)
    expect(weekdayOnly.every(process => process.saturdayHeadcount === 0)).toBe(true)
    expect(processes.every(process => process.closedOnHolidays)).toBe(true)
    expect(publicHolidays).toContain('2026-12-25')
  })

  it('includes leave, comp-off, weekly offs, unavailability, and Sunday Always-on cover', () => {
    expect(employees.some(employee => employee.leaveDates.length > 0)).toBe(true)
    expect(employees.some(employee => employee.compOffDates.length > 0)).toBe(true)
    expect(employees.some(employee => employee.weeklyOff.includes(0))).toBe(true)
    expect(employees.some(employee => employee.weeklyOff.includes(6) && employee.status === 'active')).toBe(true)
    expect(unavailabilityScenario.dates.length).toBeGreaterThan(0)
    const sundayCover = employees.filter(employee => {
      const allocated = processAllocations.some(item => item.employeeId === employee.id && item.processId === 'brightline-always')
      return allocated && employee.status === 'active' && !employee.weeklyOff.includes(0)
    })
    expect(sundayCover.map(employee => employee.id).sort()).toEqual(['E-1015', 'E-1016'])
  })
})

describe('December generated roster', () => {
  const december = new Date(2026, 11, 1)
  const generated = generateRoster(createScheduleInput(december, rules))

  it('keeps the four intentional published-roster gaps', () => {
    expect(generated.gaps.map(gap => `${gap.processId}:${gap.date}`).sort()).toEqual([
      'harbor-cs:2026-12-16',
      'northline-cs:2026-12-08',
      'northline-cs:2026-12-09',
      'northline-cs:2026-12-10',
    ])
  })

  it('fills Northline NDR on every December Saturday', () => {
    const saturdays = ['2026-12-05', '2026-12-12', '2026-12-19', '2026-12-26']
    for (const date of saturdays) {
      const shifts = generated.assignments.filter(item => item.date === date && item.processId === 'northline-ndr' && isWorkingShift(item.shift))
      expect(shifts, date).toHaveLength(1)
      expect(shifts[0]?.employeeId).toBe('E-1001')
    }
  })

  it('fills Sunday Always-on at two seats without double-booking', () => {
    const sundays = ['2026-12-06', '2026-12-13', '2026-12-20', '2026-12-27']
    for (const date of sundays) {
      const shifts = generated.assignments.filter(item => item.date === date && item.processId === 'brightline-always' && isWorkingShift(item.shift))
      expect(shifts, date).toHaveLength(2)
      expect(new Set(shifts.map(item => item.employeeId)).size).toBe(2)
    }
    expect(generated.assignments.some(item => item.date === '2026-12-05' && item.processId === 'brightline-always' && isWorkingShift(item.shift))).toBe(true)
  })

  it('does not schedule two working processes for Noah or Sofia on the same day', () => {
    for (const employeeId of ['E-1010', 'E-1013']) {
      const working = generated.assignments.filter(item => item.employeeId === employeeId && isWorkingShift(item.shift))
      const dates = working.map(item => item.date)
      expect(dates).toHaveLength(new Set(dates).size)
    }
  })

  it('leaves Christmas unstaffed without calling it a gap', () => {
    expect(generated.assignments.some(item => item.date === '2026-12-25' && isWorkingShift(item.shift))).toBe(false)
    expect(generated.gaps.some(gap => gap.date === '2026-12-25')).toBe(false)
  })

  it('adds only Jordan Hale draft gaps when the unavailability scenario is applied', () => {
    const withScenario = revalidateRoster(
      createScheduleInput(december, rules, [{ employeeId: unavailabilityScenario.employeeId, dates: unavailabilityScenario.dates }]),
      generated.assignments,
    )
    expect(withScenario.gaps.map(gap => `${gap.processId}:${gap.date}`).sort()).toEqual([
      'harbor-cs:2026-12-16',
      'northline-cs:2026-12-08',
      'northline-cs:2026-12-09',
      'northline-cs:2026-12-10',
      'sable-ret:2026-12-15',
      'sable-ret:2026-12-16',
      'sable-ret:2026-12-17',
    ])
  })
})
