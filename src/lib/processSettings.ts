import type { Process } from '../types.ts'

const STORAGE_KEY = 'rosterflow.processes.v1'

/** Separate from the roster version so a process save cannot discard a published roster. */
export const PROCESS_DATA_VERSION = 1

export const WEEKDAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

export type ProcessSettings = {
  openDays: number[]
  closedOnHolidays: boolean
  requiredHeadcount: number
  saturdayHeadcount: number
  hours: string
}

export type ProcessSettingsRecord = {
  dataVersion: number
  processes: Record<string, ProcessSettings>
}

export function validateProcessSettings(
  value: ProcessSettings,
): { ok: true; value: ProcessSettings } | { ok: false; message: string } {
  const openDays = cleanOpenDays(value.openDays)
  if (!openDays.ok) return openDays
  if (typeof value.closedOnHolidays !== 'boolean') {
    return { ok: false, message: 'Choose whether this process closes on public holidays.' }
  }
  const weekday = cleanHeadcount(value.requiredHeadcount, 'Weekday headcount')
  if (!weekday.ok) return weekday
  const saturday = cleanHeadcount(value.saturdayHeadcount, 'Saturday headcount')
  if (!saturday.ok) return saturday
  const hours = cleanHours(value.hours)
  if (!hours.ok) return hours
  return {
    ok: true,
    value: {
      openDays: openDays.value,
      closedOnHolidays: value.closedOnHolidays,
      requiredHeadcount: weekday.value,
      saturdayHeadcount: saturday.value,
      hours: hours.value,
    },
  }
}

export function acceptStoredProcessSettings(value: unknown, knownIds: readonly string[]): ProcessSettingsRecord | null {
  if (!value || typeof value !== 'object') return null
  const record = value as ProcessSettingsRecord
  if (record.dataVersion !== PROCESS_DATA_VERSION || !record.processes || typeof record.processes !== 'object') return null
  const known = new Set(knownIds)
  const processes: Record<string, ProcessSettings> = {}
  for (const [processId, settings] of Object.entries(record.processes)) {
    if (!known.has(processId)) continue
    const accepted = sanitizeProcessSettings(settings)
    if (accepted) processes[processId] = accepted
  }
  return { dataVersion: PROCESS_DATA_VERSION, processes }
}

export function mergeProcessSettings(catalog: readonly Process[], record: ProcessSettingsRecord | null): Process[] {
  if (!record) return catalog.map(process => process)
  return catalog.map(process => {
    const patch = record.processes[process.id]
    if (!patch) return process
    return {
      ...process,
      openDays: [...patch.openDays],
      closedOnHolidays: patch.closedOnHolidays,
      requiredHeadcount: patch.requiredHeadcount,
      saturdayHeadcount: patch.saturdayHeadcount,
      hours: patch.hours,
    }
  })
}

export function putProcessSettings(
  current: ProcessSettingsRecord | null,
  processId: string,
  value: ProcessSettings,
  knownIds: readonly string[],
): { ok: true; record: ProcessSettingsRecord } | { ok: false; message: string } {
  if (!knownIds.includes(processId)) return { ok: false, message: 'That process is not in the directory.' }
  const valid = validateProcessSettings(value)
  if (!valid.ok) return valid
  return {
    ok: true,
    record: {
      dataVersion: PROCESS_DATA_VERSION,
      processes: {
        ...(current?.processes ?? {}),
        [processId]: valid.value,
      },
    },
  }
}

export function loadProcessSettings(knownIds: readonly string[]): ProcessSettingsRecord | null {
  const store = browserStorage()
  if (!store) return null
  try {
    const raw = store.getItem(STORAGE_KEY)
    if (!raw) return null
    return acceptStoredProcessSettings(JSON.parse(raw) as unknown, knownIds)
  } catch {
    return null
  }
}

export function saveProcessSettings(record: ProcessSettingsRecord): void {
  const store = browserStorage()
  if (!store) return
  try {
    store.setItem(STORAGE_KEY, JSON.stringify(record))
  } catch {
    // The process list still updates in memory when storage is unavailable.
  }
}

export function formatOpenDays(days: readonly number[]): string {
  if (days.length === 0) return 'closed every day'
  if (days.length === 7) return 'every day'
  return englishList(days.map(day => WEEKDAY_NAMES[day] ?? 'unknown'))
}

function sanitizeProcessSettings(value: unknown): ProcessSettings | null {
  if (!value || typeof value !== 'object') return null
  const record = value as ProcessSettings
  const valid = validateProcessSettings({
    openDays: record.openDays,
    closedOnHolidays: record.closedOnHolidays,
    requiredHeadcount: record.requiredHeadcount,
    saturdayHeadcount: record.saturdayHeadcount,
    hours: record.hours,
  })
  return valid.ok ? valid.value : null
}

function cleanOpenDays(values: readonly number[]): { ok: true; value: number[] } | { ok: false; message: string } {
  if (!Array.isArray(values)) return { ok: false, message: 'Choose the days this process is open, or leave them empty to close it.' }
  const days: number[] = []
  for (const day of values) {
    if (typeof day !== 'number' || !Number.isInteger(day) || day < 0 || day > 6) {
      return { ok: false, message: 'Open days must be weekdays from Sunday through Saturday.' }
    }
    if (days.includes(day)) return { ok: false, message: `${WEEKDAY_NAMES[day]} is already an open day.` }
    days.push(day)
  }
  return { ok: true, value: days.sort((left, right) => left - right) }
}

function cleanHeadcount(value: unknown, label: string): { ok: true; value: number } | { ok: false; message: string } {
  if (typeof value === 'string' && value.trim() === '') {
    return { ok: false, message: `${label} must be a whole number of 0 or more.` }
  }
  const count = typeof value === 'number' ? value : Number(value)
  if (!Number.isInteger(count) || count < 0) {
    return { ok: false, message: `${label} must be a whole number of 0 or more.` }
  }
  return { ok: true, value: count }
}

function cleanHours(value: unknown): { ok: true; value: string } | { ok: false; message: string } {
  if (typeof value !== 'string') return { ok: false, message: 'Working hours must look like 09:00–18:00.' }
  const match = /^(\d{1,2}):(\d{2})\s*[–-]\s*(\d{1,2}):(\d{2})$/.exec(value.trim())
  if (!match) return { ok: false, message: 'Working hours must look like 09:00–18:00.' }
  const start = padClock(match[1] ?? '', match[2] ?? '')
  const end = padClock(match[3] ?? '', match[4] ?? '')
  if (!start || !end) return { ok: false, message: 'Working hours must look like 09:00–18:00.' }
  return { ok: true, value: `${start}–${end}` }
}

function padClock(hour: string, minute: string): string | null {
  const hours = Number(hour)
  const minutes = Number(minute)
  if (!Number.isInteger(hours) || !Number.isInteger(minutes) || hours > 23 || minutes > 59) return null
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`
}

function englishList(items: string[]): string {
  if (items.length === 0) return 'none'
  if (items.length === 1) return items[0] ?? 'none'
  if (items.length === 2) return `${items[0]} and ${items[1]}`
  return `${items.slice(0, -1).join(', ')}, and ${items[items.length - 1]}`
}

function browserStorage(): Storage | null {
  try {
    if (typeof localStorage === 'undefined') return null
    return localStorage
  } catch {
    return null
  }
}
