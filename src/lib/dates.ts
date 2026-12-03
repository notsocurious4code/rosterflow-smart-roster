import { eachDayOfInterval, format } from 'date-fns'

/** Fixed demo clock so the published December roster stays aligned with "today". */
export const APP_TODAY = new Date(2026, 11, 1)
export const ROSTER_MONTH = new Date(2026, 11, 1)
export const APP_TODAY_KEY = format(APP_TODAY, 'yyyy-MM-dd')

export function dateKey(date: Date): string {
  return format(date, 'yyyy-MM-dd')
}

export function parseDateKey(key: string): Date {
  const [year, month, day] = key.split('-').map(Number)
  return new Date(year ?? 2026, (month ?? 1) - 1, day ?? 1)
}

export function formatLongDate(key: string): string {
  return format(parseDateKey(key), 'd MMM yyyy')
}

export function isOperatingDay(date: Date): boolean {
  return date.getDay() !== 0
}

export function monthFromKey(key: string): Date {
  const [year, month] = key.split('-').map(Number)
  return new Date(year ?? 2026, (month ?? 1) - 1, 1)
}

export function daysInMonth(month: Date): Date[] {
  const start = new Date(month.getFullYear(), month.getMonth(), 1)
  const end = new Date(month.getFullYear(), month.getMonth() + 1, 0)
  return eachDayOfInterval({ start, end })
}
