import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const migration = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), '../../supabase/migrations/001_init.sql'),
  'utf8',
)

describe('database access restrictions', () => {
  it('enables row level security on every operational table', () => {
    const tables = [
      'pods',
      'pod_leads',
      'brands',
      'processes',
      'process_open_days',
      'employees',
      'employee_skills',
      'process_allocations',
      'employee_weekly_offs',
      'employee_leave_dates',
      'employee_comp_off_dates',
      'public_holidays',
      'workspace_settings',
      'rosters',
      'roster_assignments',
      'roster_conflicts',
    ]
    for (const table of tables) {
      expect(migration).toContain(`'${table}'`)
    }
    expect(migration).toContain('enable row level security')
    expect(migration).toContain('force row level security')
    expect(migration).toContain('to authenticated')
    expect(migration).toContain('revoke all on table public.%I from anon, public')
    expect(migration).toContain('revoke all on schema public from anon')
    expect(migration).not.toMatch(/to anon/)
    expect(migration).not.toMatch(/for all.*using \(true\)/)
    expect(migration).not.toMatch(/create policy .*anon/i)
  })

  it('does not grant unrestricted anonymous writes', () => {
    expect(migration).not.toMatch(/grant insert, update, delete on table public\.\w+ to anon/)
    expect(migration).not.toMatch(/for insert to anon/)
    expect(migration).not.toMatch(/for update to anon/)
    expect(migration).not.toMatch(/for delete to anon/)
  })
})
