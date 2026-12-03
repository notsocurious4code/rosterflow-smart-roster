import { brands, employees, pods, processAllocations, processes, publicHolidays } from '../data/mock.ts'
import type {
  Assignment,
  Brand,
  Channel,
  Employee,
  EmployeeStatus,
  Pod,
  Process,
  ProcessAllocation,
  ProcessCode,
  ShiftCode,
} from '../types.ts'
import { loadAvailability, mergeAvailability, validateAvailability } from './availability.ts'
import { loadProcessSettings, mergeProcessSettings, validateProcessSettings } from './processSettings.ts'

const STORAGE_KEY = 'rosterflow.catalog.v1'

/** Browser overlay used by unit tests and older local saves. The running app loads the catalog from Supabase. */
export const CATALOG_DATA_VERSION = 1

export const PROCESS_CODES: ProcessCode[] = ['CS', 'ACC', 'NDR', 'Retention', 'Operations']
export const CHANNELS: Channel[] = ['Voice', 'Chat', 'Email', 'Back office']
export const EMPLOYEE_STATUSES: EmployeeStatus[] = ['active', 'on-leave', 'training']

export type Catalog = {
  dataVersion: number
  pods: Pod[]
  brands: Brand[]
  processes: Process[]
  employees: Employee[]
  allocations: ProcessAllocation[]
  holidays: string[]
}

export type SaveResult = { saved: boolean; message: string }

export type CatalogResult = { ok: true; catalog: Catalog; message: string } | { ok: false; message: string }

export type RosterRefs = {
  published: readonly Assignment[]
  draft: readonly Assignment[] | null
}

export type RosterViewFilters = {
  brandId: string
  podId: string
  processId: string
  employeeId: string
}

export const EMPTY_ROSTER_FILTERS: RosterViewFilters = {
  brandId: 'all',
  podId: 'all',
  processId: 'all',
  employeeId: 'all',
}

export type EmployeeInput = {
  id?: string
  name: string
  role: string
  email: string
  brandId: string
  processId: string
  podId: string
  dedicated: boolean
  status: EmployeeStatus
  shiftPreference: ShiftCode
  skills: string[]
  hiredOn: string
  weeklyOff: number[]
  leaveDates: string[]
  compOffDates: string[]
  note?: string
  allocationIds: string[]
}

export type PodInput = {
  id?: string
  name: string
  lead: string
}

export type BrandInput = {
  id?: string
  name: string
  industry: string
  accountLead: string
  podId: string
  status: Brand['status']
}

export type ProcessInput = {
  id?: string
  brandId: string
  name: string
  code: ProcessCode
  channel: Channel
  shared: boolean
  requiredHeadcount: number
  saturdayHeadcount: number
  hours: string
  openDays: number[]
  closedOnHolidays: boolean
}

export function seedCatalog(): Catalog {
  return {
    dataVersion: CATALOG_DATA_VERSION,
    pods: pods.map(pod => ({ ...pod })),
    brands: brands.map(brand => ({ ...brand })),
    processes: processes.map(process => ({ ...process, openDays: [...process.openDays] })),
    employees: employees.map(employee => ({
      ...employee,
      skills: [...employee.skills],
      weeklyOff: [...employee.weeklyOff],
      leaveDates: [...employee.leaveDates],
      compOffDates: [...employee.compOffDates],
    })),
    allocations: processAllocations.map(item => ({ ...item })),
    holidays: [...publicHolidays],
  }
}

export function cloneCatalog(catalog: Catalog): Catalog {
  return {
    dataVersion: catalog.dataVersion,
    pods: catalog.pods.map(pod => ({ ...pod })),
    brands: catalog.brands.map(brand => ({ ...brand })),
    processes: catalog.processes.map(process => ({ ...process, openDays: [...process.openDays] })),
    employees: catalog.employees.map(employee => ({
      ...employee,
      skills: [...employee.skills],
      weeklyOff: [...employee.weeklyOff],
      leaveDates: [...employee.leaveDates],
      compOffDates: [...employee.compOffDates],
    })),
    allocations: catalog.allocations.map(item => ({ ...item })),
    holidays: [...catalog.holidays],
  }
}

/** Optional browser overlay used by unit tests. The running app loads the catalog from Supabase. */
export function loadCatalog(): Catalog {
  const stored = readStoredCatalog()
  if (stored) return stored
  const base = seedCatalog()
  const availability = loadAvailability(base.employees.map(employee => employee.id))
  const processSettings = loadProcessSettings(base.processes.map(process => process.id))
  return {
    ...base,
    employees: mergeAvailability(base.employees, availability),
    processes: mergeProcessSettings(base.processes, processSettings),
  }
}

export function saveCatalog(catalog: Catalog): void {
  const store = browserStorage()
  if (!store) return
  try {
    store.setItem(STORAGE_KEY, JSON.stringify({ ...catalog, dataVersion: CATALOG_DATA_VERSION }))
  } catch {
    // In-memory catalog still updates when storage is unavailable.
  }
}

export function acceptStoredCatalog(value: unknown): Catalog | null {
  if (!value || typeof value !== 'object') return null
  const record = value as Catalog
  const withHolidays = Array.isArray(record.holidays) ? record : { ...record, holidays: [...publicHolidays] }
  if (!isCatalog(withHolidays)) return null
  if (withHolidays.dataVersion !== CATALOG_DATA_VERSION) return null
  return cloneCatalog(withHolidays)
}

export function nextEmployeeId(employeeList: readonly Employee[]): string {
  let max = 1000
  for (const employee of employeeList) {
    const match = /^E-(\d+)$/.exec(employee.id)
    if (!match) continue
    max = Math.max(max, Number(match[1]))
  }
  return `E-${max + 1}`
}

export function uniqueId(name: string, used: Iterable<string>): string {
  const base = name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'item'
  const taken = new Set(used)
  if (!taken.has(base)) return base
  let n = 2
  while (taken.has(`${base}-${n}`)) n += 1
  return `${base}-${n}`
}

export function findCatalogEmployee(catalog: Catalog, id: string | null): Employee | undefined {
  if (!id) return undefined
  return catalog.employees.find(employee => employee.id === id)
}

export function findCatalogBrand(catalog: Catalog, id: string | null): Brand | undefined {
  if (!id) return undefined
  return catalog.brands.find(brand => brand.id === id)
}

export function findCatalogPod(catalog: Catalog, id: string | null): Pod | undefined {
  if (!id) return undefined
  return catalog.pods.find(pod => pod.id === id)
}

export function findCatalogProcess(catalog: Catalog, id: string | null): Process | undefined {
  if (!id) return undefined
  return catalog.processes.find(process => process.id === id)
}

export function catalogEmployeeName(catalog: Catalog, id: string | null): string {
  return findCatalogEmployee(catalog, id)?.name ?? 'Workforce'
}

export function catalogBrandName(catalog: Catalog, id: string | null): string {
  return findCatalogBrand(catalog, id)?.name ?? 'All brands'
}

export function isAllocatedToBrand(catalog: Catalog, employeeId: string, brandId: string): boolean {
  const ids = new Set(catalog.processes.filter(process => process.brandId === brandId).map(process => process.id))
  return catalog.allocations.some(item => item.employeeId === employeeId && ids.has(item.processId))
}

export function employeesOnProcess(catalog: Catalog, processId: string): Employee[] {
  const ids = new Set(catalog.allocations.filter(item => item.processId === processId).map(item => item.employeeId))
  return catalog.employees.filter(employee => ids.has(employee.id)).sort((a, b) => a.name.localeCompare(b.name))
}

export function allocatedProcesses(catalog: Catalog, employeeId: string): Process[] {
  return catalog.allocations.flatMap(item => {
    if (item.employeeId !== employeeId) return []
    const process = catalog.processes.find(entry => entry.id === item.processId)
    return process ? [process] : []
  })
}

/** Builds a save payload from the live catalog so ordinary edits keep every current process allocation. */
export function employeeInputFrom(
  catalog: Catalog,
  employee: Employee,
  overrides: Partial<EmployeeInput> = {},
): EmployeeInput {
  return {
    id: employee.id,
    name: employee.name,
    role: employee.role,
    email: employee.email,
    brandId: employee.brandId,
    processId: employee.processId,
    podId: employee.podId,
    dedicated: employee.dedicated,
    status: employee.status,
    shiftPreference: employee.shiftPreference,
    skills: [...employee.skills],
    hiredOn: employee.hiredOn,
    weeklyOff: [...employee.weeklyOff],
    leaveDates: [...employee.leaveDates],
    compOffDates: [...employee.compOffDates],
    note: employee.note,
    allocationIds: allocatedProcesses(catalog, employee.id).map(process => process.id),
    ...overrides,
  }
}

export function rosterViewKind(filters: RosterViewFilters): 'company' | 'pod' | 'brand' | 'process' | 'employee' | 'combined' {
  const active = [
    filters.brandId !== 'all',
    filters.podId !== 'all',
    filters.processId !== 'all',
    filters.employeeId !== 'all',
  ].filter(Boolean).length
  if (active === 0) return 'company'
  if (active > 1) return 'combined'
  if (filters.employeeId !== 'all') return 'employee'
  if (filters.processId !== 'all') return 'process'
  if (filters.brandId !== 'all') return 'brand'
  return 'pod'
}

export function rosterViewLabel(catalog: Catalog, filters: RosterViewFilters): string {
  const kind = rosterViewKind(filters)
  if (kind === 'company') return 'Company-wide schedule'
  if (kind === 'employee') {
    const name = findCatalogEmployee(catalog, filters.employeeId)?.name ?? filters.employeeId
    return `Individual employee schedule · ${name}`
  }
  if (kind === 'pod') return `Pod schedule · ${findCatalogPod(catalog, filters.podId)?.name ?? filters.podId}`
  if (kind === 'brand') return `Brand schedule · ${findCatalogBrand(catalog, filters.brandId)?.name ?? filters.brandId}`
  if (kind === 'process') {
    const process = findCatalogProcess(catalog, filters.processId)
    const brand = process ? findCatalogBrand(catalog, process.brandId)?.name ?? process.brandId : ''
    return `Process schedule · ${brand} ${process?.name ?? filters.processId}`.trim()
  }
  return 'Combined schedule'
}

export function filtersAreClear(filters: RosterViewFilters): boolean {
  return filters.brandId === 'all' && filters.podId === 'all' && filters.processId === 'all' && filters.employeeId === 'all'
}

export function filterRosterEmployees(catalog: Catalog, filters: RosterViewFilters): Employee[] {
  return catalog.employees.filter(employee => employeeMatchesFilters(catalog, employee, filters))
}

export function employeeMatchesFilters(catalog: Catalog, employee: Employee, filters: RosterViewFilters): boolean {
  if (filters.employeeId !== 'all' && employee.id !== filters.employeeId) return false
  if (filters.podId !== 'all' && employee.podId !== filters.podId) return false
  if (filters.brandId !== 'all' && !isAllocatedToBrand(catalog, employee.id, filters.brandId)) return false
  if (filters.processId !== 'all') {
    const allocated = catalog.allocations.some(item => item.employeeId === employee.id && item.processId === filters.processId)
    if (!allocated) return false
  }
  return true
}

export function upsertPod(catalog: Catalog, input: PodInput): CatalogResult {
  const name = requiredText(input.name, 'Pod name')
  if (!name.ok) return name
  const lead = requiredText(input.lead, 'Pod lead')
  if (!lead.ok) return lead
  const next = cloneCatalog(catalog)
  if (input.id) {
    const index = next.pods.findIndex(pod => pod.id === input.id)
    if (index < 0) return { ok: false, message: 'That pod is not in the directory.' }
    next.pods[index] = { id: input.id, name: name.value, lead: lead.value }
    return { ok: true, catalog: next, message: `Saved ${name.value}. Pod lead is ${lead.value}.` }
  }
  const id = uniqueId(name.value, next.pods.map(pod => pod.id))
  next.pods.push({ id, name: name.value, lead: lead.value })
  return { ok: true, catalog: next, message: `Added ${name.value}. Pod lead is ${lead.value}.` }
}

export function removePod(catalog: Catalog, podId: string): CatalogResult {
  const pod = catalog.pods.find(entry => entry.id === podId)
  if (!pod) return { ok: false, message: 'That pod is not in the directory.' }
  const brandCount = catalog.brands.filter(brand => brand.podId === podId).length
  const employeeCount = catalog.employees.filter(employee => employee.podId === podId).length
  if (brandCount > 0 || employeeCount > 0) {
    return {
      ok: false,
      message: `${pod.name} still has ${countLabel(brandCount, 'brand')} and ${countLabel(employeeCount, 'employee')}. Reassign those records first. Nothing was removed.`,
    }
  }
  const next = cloneCatalog(catalog)
  next.pods = next.pods.filter(entry => entry.id !== podId)
  return { ok: true, catalog: next, message: `Removed ${pod.name}.` }
}

export function upsertBrand(catalog: Catalog, input: BrandInput): CatalogResult {
  const name = requiredText(input.name, 'Brand name')
  if (!name.ok) return name
  const industry = requiredText(input.industry, 'Industry')
  if (!industry.ok) return industry
  const accountLead = requiredText(input.accountLead, 'Account lead')
  if (!accountLead.ok) return accountLead
  if (!catalog.pods.some(pod => pod.id === input.podId)) return { ok: false, message: 'Choose a pod for this brand.' }
  if (input.status !== 'active' && input.status !== 'paused') return { ok: false, message: 'Choose active or paused.' }
  const next = cloneCatalog(catalog)
  if (input.id) {
    const index = next.brands.findIndex(brand => brand.id === input.id)
    if (index < 0) return { ok: false, message: 'That brand is not in the directory.' }
    next.brands[index] = {
      id: input.id,
      name: name.value,
      industry: industry.value,
      accountLead: accountLead.value,
      podId: input.podId,
      status: input.status,
    }
    return { ok: true, catalog: next, message: `Saved ${name.value}.` }
  }
  const id = uniqueId(name.value, next.brands.map(brand => brand.id))
  next.brands.push({
    id,
    name: name.value,
    industry: industry.value,
    accountLead: accountLead.value,
    podId: input.podId,
    status: input.status,
  })
  return { ok: true, catalog: next, message: `Added ${name.value}.` }
}

export function removeBrand(catalog: Catalog, brandId: string): CatalogResult {
  const brand = catalog.brands.find(entry => entry.id === brandId)
  if (!brand) return { ok: false, message: 'That brand is not in the directory.' }
  const owned = catalog.processes.filter(process => process.brandId === brandId)
  if (owned.length > 0) {
    return {
      ok: false,
      message: `${brand.name} still has ${countLabel(owned.length, 'process', 'processes')}. Remove or move those processes first. Nothing was removed.`,
    }
  }
  const dedicated = catalog.employees.filter(employee => employee.dedicated && employee.brandId === brandId)
  if (dedicated.length > 0) {
    return {
      ok: false,
      message: `${brand.name} still has ${countLabel(dedicated.length, 'dedicated employee', 'dedicated employees')}. Reassign those people first. Nothing was removed.`,
    }
  }
  const next = cloneCatalog(catalog)
  next.brands = next.brands.filter(entry => entry.id !== brandId)
  return { ok: true, catalog: next, message: `Removed ${brand.name}.` }
}

export function upsertProcess(catalog: Catalog, input: ProcessInput): CatalogResult {
  const brand = catalog.brands.find(entry => entry.id === input.brandId)
  if (!brand) return { ok: false, message: 'Choose a brand for this process.' }
  const name = requiredText(input.name, 'Process name')
  if (!name.ok) return name
  if (!PROCESS_CODES.includes(input.code)) return { ok: false, message: 'Choose a process code.' }
  if (!CHANNELS.includes(input.channel)) return { ok: false, message: 'Choose a channel.' }
  if (typeof input.shared !== 'boolean') return { ok: false, message: 'Choose whether this process is shared.' }
  const calendar = validateProcessSettings({
    openDays: input.openDays,
    closedOnHolidays: input.closedOnHolidays,
    requiredHeadcount: input.requiredHeadcount,
    saturdayHeadcount: input.saturdayHeadcount,
    hours: input.hours,
  })
  if (!calendar.ok) return calendar
  const next = cloneCatalog(catalog)
  const record: Process = {
    id: input.id ?? uniqueId(`${brand.id}-${input.code}`, next.processes.map(process => process.id)),
    brandId: input.brandId,
    name: name.value,
    code: input.code,
    channel: input.channel,
    shared: input.shared,
    requiredHeadcount: calendar.value.requiredHeadcount,
    saturdayHeadcount: calendar.value.saturdayHeadcount,
    hours: calendar.value.hours,
    openDays: calendar.value.openDays,
    closedOnHolidays: calendar.value.closedOnHolidays,
  }
  if (input.id) {
    const index = next.processes.findIndex(process => process.id === input.id)
    if (index < 0) return { ok: false, message: 'That process is not in the directory.' }
    const previous = next.processes[index]!
    if (previous.brandId !== record.brandId) {
      return { ok: false, message: 'Move this process by removing it and adding it on the other brand. The brand was not changed.' }
    }
    if (previous.shared !== record.shared) {
      const allocated = next.allocations.filter(item => item.processId === record.id).length
      if (allocated > 0) {
        return {
          ok: false,
          message: `${brand.name} ${previous.name} still has ${countLabel(allocated, 'employee allocation', 'employee allocations')}. Reassign those people before changing shared status. Nothing was changed.`,
        }
      }
    }
    next.processes[index] = record
    return { ok: true, catalog: next, message: `Saved ${brand.name} ${record.name}.` }
  }
  next.processes.push(record)
  return { ok: true, catalog: next, message: `Added ${brand.name} ${record.name}.` }
}

export function removeProcess(catalog: Catalog, processId: string, refs: RosterRefs): CatalogResult {
  const process = catalog.processes.find(entry => entry.id === processId)
  if (!process) return { ok: false, message: 'That process is not in the directory.' }
  const brand = catalog.brands.find(entry => entry.id === process.brandId)
  const label = `${brand?.name ?? process.brandId} ${process.name}`
  const allocated = catalog.allocations.filter(item => item.processId === processId)
  if (allocated.length > 0) {
    return {
      ok: false,
      message: `${label} still has ${countLabel(allocated.length, 'employee allocation', 'employee allocations')}. Reassign those people first. Those allocations were not removed.`,
    }
  }
  const published = refs.published.filter(item => item.processId === processId)
  if (published.length > 0) {
    return {
      ok: false,
      message: `${label} still has ${countLabel(published.length, 'cell')} on the published roster. Those assignments were not removed.`,
    }
  }
  const draft = (refs.draft ?? []).filter(item => item.processId === processId)
  if (draft.length > 0) {
    return {
      ok: false,
      message: `${label} still has ${countLabel(draft.length, 'cell')} on the draft. Those assignments were not removed. Discard the draft or clear those cells first.`,
    }
  }
  const next = cloneCatalog(catalog)
  next.processes = next.processes.filter(entry => entry.id !== processId)
  return { ok: true, catalog: next, message: `Removed ${label}.` }
}

export function upsertEmployee(catalog: Catalog, input: EmployeeInput): CatalogResult {
  const parsed = parseEmployee(catalog, input)
  if (!parsed.ok) return parsed
  const next = cloneCatalog(catalog)
  const existing = input.id ? next.employees.findIndex(employee => employee.id === input.id) : -1
  if (input.id && existing < 0) return { ok: false, message: 'That employee is not in the directory.' }
  const adding = !input.id
  const id = input.id ?? nextEmployeeId(next.employees)
  const employee: Employee = { ...parsed.employee, id }
  const allocations = parsed.allocationIds.map(processId => ({ employeeId: id, processId }))
  if (adding) {
    next.employees.push(employee)
    next.allocations = [...next.allocations, ...allocations]
    return { ok: true, catalog: next, message: `Added ${employee.name}.` }
  }
  next.employees[existing] = employee
  next.allocations = [
    ...next.allocations.filter(item => item.employeeId !== id),
    ...allocations,
  ]
  return { ok: true, catalog: next, message: `Saved ${employee.name}.` }
}

export function removeEmployee(catalog: Catalog, employeeId: string, refs: RosterRefs): CatalogResult {
  const employee = catalog.employees.find(entry => entry.id === employeeId)
  if (!employee) return { ok: false, message: 'That employee is not in the directory.' }
  const published = refs.published.filter(item => item.employeeId === employeeId)
  if (published.length > 0) {
    return {
      ok: false,
      message: `${employee.name} still has ${countLabel(published.length, 'cell')} on the published roster. Those assignments were not removed.`,
    }
  }
  const draft = (refs.draft ?? []).filter(item => item.employeeId === employeeId)
  if (draft.length > 0) {
    return {
      ok: false,
      message: `${employee.name} still has ${countLabel(draft.length, 'cell')} on the draft. Those assignments were not removed. Discard the draft or clear those cells first.`,
    }
  }
  const allocationCount = catalog.allocations.filter(item => item.employeeId === employeeId).length
  const next = cloneCatalog(catalog)
  next.employees = next.employees.filter(entry => entry.id !== employeeId)
  next.allocations = next.allocations.filter(item => item.employeeId !== employeeId)
  return {
    ok: true,
    catalog: next,
    message: `Removed ${employee.name} and ${countLabel(allocationCount, 'process allocation', 'process allocations')}.`,
  }
}

function parseEmployee(
  catalog: Catalog,
  input: EmployeeInput,
): { ok: true; employee: Omit<Employee, 'id'>; allocationIds: string[] } | { ok: false; message: string } {
  const name = requiredText(input.name, 'Name')
  if (!name.ok) return name
  const role = requiredText(input.role, 'Role')
  if (!role.ok) return role
  const email = requiredEmail(input.email)
  if (!email.ok) return email
  if (!catalog.pods.some(pod => pod.id === input.podId)) return { ok: false, message: 'Choose a pod.' }
  if (!EMPLOYEE_STATUSES.includes(input.status)) return { ok: false, message: 'Choose a status.' }
  if (input.shiftPreference !== 'M' && input.shiftPreference !== 'A' && input.shiftPreference !== 'N') {
    return { ok: false, message: 'Choose Morning, Afternoon, or Night.' }
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.hiredOn.trim())) return { ok: false, message: 'Choose a hired-on date.' }
  const availability = validateAvailability({
    weeklyOff: input.weeklyOff,
    leaveDates: input.leaveDates,
    compOffDates: input.compOffDates,
  })
  if (!availability.ok) return availability
  const skills = input.skills.map(skill => skill.trim()).filter(skill => skill.length > 0)
  const note = input.note?.trim()

  if (input.dedicated) {
    const brand = catalog.brands.find(entry => entry.id === input.brandId)
    if (!brand) return { ok: false, message: 'Choose a brand for a dedicated employee.' }
    const process = catalog.processes.find(entry => entry.id === input.processId)
    if (!process) return { ok: false, message: 'Choose a home process.' }
    if (process.brandId !== brand.id) return { ok: false, message: 'The home process must belong to the selected brand.' }
    const allocationIds = uniqueIds([process.id, ...input.allocationIds])
    for (const processId of allocationIds) {
      const allocated = catalog.processes.find(entry => entry.id === processId)
      if (!allocated) return { ok: false, message: 'Choose only processes that exist.' }
      if (allocated.brandId !== brand.id) {
        return { ok: false, message: 'Dedicated employees can only be allocated to processes of their brand.' }
      }
    }
    return {
      ok: true,
      allocationIds,
      employee: {
        name: name.value,
        role: role.value,
        email: email.value,
        brandId: brand.id,
        processId: process.id,
        podId: input.podId,
        dedicated: true,
        status: input.status,
        shiftPreference: input.shiftPreference,
        skills,
        hiredOn: input.hiredOn.trim(),
        weeklyOff: availability.value.weeklyOff,
        leaveDates: availability.value.leaveDates,
        compOffDates: availability.value.compOffDates,
        ...(note ? { note } : {}),
      },
    }
  }

  const allocationIds = uniqueIds(input.allocationIds)
  if (allocationIds.length === 0) return { ok: false, message: 'Allocate a shared employee to at least one shared process.' }
  for (const processId of allocationIds) {
    const process = catalog.processes.find(entry => entry.id === processId)
    if (!process) return { ok: false, message: 'Choose only processes that exist.' }
    if (!process.shared) return { ok: false, message: `${process.name} is not a shared process. Shared staff can only cover shared processes.` }
  }
  return {
    ok: true,
    allocationIds,
    employee: {
      name: name.value,
      role: role.value,
      email: email.value,
      brandId: '',
      processId: allocationIds[0] ?? '',
      podId: input.podId,
      dedicated: false,
      status: input.status,
      shiftPreference: input.shiftPreference,
      skills,
      hiredOn: input.hiredOn.trim(),
      weeklyOff: availability.value.weeklyOff,
      leaveDates: availability.value.leaveDates,
      compOffDates: availability.value.compOffDates,
      ...(note ? { note } : {}),
    },
  }
}

function readStoredCatalog(): Catalog | null {
  const store = browserStorage()
  if (!store) return null
  try {
    const raw = store.getItem(STORAGE_KEY)
    if (!raw) return null
    return acceptStoredCatalog(JSON.parse(raw))
  } catch {
    return null
  }
}

function isCatalog(value: unknown): value is Catalog {
  if (!value || typeof value !== 'object') return false
  const record = value as Catalog
  return typeof record.dataVersion === 'number'
    && Array.isArray(record.pods)
    && Array.isArray(record.brands)
    && Array.isArray(record.processes)
    && Array.isArray(record.employees)
    && Array.isArray(record.allocations)
    && Array.isArray(record.holidays)
    && record.holidays.every(item => typeof item === 'string')
    && record.pods.every(isPod)
    && record.brands.every(isBrand)
    && record.processes.every(isProcess)
    && record.employees.every(isEmployee)
    && record.allocations.every(isAllocation)
}

function isPod(value: unknown): value is Pod {
  if (!value || typeof value !== 'object') return false
  const pod = value as Pod
  return typeof pod.id === 'string' && typeof pod.name === 'string' && typeof pod.lead === 'string'
}

function isBrand(value: unknown): value is Brand {
  if (!value || typeof value !== 'object') return false
  const brand = value as Brand
  return typeof brand.id === 'string'
    && typeof brand.name === 'string'
    && typeof brand.industry === 'string'
    && typeof brand.accountLead === 'string'
    && typeof brand.podId === 'string'
    && (brand.status === 'active' || brand.status === 'paused')
}

function isProcess(value: unknown): value is Process {
  if (!value || typeof value !== 'object') return false
  const process = value as Process
  return typeof process.id === 'string'
    && typeof process.brandId === 'string'
    && typeof process.name === 'string'
    && PROCESS_CODES.includes(process.code)
    && CHANNELS.includes(process.channel)
    && typeof process.shared === 'boolean'
    && typeof process.requiredHeadcount === 'number'
    && typeof process.saturdayHeadcount === 'number'
    && typeof process.hours === 'string'
    && Array.isArray(process.openDays)
    && typeof process.closedOnHolidays === 'boolean'
}

function isEmployee(value: unknown): value is Employee {
  if (!value || typeof value !== 'object') return false
  const employee = value as Employee
  return typeof employee.id === 'string'
    && typeof employee.name === 'string'
    && typeof employee.role === 'string'
    && typeof employee.email === 'string'
    && typeof employee.brandId === 'string'
    && typeof employee.processId === 'string'
    && typeof employee.podId === 'string'
    && typeof employee.dedicated === 'boolean'
    && EMPLOYEE_STATUSES.includes(employee.status)
    && typeof employee.shiftPreference === 'string'
    && Array.isArray(employee.skills)
    && typeof employee.hiredOn === 'string'
    && Array.isArray(employee.weeklyOff)
    && Array.isArray(employee.leaveDates)
    && Array.isArray(employee.compOffDates)
}

function isAllocation(value: unknown): value is ProcessAllocation {
  if (!value || typeof value !== 'object') return false
  const item = value as ProcessAllocation
  return typeof item.employeeId === 'string' && typeof item.processId === 'string'
}

function requiredText(value: string, label: string): { ok: true; value: string } | { ok: false; message: string } {
  const trimmed = value.trim()
  if (!trimmed) return { ok: false, message: `${label} is required.` }
  return { ok: true, value: trimmed }
}

function requiredEmail(value: string): { ok: true; value: string } | { ok: false; message: string } {
  const trimmed = value.trim()
  if (!trimmed) return { ok: false, message: 'Email is required.' }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) return { ok: false, message: 'Enter a valid email address.' }
  return { ok: true, value: trimmed }
}

function uniqueIds(ids: readonly string[]): string[] {
  return [...new Set(ids.map(id => id.trim()).filter(id => id.length > 0))]
}

function countLabel(count: number, singular: string, plural = `${singular}s`): string {
  return count === 1 ? `1 ${singular}` : `${count} ${plural}`
}

function browserStorage(): Storage | null {
  try {
    if (typeof localStorage === 'undefined') return null
    return localStorage
  } catch {
    return null
  }
}
