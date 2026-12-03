import { format } from 'date-fns'
import { dateKey, daysInMonth } from './dates.ts'
import { isWorkingShift } from './shifts.ts'
import type { Assignment, Brand, Conflict, Employee, Process } from '../types.ts'

export type DashboardSummary = {
  totalEmployees: number
  activeEmployees: number
  onLeave: number
  training: number
  totalBrands: number
  totalProcesses: number
  scheduledEmployees: number
  filledSeats: number
  requiredSeats: number
  coveragePercent: number
  openConflicts: number
  highConflicts: number
}

export type DayCoverage = {
  date: Date
  key: string
  label: string
  filled: number
  required: number
  percent: number
}

export type BrandCoverage = {
  brandId: string
  name: string
  filled: number
  required: number
  percent: number
}

export function requiredSeatsForDate(date: Date, processList: Process[], holidays: readonly string[]): number {
  const key = dateKey(date)
  const holiday = holidays.includes(key)
  const day = date.getDay()
  return processList.reduce((sum, entry) => {
    if (holiday && entry.closedOnHolidays) return sum
    if (!entry.openDays.includes(day)) return sum
    if (day === 6) return sum + entry.saturdayHeadcount
    return sum + entry.requiredHeadcount
  }, 0)
}

function filledOn(key: string, assignmentList: Assignment[], brandId?: string): number {
  return assignmentList.filter(item => {
    if (item.date !== key || !isWorkingShift(item.shift)) return false
    if (!brandId) return true
    return item.brandId === brandId
  }).length
}

export function getDashboardSummary(
  employeeList: Employee[],
  brandList: Brand[],
  processList: Process[],
  assignmentList: Assignment[],
  conflictList: Conflict[],
  holidays: readonly string[],
  month: Date,
): DashboardSummary {
  let requiredSeats = 0
  let filledSeats = 0
  for (const date of daysInMonth(month)) {
    const required = requiredSeatsForDate(date, processList, holidays)
    requiredSeats += required
    if (required === 0) continue
    filledSeats += filledOn(dateKey(date), assignmentList)
  }

  const scheduledEmployees = new Set(
    assignmentList.filter(item => isWorkingShift(item.shift)).map(item => item.employeeId),
  ).size
  const open = conflictList.filter(item => item.status === 'open')

  return {
    totalEmployees: employeeList.length,
    activeEmployees: employeeList.filter(item => item.status === 'active').length,
    onLeave: employeeList.filter(item => item.status === 'on-leave').length,
    training: employeeList.filter(item => item.status === 'training').length,
    totalBrands: brandList.length,
    totalProcesses: processList.length,
    scheduledEmployees,
    filledSeats,
    requiredSeats,
    coveragePercent: requiredSeats === 0 ? 0 : Math.round((filledSeats / requiredSeats) * 100),
    openConflicts: open.length,
    highConflicts: open.filter(item => item.severity === 'high').length,
  }
}

export function getDailyCoverage(
  dates: Date[],
  assignmentList: Assignment[],
  processList: Process[],
  holidays: readonly string[],
): DayCoverage[] {
  return dates.map(date => {
    const key = dateKey(date)
    const required = requiredSeatsForDate(date, processList, holidays)
    const filled = filledOn(key, assignmentList)
    const percent = required === 0 ? 0 : Math.round((filled / required) * 100)
    return {
      date,
      key,
      label: format(date, 'EEE d'),
      filled,
      required,
      percent,
    }
  })
}

export function getBrandCoverage(
  brandList: Brand[],
  processList: Process[],
  assignmentList: Assignment[],
  holidays: readonly string[],
  month: Date,
): BrandCoverage[] {
  const days = daysInMonth(month)

  return brandList.map(brand => {
    const owned = processList.filter(entry => entry.brandId === brand.id)
    let required = 0
    let filled = 0
    for (const date of days) {
      const dayRequired = requiredSeatsForDate(date, owned, holidays)
      required += dayRequired
      if (dayRequired === 0) continue
      filled += filledOn(dateKey(date), assignmentList, brand.id)
    }
    return {
      brandId: brand.id,
      name: brand.name,
      filled,
      required,
      percent: required === 0 ? 0 : Math.round((filled / required) * 100),
    }
  })
}

export function coverageBarClass(percent: number, required: number): string {
  if (required === 0) return 'bg-slate-300'
  if (percent < 80) return 'bg-rose-500'
  if (percent < 88) return 'bg-amber-500'
  return 'bg-accent'
}
