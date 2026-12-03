import { describe, expect, it } from 'vitest'
import { defaultSettings } from '../data/mock.ts'
import { employeeInputFrom, seedCatalog, upsertEmployee, upsertPod } from './catalog.ts'
import { createMemoryStore, DatabaseError, explainDatabaseError } from './dataStore.ts'
import {
  deleteDraft,
  loadOrInitializeWorkspace,
  loadWorkspace,
  saveCatalog,
  saveDraft,
  savePublished,
  saveSettings,
} from './database.ts'
import { catalogToRows, emitSeedSql, rowsToCatalog, rowsToRoster, rosterToRows } from './databaseMap.ts'
import { generatedRoster } from './rosterBuild.ts'
import { ROSTER_MONTH } from './dates.ts'
import type { DataStore } from './dataStore.ts'

function throwingStore(message: string): DataStore {
  const fail = async () => {
    throw new DatabaseError(message)
  }
  return {
    selectAll: fail,
    upsert: fail,
    deleteAll: fail,
    deleteEq: fail,
    deleteIn: fail,
  }
}

describe('database mapping', () => {
  it('round-trips the sample catalog including multi-process allocations', () => {
    const catalog = seedCatalog()
    const restored = rowsToCatalog(catalogToRows(catalog))
    expect(restored.employees).toHaveLength(catalog.employees.length)
    expect(restored.pods).toHaveLength(catalog.pods.length)
    expect(restored.brands).toHaveLength(catalog.brands.length)
    expect(restored.processes).toHaveLength(catalog.processes.length)
    expect(restored.holidays).toEqual(['2026-12-25'])
    expect(restored.pods[0]?.lead).toBe('Rebecca Stone')
    const shared = restored.employees.find(employee => employee.id === 'E-1014')
    expect(shared?.brandId).toBe('')
    expect(shared?.dedicated).toBe(false)
    expect(restored.allocations.filter(item => item.employeeId === 'E-1001').map(item => item.processId).sort()).toEqual([
      'northline-cs',
      'northline-ndr',
    ])
    expect(restored.allocations.filter(item => item.employeeId === 'E-1028')).toHaveLength(2)
    const maya = restored.employees.find(employee => employee.id === 'E-1001')
    expect(maya?.leaveDates).toEqual(['2026-12-08', '2026-12-09', '2026-12-10'])
  })

  it('round-trips a generated roster as draft without changing a published copy', () => {
    const catalog = seedCatalog()
    const published = generatedRoster(ROSTER_MONTH, defaultSettings, catalog)
    const draft = { ...published, scenarioSummary: 'Draft only' }
    const publishedRows = rosterToRows('published', published)
    const draftRows = rosterToRows('draft', draft)
    const headers = [publishedRows.roster, draftRows.roster]
    const assignments = [...publishedRows.assignments, ...draftRows.assignments]
    const conflicts = [...publishedRows.conflicts, ...draftRows.conflicts]
    const loadedPublished = rowsToRoster('published', headers, assignments, conflicts)
    const loadedDraft = rowsToRoster('draft', headers, assignments, conflicts)
    expect(loadedPublished?.assignments).toEqual(published.assignments)
    expect(loadedPublished?.scenarioSummary).toBeUndefined()
    expect(loadedDraft?.scenarioSummary).toBe('Draft only')
  })
})

describe('catalog loading and saving', () => {
  it('saves the catalog to the store and loads the same records', async () => {
    const store = createMemoryStore()
    const added = upsertPod(seedCatalog(), { name: 'Pod Fern', lead: 'Ivy Cole' })
    expect(added.ok).toBe(true)
    if (!added.ok) return
    await saveCatalog(store, added.catalog)
    await saveSettings(store, defaultSettings)
    const loaded = await loadWorkspace(store)
    expect(loaded.catalog.pods.some(pod => pod.name === 'Pod Fern' && pod.lead === 'Ivy Cole')).toBe(true)
    expect(loaded.catalog.employees).toHaveLength(added.catalog.employees.length)
  })

  it('persists extra dedicated allocations after an ordinary employee save', async () => {
    const store = createMemoryStore()
    const catalog = seedCatalog()
    const maya = catalog.employees.find(employee => employee.id === 'E-1001')
    const noah = catalog.employees.find(employee => employee.id === 'E-1010')
    const sofia = catalog.employees.find(employee => employee.id === 'E-1013')
    expect(maya && noah && sofia).toBeTruthy()
    if (!maya || !noah || !sofia) return
    const withMaya = upsertEmployee(catalog, employeeInputFrom(catalog, maya, { role: 'Team Lead' }))
    expect(withMaya.ok).toBe(true)
    if (!withMaya.ok) return
    const withNoah = upsertEmployee(withMaya.catalog, employeeInputFrom(withMaya.catalog, noah, { note: 'Updated note' }))
    expect(withNoah.ok).toBe(true)
    if (!withNoah.ok) return
    const withSofia = upsertEmployee(withNoah.catalog, employeeInputFrom(withNoah.catalog, sofia, { email: 'sofia.rossi@datastraw.example' }))
    expect(withSofia.ok).toBe(true)
    if (!withSofia.ok) return
    await saveCatalog(store, withSofia.catalog)
    const loaded = await loadWorkspace(store)
    expect(loaded.catalog.employees.find(employee => employee.id === 'E-1001')?.role).toBe('Team Lead')
    expect(loaded.catalog.allocations.filter(item => item.employeeId === 'E-1001').map(item => item.processId).sort()).toEqual([
      'northline-cs',
      'northline-ndr',
    ])
    expect(loaded.catalog.allocations.filter(item => item.employeeId === 'E-1010').map(item => item.processId).sort()).toEqual([
      'brightline-always',
      'brightline-cs',
    ])
    expect(loaded.catalog.allocations.filter(item => item.employeeId === 'E-1013').map(item => item.processId).sort()).toEqual([
      'meridian-ops',
      'meridian-ret',
    ])
  })

  it('seeds the sample dataset once and does not duplicate on a second load', async () => {
    const store = createMemoryStore()
    const first = await loadOrInitializeWorkspace(store, (catalog, settings) => generatedRoster(ROSTER_MONTH, settings, catalog))
    expect(first.seeded).toBe(true)
    expect(first.workspace.catalog.employees.length).toBeGreaterThanOrEqual(30)
    expect(first.workspace.published?.assignments.length).toBeGreaterThan(0)
    const second = await loadOrInitializeWorkspace(store, (catalog, settings) => generatedRoster(ROSTER_MONTH, settings, catalog))
    expect(second.seeded).toBe(false)
    expect(second.workspace.catalog.employees).toHaveLength(first.workspace.catalog.employees.length)
    expect((await store.selectAll('employees'))).toHaveLength(first.workspace.catalog.employees.length)
  })
})

describe('database errors', () => {
  it('does not return a browser catalog when the database cannot be read', async () => {
    await expect(loadWorkspace(throwingStore('Could not find the table public.employees'))).rejects.toThrow(
      /Could not find the table/,
    )
  })

  it('does not swallow a failed catalog save', async () => {
    await expect(saveCatalog(throwingStore('permission denied'), seedCatalog())).rejects.toThrow(/permission denied/)
  })

  it('explains missing schema, network, and auth failures', () => {
    expect(explainDatabaseError(new DatabaseError('Could not find the table public.pods in the schema cache'))).toMatch(/schema is missing/)
    expect(explainDatabaseError(new DatabaseError('Failed to fetch'))).toMatch(/could not be reached/i)
    expect(explainDatabaseError(new DatabaseError('row-level security'))).toMatch(/signed in/)
  })
})

describe('roster draft and published persistence', () => {
  it('keeps published assignments when a draft is saved and later discarded', async () => {
    const store = createMemoryStore()
    const catalog = seedCatalog()
    await saveCatalog(store, catalog)
    const published = generatedRoster(ROSTER_MONTH, defaultSettings, catalog)
    const draft = { ...published, scenarioSummary: 'Jordan Hale unavailable 15–17 Dec on this draft.' }
    await savePublished(store, published)
    await saveDraft(store, draft)
    const withDraft = await loadWorkspace(store)
    expect(withDraft.published?.assignments).toEqual(published.assignments)
    expect(withDraft.draft?.scenarioSummary).toContain('draft')
    await deleteDraft(store)
    const afterDiscard = await loadWorkspace(store)
    expect(afterDiscard.draft).toBeNull()
    expect(afterDiscard.published?.assignments).toEqual(published.assignments)
    expect(afterDiscard.published?.conflicts).toEqual(published.conflicts)
  })

  it('replaces a published roster only when savePublished is called', async () => {
    const store = createMemoryStore()
    const catalog = seedCatalog()
    await saveCatalog(store, catalog)
    const published = generatedRoster(ROSTER_MONTH, defaultSettings, catalog)
    await savePublished(store, published)
    const draft = { ...published, month: '2027-01', scenarioSummary: 'January draft' }
    await saveDraft(store, draft)
    const loaded = await loadWorkspace(store)
    expect(loaded.published?.month).toBe('2026-12')
    expect(loaded.draft?.month).toBe('2027-01')
    await savePublished(store, draft)
    await deleteDraft(store)
    const publishedNow = await loadWorkspace(store)
    expect(publishedNow.published?.month).toBe('2027-01')
    expect(publishedNow.draft).toBeNull()
  })
})

describe('seed SQL', () => {
  it('emits idempotent upserts for the existing sample', () => {
    const sql = emitSeedSql(seedCatalog(), defaultSettings)
    expect(sql).toContain('on conflict')
    expect(sql).toContain('E-1001')
    expect(sql).toContain('E-1030')
    expect(sql).toContain('northline-cs')
    expect(sql).toContain('northline-ndr')
    expect(sql).toContain('brightline-always')
    expect(sql).not.toContain('brightline-ops')
    expect(sql).toContain('2026-12-25')
    expect(sql).toContain('Maya Chen')
  })
})
