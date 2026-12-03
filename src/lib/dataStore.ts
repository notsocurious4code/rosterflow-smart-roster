import type { SupabaseClient } from '@supabase/supabase-js'

export type Row = Record<string, unknown>

export type DataStore = {
  selectAll(table: string): Promise<Row[]>
  upsert(table: string, rows: Row[], keys: readonly string[]): Promise<void>
  deleteAll(table: string): Promise<void>
  deleteEq(table: string, column: string, value: string): Promise<void>
  deleteIn(table: string, column: string, values: string[]): Promise<void>
}

export class DatabaseError extends Error {
  constructor(message: string, cause?: unknown) {
    super(message, cause === undefined ? undefined : { cause })
    this.name = 'DatabaseError'
  }
}

export function explainDatabaseError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error)
  if (/Failed to fetch|NetworkError|fetch failed|Load failed/i.test(message)) {
    return 'The database could not be reached. Check your network and VITE_SUPABASE_URL, then retry. RosterFlow did not fall back to browser storage.'
  }
  if (/relation .* does not exist|Could not find the table|schema cache/i.test(message)) {
    return 'The database schema is missing. Apply supabase/migrations/001_init.sql in the Supabase SQL editor, then reload. RosterFlow did not fall back to browser storage.'
  }
  if (/JWT|not authenticated|permission denied|row-level security|RLS/i.test(message)) {
    return 'You need to be signed in to read or write roster data. An unauthenticated visitor cannot edit employees, assignments, or rosters.'
  }
  return message
}

export function createSupabaseStore(client: SupabaseClient): DataStore {
  return {
    async selectAll(table) {
      const { data, error } = await client.from(table).select('*')
      if (error) throw new DatabaseError(error.message, error)
      return (data ?? []) as Row[]
    },
    async upsert(table, rows, keys) {
      if (rows.length === 0) return
      for (const batch of chunk(rows, 500)) {
        const { error } = await client.from(table).upsert(batch, { onConflict: keys.join(',') })
        if (error) throw new DatabaseError(error.message, error)
      }
    },
    async deleteAll(table) {
      const { error } = await client.from(table).delete().not(matchColumn(table), 'is', null)
      if (error) throw new DatabaseError(error.message, error)
    },
    async deleteEq(table, column, value) {
      const { error } = await client.from(table).delete().eq(column, value)
      if (error) throw new DatabaseError(error.message, error)
    },
    async deleteIn(table, column, values) {
      if (values.length === 0) return
      const { error } = await client.from(table).delete().in(column, values)
      if (error) throw new DatabaseError(error.message, error)
    },
  }
}

function matchColumn(table: string): string {
  if (table === 'pod_leads') return 'pod_id'
  if (table === 'process_open_days' || table === 'process_allocations') return 'process_id'
  if (table === 'employee_skills' || table === 'employee_weekly_offs' || table === 'employee_leave_dates' || table === 'employee_comp_off_dates') {
    return 'employee_id'
  }
  if (table === 'public_holidays') return 'holiday_date'
  if (table === 'roster_assignments' || table === 'roster_conflicts') return 'roster_kind'
  return 'id'
}

function chunk<T>(items: readonly T[], size: number): T[][] {
  const batches: T[][] = []
  for (let index = 0; index < items.length; index += size) {
    batches.push(items.slice(index, index + size))
  }
  return batches
}

export function createMemoryStore(initial: Record<string, Row[]> = {}): DataStore & { snapshot(): Record<string, Row[]> } {
  const tables = new Map<string, Row[]>()
  for (const [name, rows] of Object.entries(initial)) {
    tables.set(name, rows.map(row => ({ ...row })))
  }

  function rowsOf(table: string): Row[] {
    const current = tables.get(table)
    if (current) return current
    const created: Row[] = []
    tables.set(table, created)
    return created
  }

  return {
    async selectAll(table) {
      return rowsOf(table).map(row => ({ ...row }))
    },
    async upsert(table, rows, keys) {
      const current = rowsOf(table)
      for (const row of rows) {
        const token = keyToken(row, keys)
        const index = current.findIndex(item => keyToken(item, keys) === token)
        if (index >= 0) current[index] = { ...row }
        else current.push({ ...row })
      }
    },
    async deleteAll(table) {
      tables.set(table, [])
    },
    async deleteEq(table, column, value) {
      tables.set(table, rowsOf(table).filter(row => String(row[column] ?? '') !== value))
    },
    async deleteIn(table, column, values) {
      const keep = new Set(values)
      tables.set(table, rowsOf(table).filter(row => !keep.has(String(row[column] ?? ''))))
    },
    snapshot() {
      const copy: Record<string, Row[]> = {}
      for (const [name, rows] of tables) copy[name] = rows.map(row => ({ ...row }))
      return copy
    },
  }
}

function keyToken(row: Row, keys: readonly string[]): string {
  return keys.map(key => String(row[key] ?? '')).join('\0')
}
