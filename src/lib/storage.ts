import type { Assignment, Conflict, PublishedRules } from '../types.ts'

const STORAGE_KEY = 'rosterflow.roster.v1'
const DRAFT_KEY = 'rosterflow.draft.v1'

/** Bump when the sample dataset changes so an older saved roster is not used for coverage. */
export const ROSTER_DATA_VERSION = 2

export type StoredRoster = {
  month: string
  dataVersion: number
  generated: boolean
  unavailableApplied: boolean
  assignments: Assignment[]
  conflicts: Conflict[]
  rules: PublishedRules
  /** Shown after the Jordan Hale scenario until the month is generated again. */
  scenarioSummary?: string
  /** Assignments from the previous month, when that month was the one just replaced. */
  priorAssignments?: Assignment[]
}

export function loadRoster(): StoredRoster | null {
  const store = browserStorage()
  if (!store) return null
  try {
    const raw = store.getItem(STORAGE_KEY)
    if (!raw) return null
    const parsed: unknown = JSON.parse(raw)
    return acceptStoredRoster(parsed)
  } catch {
    return null
  }
}

export function saveRoster(roster: StoredRoster): void {
  writeKey(STORAGE_KEY, roster)
}

export function loadDraft(): StoredRoster | null {
  const store = browserStorage()
  if (!store) return null
  try {
    const raw = store.getItem(DRAFT_KEY)
    if (!raw) return null
    const parsed: unknown = JSON.parse(raw)
    return acceptStoredRoster(parsed)
  } catch {
    return null
  }
}

export function saveDraft(roster: StoredRoster): void {
  writeKey(DRAFT_KEY, roster)
}

export function clearDraft(): void {
  const store = browserStorage()
  if (!store) return
  try {
    store.removeItem(DRAFT_KEY)
  } catch {
    // The in-memory draft is still cleared by the caller.
  }
}

function writeKey(key: string, roster: StoredRoster): void {
  const store = browserStorage()
  if (!store) return
  try {
    store.setItem(key, JSON.stringify(roster))
  } catch {
    // The roster still updates in memory when storage is unavailable.
  }
}

function browserStorage(): Storage | null {
  try {
    if (typeof localStorage === 'undefined') return null
    return localStorage
  } catch {
    return null
  }
}

export function acceptStoredRoster(value: unknown): StoredRoster | null {
  if (!isStoredRoster(value)) return null
  if (value.dataVersion !== ROSTER_DATA_VERSION) return null
  return value
}

function isStoredRoster(value: unknown): value is StoredRoster {
  if (!value || typeof value !== 'object') return false
  const record = value as StoredRoster
  return typeof record.month === 'string'
    && typeof record.dataVersion === 'number'
    && typeof record.generated === 'boolean'
    && typeof record.unavailableApplied === 'boolean'
    && Array.isArray(record.assignments)
    && Array.isArray(record.conflicts)
    && isPublishedRules(record.rules)
    && (record.scenarioSummary === undefined || typeof record.scenarioSummary === 'string')
    && (record.priorAssignments === undefined || Array.isArray(record.priorAssignments))
}

function isPublishedRules(value: unknown): value is PublishedRules {
  if (!value || typeof value !== 'object') return false
  const rules = value as PublishedRules
  return typeof rules.minRestHours === 'number'
    && typeof rules.maxConsecutiveDays === 'number'
    && isShiftWindow(rules.shifts?.M)
    && isShiftWindow(rules.shifts?.A)
    && isShiftWindow(rules.shifts?.N)
}

function isShiftWindow(value: unknown): boolean {
  if (!value || typeof value !== 'object') return false
  const window = value as { label?: unknown; start?: unknown; end?: unknown }
  return typeof window.label === 'string' && typeof window.start === 'string' && typeof window.end === 'string'
}
