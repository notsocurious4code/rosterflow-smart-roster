import type { Catalog } from './catalog.ts'
import { CATALOG_DATA_VERSION } from './catalog.ts'
import { acceptStoredRoster } from './storage.ts'
import type { StoredRoster } from './storage.ts'
import type { Assignment, Brand, Conflict, Employee, Pod, Process, ProcessAllocation, PublishedRules, Settings, ShiftCode } from '../types.ts'
import type { Row } from './dataStore.ts'

export const CATALOG_TABLE_KEYS = {
  pods: ['id'],
  pod_leads: ['pod_id'],
  brands: ['id'],
  processes: ['id'],
  process_open_days: ['process_id', 'weekday'],
  employees: ['id'],
  employee_skills: ['employee_id', 'skill'],
  process_allocations: ['employee_id', 'process_id'],
  employee_weekly_offs: ['employee_id', 'weekday'],
  employee_leave_dates: ['employee_id', 'leave_date'],
  employee_comp_off_dates: ['employee_id', 'comp_off_date'],
  public_holidays: ['holiday_date'],
  workspace_settings: ['id'],
  rosters: ['kind'],
  roster_assignments: ['roster_kind', 'bucket', 'employee_id', 'work_date'],
  roster_conflicts: ['roster_kind', 'conflict_id'],
} as const

export type CatalogRows = {
  pods: Row[]
  pod_leads: Row[]
  brands: Row[]
  processes: Row[]
  process_open_days: Row[]
  employees: Row[]
  employee_skills: Row[]
  process_allocations: Row[]
  employee_weekly_offs: Row[]
  employee_leave_dates: Row[]
  employee_comp_off_dates: Row[]
  public_holidays: Row[]
}

export type RosterRows = {
  roster: Row
  assignments: Row[]
  conflicts: Row[]
}

export function catalogToRows(catalog: Catalog): CatalogRows {
  return {
    pods: catalog.pods.map(pod => ({ id: pod.id, name: pod.name })),
    pod_leads: catalog.pods.map(pod => ({ pod_id: pod.id, name: pod.lead })),
    brands: catalog.brands.map(brand => ({
      id: brand.id,
      name: brand.name,
      industry: brand.industry,
      account_lead: brand.accountLead,
      pod_id: brand.podId,
      status: brand.status,
    })),
    processes: catalog.processes.map(process => ({
      id: process.id,
      brand_id: process.brandId,
      name: process.name,
      code: process.code,
      channel: process.channel,
      shared: process.shared,
      required_headcount: process.requiredHeadcount,
      saturday_headcount: process.saturdayHeadcount,
      hours: process.hours,
      closed_on_holidays: process.closedOnHolidays,
    })),
    process_open_days: catalog.processes.flatMap(process => process.openDays.map(weekday => ({
      process_id: process.id,
      weekday,
    }))),
    employees: catalog.employees.map(employee => ({
      id: employee.id,
      name: employee.name,
      role: employee.role,
      email: employee.email,
      brand_id: employee.brandId.trim() ? employee.brandId : null,
      process_id: employee.processId,
      pod_id: employee.podId,
      dedicated: employee.dedicated,
      status: employee.status,
      shift_preference: employee.shiftPreference,
      hired_on: employee.hiredOn,
      note: employee.note ?? null,
    })),
    employee_skills: catalog.employees.flatMap(employee => employee.skills.map(skill => ({
      employee_id: employee.id,
      skill,
    }))),
    process_allocations: catalog.allocations.map(item => ({
      employee_id: item.employeeId,
      process_id: item.processId,
    })),
    employee_weekly_offs: catalog.employees.flatMap(employee => employee.weeklyOff.map(weekday => ({
      employee_id: employee.id,
      weekday,
    }))),
    employee_leave_dates: catalog.employees.flatMap(employee => employee.leaveDates.map(date => ({
      employee_id: employee.id,
      leave_date: date,
    }))),
    employee_comp_off_dates: catalog.employees.flatMap(employee => employee.compOffDates.map(date => ({
      employee_id: employee.id,
      comp_off_date: date,
    }))),
    public_holidays: catalog.holidays.map(date => ({
      holiday_date: date,
      name: date === '2026-12-25' ? 'Christmas Day' : 'Public holiday',
    })),
  }
}

export function rowsToCatalog(rows: CatalogRows): Catalog {
  const leads = new Map(rows.pod_leads.map(row => [String(row.pod_id), String(row.name)]))
  const openDays = groupList(rows.process_open_days, 'process_id', row => Number(row.weekday))
  const skills = groupList(rows.employee_skills, 'employee_id', row => String(row.skill))
  const weeklyOff = groupList(rows.employee_weekly_offs, 'employee_id', row => Number(row.weekday))
  const leaveDates = groupList(rows.employee_leave_dates, 'employee_id', row => asDate(row.leave_date))
  const compOffDates = groupList(rows.employee_comp_off_dates, 'employee_id', row => asDate(row.comp_off_date))
  const pods: Pod[] = rows.pods.map(row => ({
    id: String(row.id),
    name: String(row.name),
    lead: leads.get(String(row.id)) ?? '',
  }))
  const brands: Brand[] = rows.brands.map(row => ({
    id: String(row.id),
    name: String(row.name),
    industry: String(row.industry),
    accountLead: String(row.account_lead),
    podId: String(row.pod_id),
    status: row.status === 'paused' ? 'paused' : 'active',
  }))
  const processes: Process[] = rows.processes.map(row => ({
    id: String(row.id),
    brandId: String(row.brand_id),
    name: String(row.name),
    code: row.code as Process['code'],
    channel: row.channel as Process['channel'],
    shared: Boolean(row.shared),
    requiredHeadcount: Number(row.required_headcount),
    saturdayHeadcount: Number(row.saturday_headcount),
    hours: String(row.hours),
    openDays: (openDays.get(String(row.id)) ?? []).slice().sort((a, b) => a - b),
    closedOnHolidays: Boolean(row.closed_on_holidays),
  }))
  const employees: Employee[] = rows.employees.map(row => {
    const id = String(row.id)
    const note = row.note == null || String(row.note) === '' ? undefined : String(row.note)
    return {
      id,
      name: String(row.name),
      role: String(row.role),
      email: String(row.email),
      brandId: row.brand_id == null ? '' : String(row.brand_id),
      processId: String(row.process_id),
      podId: String(row.pod_id),
      dedicated: Boolean(row.dedicated),
      status: row.status as Employee['status'],
      shiftPreference: String(row.shift_preference) as ShiftCode,
      skills: skills.get(id) ?? [],
      hiredOn: asDate(row.hired_on),
      weeklyOff: (weeklyOff.get(id) ?? []).slice().sort((a, b) => a - b),
      leaveDates: (leaveDates.get(id) ?? []).slice().sort(),
      compOffDates: (compOffDates.get(id) ?? []).slice().sort(),
      ...(note ? { note } : {}),
    }
  })
  const allocations: ProcessAllocation[] = rows.process_allocations.map(row => ({
    employeeId: String(row.employee_id),
    processId: String(row.process_id),
  }))
  return {
    dataVersion: CATALOG_DATA_VERSION,
    pods,
    brands,
    processes,
    employees,
    allocations,
    holidays: rows.public_holidays.map(row => asDate(row.holiday_date)).sort(),
  }
}

export function settingsToRow(settings: Settings): Row {
  return {
    id: 'default',
    organisation: settings.organisation,
    site: settings.site,
    timezone: settings.timezone,
    min_rest_hours: settings.minRestHours,
    max_consecutive_days: settings.maxConsecutiveDays,
    shifts: settings.shifts,
    notify_conflicts: settings.notifyConflicts,
    notify_coverage: settings.notifyCoverage,
  }
}

export function rowToSettings(row: Row | undefined, fallback: Settings): Settings {
  if (!row) return fallback
  const shifts = row.shifts as Settings['shifts'] | undefined
  if (!shifts?.M || !shifts?.A || !shifts?.N) return fallback
  return {
    organisation: String(row.organisation),
    site: String(row.site),
    timezone: String(row.timezone),
    minRestHours: Number(row.min_rest_hours),
    maxConsecutiveDays: Number(row.max_consecutive_days),
    shifts,
    notifyConflicts: Boolean(row.notify_conflicts),
    notifyCoverage: Boolean(row.notify_coverage),
  }
}

export function rosterToRows(kind: 'draft' | 'published', roster: StoredRoster): RosterRows {
  return {
    roster: {
      kind,
      month: roster.month,
      data_version: roster.dataVersion,
      generated: roster.generated,
      unavailable_applied: roster.unavailableApplied,
      scenario_summary: roster.scenarioSummary ?? null,
      rules: roster.rules,
    },
    assignments: [
      ...roster.assignments.map(item => assignmentRow(kind, 'current', item)),
      ...(roster.priorAssignments ?? []).map(item => assignmentRow(kind, 'prior', item)),
    ],
    conflicts: roster.conflicts.map(conflict => ({
      roster_kind: kind,
      conflict_id: conflict.id,
      type: conflict.type,
      severity: conflict.severity,
      status: conflict.status,
      employee_id: conflict.employeeId,
      brand_id: conflict.brandId,
      work_date: conflict.date,
      summary: conflict.summary,
      detail: conflict.detail,
    })),
  }
}

export function rowsToRoster(kind: 'draft' | 'published', rosterRows: Row[], assignmentRows: Row[], conflictRows: Row[]): StoredRoster | null {
  const header = rosterRows.find(row => row.kind === kind)
  if (!header) return null
  const current = assignmentRows.filter(row => row.roster_kind === kind && row.bucket === 'current').map(rowToAssignment)
  const prior = assignmentRows.filter(row => row.roster_kind === kind && row.bucket === 'prior').map(rowToAssignment)
  const conflicts = conflictRows.filter(row => row.roster_kind === kind).map(rowToConflict)
  return acceptStoredRoster({
    month: String(header.month),
    dataVersion: Number(header.data_version),
    generated: Boolean(header.generated),
    unavailableApplied: Boolean(header.unavailable_applied),
    assignments: current,
    conflicts,
    rules: header.rules as PublishedRules,
    ...(header.scenario_summary ? { scenarioSummary: String(header.scenario_summary) } : {}),
    ...(prior.length > 0 ? { priorAssignments: prior } : {}),
  })
}

export function sqlLiteral(value: unknown): string {
  if (value === null || value === undefined) return 'null'
  if (typeof value === 'boolean') return value ? 'true' : 'false'
  if (typeof value === 'number' && Number.isFinite(value)) return String(value)
  if (typeof value === 'object') return quote(JSON.stringify(value))
  return quote(String(value))
}

export function emitSeedSql(catalog: Catalog, settings: Settings): string {
  const rows = catalogToRows(catalog)
  const settingsRow = settingsToRow(settings)
  const statements = [
    '-- Idempotent sample seed. Safe to run more than once: inserts use ON CONFLICT DO UPDATE.',
    '-- Generated from src/data/mock.ts via catalogToRows. Do not invent a different dataset.',
    'begin;',
    upsertSql('pods', CATALOG_TABLE_KEYS.pods, rows.pods),
    upsertSql('pod_leads', CATALOG_TABLE_KEYS.pod_leads, rows.pod_leads),
    upsertSql('brands', CATALOG_TABLE_KEYS.brands, rows.brands),
    upsertSql('processes', CATALOG_TABLE_KEYS.processes, rows.processes),
    'delete from public.process_open_days;',
    upsertSql('process_open_days', CATALOG_TABLE_KEYS.process_open_days, rows.process_open_days),
    upsertSql('employees', CATALOG_TABLE_KEYS.employees, rows.employees),
    'delete from public.employee_skills;',
    upsertSql('employee_skills', CATALOG_TABLE_KEYS.employee_skills, rows.employee_skills),
    'delete from public.process_allocations;',
    upsertSql('process_allocations', CATALOG_TABLE_KEYS.process_allocations, rows.process_allocations),
    'delete from public.employee_weekly_offs;',
    upsertSql('employee_weekly_offs', CATALOG_TABLE_KEYS.employee_weekly_offs, rows.employee_weekly_offs),
    'delete from public.employee_leave_dates;',
    upsertSql('employee_leave_dates', CATALOG_TABLE_KEYS.employee_leave_dates, rows.employee_leave_dates),
    'delete from public.employee_comp_off_dates;',
    upsertSql('employee_comp_off_dates', CATALOG_TABLE_KEYS.employee_comp_off_dates, rows.employee_comp_off_dates),
    upsertSql('public_holidays', CATALOG_TABLE_KEYS.public_holidays, rows.public_holidays),
    upsertSql('workspace_settings', CATALOG_TABLE_KEYS.workspace_settings, [settingsRow]),
    'commit;',
  ]
  return statements.filter(Boolean).join('\n\n') + '\n'
}

function upsertSql(table: string, keys: readonly string[], rows: Row[]): string {
  if (rows.length === 0) return `-- ${table}: no rows`
  const columns = Object.keys(rows[0]!)
  const values = rows.map(row => `(${columns.map(column => sqlLiteral(row[column])).join(', ')})`).join(',\n  ')
  const updates = columns.filter(column => !keys.includes(column)).map(column => `${column} = excluded.${column}`)
  const action = updates.length > 0
    ? `do update set ${updates.join(', ')}`
    : 'do nothing'
  return `insert into public.${table} (${columns.join(', ')})\nvalues\n  ${values}\non conflict (${keys.join(', ')}) ${action};`
}

function assignmentRow(kind: 'draft' | 'published', bucket: 'current' | 'prior', item: Assignment): Row {
  return {
    roster_kind: kind,
    bucket,
    employee_id: item.employeeId,
    work_date: item.date,
    shift: item.shift,
    brand_id: item.brandId,
    process_id: item.processId,
    kind: item.kind,
  }
}

function rowToAssignment(row: Row): Assignment {
  return {
    employeeId: String(row.employee_id),
    date: asDate(row.work_date),
    shift: String(row.shift) as ShiftCode,
    brandId: row.brand_id == null ? null : String(row.brand_id),
    processId: row.process_id == null ? null : String(row.process_id),
    kind: String(row.kind) as Assignment['kind'],
  }
}

function rowToConflict(row: Row): Conflict {
  return {
    id: String(row.conflict_id),
    type: String(row.type),
    severity: row.severity as Conflict['severity'],
    status: row.status as Conflict['status'],
    employeeId: row.employee_id == null ? null : String(row.employee_id),
    brandId: row.brand_id == null ? null : String(row.brand_id),
    date: asDate(row.work_date),
    summary: String(row.summary),
    detail: String(row.detail),
  }
}

function groupList<T>(rows: Row[], key: string, map: (row: Row) => T): Map<string, T[]> {
  const grouped = new Map<string, T[]>()
  for (const row of rows) {
    const id = String(row[key])
    const list = grouped.get(id) ?? []
    list.push(map(row))
    grouped.set(id, list)
  }
  return grouped
}

function asDate(value: unknown): string {
  if (value instanceof Date) {
    const year = value.getUTCFullYear()
    const month = String(value.getUTCMonth() + 1).padStart(2, '0')
    const day = String(value.getUTCDate()).padStart(2, '0')
    return `${year}-${month}-${day}`
  }
  return String(value).slice(0, 10)
}

function quote(value: string): string {
  return `'${value.replaceAll("'", "''")}'`
}
