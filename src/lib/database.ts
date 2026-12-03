import { defaultSettings } from '../data/mock.ts'
import type { Settings } from '../types.ts'
import { seedCatalog, type Catalog } from './catalog.ts'
import type { DataStore, Row } from './dataStore.ts'
import {
  CATALOG_TABLE_KEYS,
  catalogToRows,
  rowsToCatalog,
  rowsToRoster,
  rosterToRows,
  rowToSettings,
  settingsToRow,
} from './databaseMap.ts'
import type { StoredRoster } from './storage.ts'

export type Workspace = {
  catalog: Catalog
  settings: Settings
  published: StoredRoster | null
  draft: StoredRoster | null
}

const CHILD_TABLES = [
  'process_open_days',
  'employee_skills',
  'process_allocations',
  'employee_weekly_offs',
  'employee_leave_dates',
  'employee_comp_off_dates',
] as const

export async function loadWorkspace(store: DataStore, fallbackSettings: Settings = defaultSettings): Promise<Workspace> {
  const [
    pods,
    podLeads,
    brands,
    processes,
    processOpenDays,
    employees,
    skills,
    allocations,
    weeklyOffs,
    leaveDates,
    compOffDates,
    holidays,
    settingsRows,
    rosterHeaders,
    assignmentRows,
    conflictRows,
  ] = await Promise.all([
    store.selectAll('pods'),
    store.selectAll('pod_leads'),
    store.selectAll('brands'),
    store.selectAll('processes'),
    store.selectAll('process_open_days'),
    store.selectAll('employees'),
    store.selectAll('employee_skills'),
    store.selectAll('process_allocations'),
    store.selectAll('employee_weekly_offs'),
    store.selectAll('employee_leave_dates'),
    store.selectAll('employee_comp_off_dates'),
    store.selectAll('public_holidays'),
    store.selectAll('workspace_settings'),
    store.selectAll('rosters'),
    store.selectAll('roster_assignments'),
    store.selectAll('roster_conflicts'),
  ])

  const catalog = rowsToCatalog({
    pods,
    pod_leads: podLeads,
    brands,
    processes,
    process_open_days: processOpenDays,
    employees,
    employee_skills: skills,
    process_allocations: allocations,
    employee_weekly_offs: weeklyOffs,
    employee_leave_dates: leaveDates,
    employee_comp_off_dates: compOffDates,
    public_holidays: holidays,
  })

  return {
    catalog,
    settings: rowToSettings(settingsRows[0], fallbackSettings),
    published: rowsToRoster('published', rosterHeaders, assignmentRows, conflictRows),
    draft: rowsToRoster('draft', rosterHeaders, assignmentRows, conflictRows),
  }
}

export async function saveCatalog(store: DataStore, catalog: Catalog): Promise<void> {
  const rows = catalogToRows(catalog)
  await store.upsert('pods', rows.pods, CATALOG_TABLE_KEYS.pods)
  await store.upsert('pod_leads', rows.pod_leads, CATALOG_TABLE_KEYS.pod_leads)
  await store.upsert('brands', rows.brands, CATALOG_TABLE_KEYS.brands)
  await store.upsert('processes', rows.processes, CATALOG_TABLE_KEYS.processes)
  await store.upsert('employees', rows.employees, CATALOG_TABLE_KEYS.employees)
  await store.upsert('public_holidays', rows.public_holidays, CATALOG_TABLE_KEYS.public_holidays)

  for (const table of CHILD_TABLES) {
    await store.deleteAll(table)
  }
  await store.upsert('process_open_days', rows.process_open_days, CATALOG_TABLE_KEYS.process_open_days)
  await store.upsert('employee_skills', rows.employee_skills, CATALOG_TABLE_KEYS.employee_skills)
  await store.upsert('process_allocations', rows.process_allocations, CATALOG_TABLE_KEYS.process_allocations)
  await store.upsert('employee_weekly_offs', rows.employee_weekly_offs, CATALOG_TABLE_KEYS.employee_weekly_offs)
  await store.upsert('employee_leave_dates', rows.employee_leave_dates, CATALOG_TABLE_KEYS.employee_leave_dates)
  await store.upsert('employee_comp_off_dates', rows.employee_comp_off_dates, CATALOG_TABLE_KEYS.employee_comp_off_dates)

  await deleteMissing(store, 'employees', 'id', rows.employees)
  await deleteMissing(store, 'processes', 'id', rows.processes)
  await deleteMissing(store, 'brands', 'id', rows.brands)
  await deleteMissing(store, 'pod_leads', 'pod_id', rows.pod_leads)
  await deleteMissing(store, 'pods', 'id', rows.pods)
  await deleteMissing(store, 'public_holidays', 'holiday_date', rows.public_holidays)
}

export async function saveSettings(store: DataStore, settings: Settings): Promise<void> {
  await store.upsert('workspace_settings', [settingsToRow(settings)], CATALOG_TABLE_KEYS.workspace_settings)
}

export async function savePublished(store: DataStore, roster: StoredRoster): Promise<void> {
  await saveRosterKind(store, 'published', roster)
}

export async function saveDraft(store: DataStore, roster: StoredRoster): Promise<void> {
  await saveRosterKind(store, 'draft', roster)
}

export async function deleteDraft(store: DataStore): Promise<void> {
  await store.deleteEq('roster_assignments', 'roster_kind', 'draft')
  await store.deleteEq('roster_conflicts', 'roster_kind', 'draft')
  await store.deleteEq('rosters', 'kind', 'draft')
}

export async function loadOrInitializeWorkspace(
  store: DataStore,
  createPublished: (catalog: Catalog, settings: Settings) => StoredRoster,
  fallbackSettings: Settings = defaultSettings,
): Promise<{ workspace: Workspace; seeded: boolean }> {
  const loaded = await loadWorkspace(store, fallbackSettings)
  if (loaded.catalog.employees.length > 0) {
    if (loaded.published) return { workspace: loaded, seeded: false }
    const published = createPublished(loaded.catalog, loaded.settings)
    await savePublished(store, published)
    return { workspace: { ...loaded, published }, seeded: false }
  }

  const catalog = seedCatalog()
  const settings = fallbackSettings
  await saveCatalog(store, catalog)
  await saveSettings(store, settings)
  const published = createPublished(catalog, settings)
  await savePublished(store, published)
  return {
    workspace: { catalog, settings, published, draft: null },
    seeded: true,
  }
}

async function saveRosterKind(store: DataStore, kind: 'draft' | 'published', roster: StoredRoster): Promise<void> {
  const rows = rosterToRows(kind, roster)
  await store.upsert('rosters', [rows.roster], CATALOG_TABLE_KEYS.rosters)
  await store.deleteEq('roster_assignments', 'roster_kind', kind)
  await store.deleteEq('roster_conflicts', 'roster_kind', kind)
  await store.upsert('roster_assignments', rows.assignments, CATALOG_TABLE_KEYS.roster_assignments)
  await store.upsert('roster_conflicts', rows.conflicts, CATALOG_TABLE_KEYS.roster_conflicts)
}

async function deleteMissing(store: DataStore, table: string, column: string, keepRows: Row[]): Promise<void> {
  const existing = await store.selectAll(table)
  const keep = new Set(keepRows.map(row => String(row[column])))
  const extra = existing.map(row => String(row[column])).filter(id => !keep.has(id))
  await store.deleteIn(table, column, extra)
}

