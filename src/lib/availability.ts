import type { Employee } from '../types.ts'
import { formatLongDate } from './dates.ts'

const STORAGE_KEY = 'rosterflow.availability.v1'

/** Separate from the roster version so an availability save cannot discard a published roster. */
export const AVAILABILITY_DATA_VERSION = 1

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

export type EmployeeAvailability = {
  weeklyOff: number[]
  leaveDates: string[]
  compOffDates: string[]
}

export type AvailabilityRecord = {
  dataVersion: number
  employees: Record<string, EmployeeAvailability>
}

export function validateAvailability(
  value: EmployeeAvailability,
): { ok: true; value: EmployeeAvailability } | { ok: false; message: string } {
  const weeklyOff = cleanWeekdays(value.weeklyOff)
  if (!weeklyOff.ok) return weeklyOff
  const leaveDates = cleanDates(value.leaveDates, 'planned leave')
  if (!leaveDates.ok) return leaveDates
  const compOffDates = cleanDates(value.compOffDates, 'comp-off')
  if (!compOffDates.ok) return compOffDates
  const overlap = leaveDates.value.find(date => compOffDates.value.includes(date))
  if (overlap) {
    return { ok: false, message: `${formatLongDate(overlap)} cannot be both planned leave and a comp-off.` }
  }
  return { ok: true, value: { weeklyOff: weeklyOff.value, leaveDates: leaveDates.value, compOffDates: compOffDates.value } }
}

export function acceptStoredAvailability(value: unknown, knownIds: readonly string[]): AvailabilityRecord | null {
  if (!value || typeof value !== 'object') return null
  const record = value as AvailabilityRecord
  if (record.dataVersion !== AVAILABILITY_DATA_VERSION || !record.employees || typeof record.employees !== 'object') return null
  const known = new Set(knownIds)
  const employees: Record<string, EmployeeAvailability> = {}
  for (const [employeeId, availability] of Object.entries(record.employees)) {
    if (!known.has(employeeId)) continue
    const accepted = sanitizeAvailability(availability)
    if (accepted) employees[employeeId] = accepted
  }
  return { dataVersion: AVAILABILITY_DATA_VERSION, employees }
}

export function mergeAvailability(catalog: readonly Employee[], record: AvailabilityRecord | null): Employee[] {
  if (!record) return catalog.map(employee => employee)
  return catalog.map(employee => {
    const patch = record.employees[employee.id]
    if (!patch) return employee
    return {
      ...employee,
      weeklyOff: [...patch.weeklyOff],
      leaveDates: [...patch.leaveDates],
      compOffDates: [...patch.compOffDates],
    }
  })
}

export function putEmployeeAvailability(
  current: AvailabilityRecord | null,
  employeeId: string,
  value: EmployeeAvailability,
  knownIds: readonly string[],
): { ok: true; record: AvailabilityRecord } | { ok: false; message: string } {
  if (!knownIds.includes(employeeId)) return { ok: false, message: 'That employee is not in the directory.' }
  const valid = validateAvailability(value)
  if (!valid.ok) return valid
  return {
    ok: true,
    record: {
      dataVersion: AVAILABILITY_DATA_VERSION,
      employees: {
        ...(current?.employees ?? {}),
        [employeeId]: valid.value,
      },
    },
  }
}

export function loadAvailability(knownIds: readonly string[]): AvailabilityRecord | null {
  const store = browserStorage()
  if (!store) return null
  try {
    const raw = store.getItem(STORAGE_KEY)
    if (!raw) return null
    return acceptStoredAvailability(JSON.parse(raw) as unknown, knownIds)
  } catch {
    return null
  }
}

export function saveAvailability(record: AvailabilityRecord): void {
  const store = browserStorage()
  if (!store) return
  try {
    store.setItem(STORAGE_KEY, JSON.stringify(record))
  } catch {
    // The directory still updates in memory when storage is unavailable.
  }
}

function sanitizeAvailability(value: unknown): EmployeeAvailability | null {
  if (!value || typeof value !== 'object') return null
  const record = value as EmployeeAvailability
  if (!Array.isArray(record.weeklyOff) || !Array.isArray(record.leaveDates) || !Array.isArray(record.compOffDates)) return null
  const valid = validateAvailability({
    weeklyOff: record.weeklyOff,
    leaveDates: record.leaveDates,
    compOffDates: record.compOffDates,
  })
  return valid.ok ? valid.value : null
}

function cleanWeekdays(values: readonly number[]): { ok: true; value: number[] } | { ok: false; message: string } {
  const days: number[] = []
  for (const day of values) {
    if (typeof day !== 'number' || !Number.isInteger(day) || day < 0 || day > 6) {
      return { ok: false, message: 'Weekly off must be a day from Sunday through Saturday.' }
    }
    if (days.includes(day)) return { ok: false, message: `${WEEKDAYS[day]} is already a weekly off.` }
    days.push(day)
  }
  return { ok: true, value: days.sort((left, right) => left - right) }
}

function cleanDates(
  values: readonly string[],
  label: 'planned leave' | 'comp-off',
): { ok: true; value: string[] } | { ok: false; message: string } {
  const dates: string[] = []
  for (const date of values) {
    if (typeof date !== 'string' || !isRealDate(date)) {
      return { ok: false, message: date ? `${date} is not a real calendar date.` : 'Choose a date.' }
    }
    if (dates.includes(date)) {
      const named = formatLongDate(date)
      return { ok: false, message: label === 'planned leave' ? `${named} is already planned leave.` : `${named} is already a comp-off.` }
    }
    dates.push(date)
  }
  return { ok: true, value: dates.sort() }
}

function isRealDate(key: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) return false
  const [year, month, day] = key.split('-').map(Number)
  if (!year || !month || !day) return false
  const date = new Date(year, month - 1, day)
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day
}

function browserStorage(): Storage | null {
  try {
    if (typeof localStorage === 'undefined') return null
    return localStorage
  } catch {
    return null
  }
}
