import type { ScheduleInput } from '../engine/schedule.ts'
import type {
  Brand,
  Employee,
  EmployeeStatus,
  Pod,
  Process,
  ProcessAllocation,
  ProcessCode,
  Settings,
  ShiftCode,
} from '../types.ts'

export const pods: Pod[] = [
  { id: 'aster', name: 'Pod Aster', lead: 'Rebecca Stone' },
  { id: 'banyan', name: 'Pod Banyan', lead: 'Fatima Rahman' },
  { id: 'cedar', name: 'Pod Cedar', lead: 'Helen Zhou' },
  { id: 'delta', name: 'Pod Delta', lead: 'Anita Desai' },
  { id: 'ember', name: 'Pod Ember', lead: 'Meera Shah' },
]

export const brands: Brand[] = [
  { id: 'northline', name: 'Northline Insurance', industry: 'Insurance', accountLead: 'Rebecca Stone', podId: 'aster', status: 'active' },
  { id: 'harbor', name: 'Harbor & Co', industry: 'Retail', accountLead: 'Daniel Cho', podId: 'aster', status: 'active' },
  { id: 'lumen', name: 'Lumen Health', industry: 'Healthcare', accountLead: 'Fatima Rahman', podId: 'banyan', status: 'active' },
  { id: 'vivid', name: 'Vivid Telecom', industry: 'Telecom', accountLead: 'Chris Lang', podId: 'banyan', status: 'active' },
  { id: 'atlas', name: 'Atlas Logistics', industry: 'Logistics', accountLead: 'Helen Zhou', podId: 'cedar', status: 'active' },
  { id: 'pinnacle', name: 'Pinnacle Bank', industry: 'Banking', accountLead: 'Martin Blake', podId: 'cedar', status: 'active' },
  { id: 'kepler', name: 'Kepler Travel', industry: 'Travel', accountLead: 'Anita Desai', podId: 'delta', status: 'active' },
  { id: 'sable', name: 'Sable Energy', industry: 'Energy', accountLead: 'Victor Alam', podId: 'delta', status: 'active' },
  { id: 'brightline', name: 'Brightline Retail', industry: 'Retail', accountLead: 'Meera Shah', podId: 'ember', status: 'active' },
  { id: 'meridian', name: 'Meridian Health', industry: 'Healthcare', accountLead: 'Paul Iyer', podId: 'ember', status: 'active' },
]

const WEEKDAYS = [1, 2, 3, 4, 5]
const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6]

function processRow(id: string, brandId: string, code: ProcessCode, shared = false): Process {
  const channel = code === 'CS' || code === 'Retention' ? 'Voice' : code === 'ACC' ? 'Email' : 'Back office'
  return {
    id,
    brandId,
    name: code,
    code,
    channel,
    shared,
    requiredHeadcount: 1,
    saturdayHeadcount: 0,
    hours: '09:00–18:00',
    openDays: WEEKDAYS,
    closedOnHolidays: true,
  }
}

const SATURDAY = [6]

export const processes: Process[] = [
  {
    ...processRow('northline-cs', 'northline', 'CS'),
    openDays: [1, 2, 3, 4],
  },
  {
    id: 'northline-ndr',
    brandId: 'northline',
    name: 'NDR',
    code: 'NDR',
    channel: 'Back office',
    shared: false,
    requiredHeadcount: 1,
    saturdayHeadcount: 1,
    hours: '09:00–18:00',
    openDays: SATURDAY,
    closedOnHolidays: true,
  },
  processRow('harbor-cs', 'harbor', 'CS'),
  processRow('lumen-acc', 'lumen', 'ACC'),
  processRow('vivid-acc', 'vivid', 'ACC'),
  processRow('atlas-ndr', 'atlas', 'NDR'),
  processRow('pinnacle-ndr', 'pinnacle', 'NDR'),
  processRow('kepler-ret', 'kepler', 'Retention'),
  processRow('sable-ret', 'sable', 'Retention'),
  processRow('brightline-cs', 'brightline', 'CS'),
  processRow('meridian-ret', 'meridian', 'Retention'),
  {
    ...processRow('meridian-ops', 'meridian', 'Operations', true),
    requiredHeadcount: 2,
  },
  {
    id: 'brightline-always',
    brandId: 'brightline',
    name: 'Always-on',
    code: 'Operations',
    channel: 'Back office',
    shared: true,
    requiredHeadcount: 2,
    saturdayHeadcount: 2,
    hours: '09:00–18:00',
    openDays: ALL_DAYS,
    closedOnHolidays: true,
  },
]

type Seed = {
  id: string
  name: string
  role: string
  brandId: string
  processId: string
  podId: string
  dedicated: boolean
  status?: EmployeeStatus
  shift: ShiftCode
  skills: string[]
  hiredOn: string
  weeklyOff?: number[]
  leaveDates?: string[]
  compOffDates?: string[]
  note?: string
}

const dedicatedSeeds: Seed[] = [
  { id: 'E-1001', name: 'Maya Chen', role: 'Senior Agent', brandId: 'northline', processId: 'northline-cs', podId: 'aster', dedicated: true, shift: 'M', skills: ['CS', 'Escalations', 'NDR'], hiredOn: '2022-04-11', leaveDates: ['2026-12-08', '2026-12-09', '2026-12-10'], note: 'Covers Northline CS Monday–Thursday and NDR Saturdays. Friday is closed so Saturday NDR stays inside the five-day consecutive cap. Approved leave 8–10 December 2026.' },
  { id: 'E-1002', name: 'Luis Ortega', role: 'Agent', brandId: 'harbor', processId: 'harbor-cs', podId: 'aster', dedicated: true, shift: 'A', skills: ['CS', 'Orders'], hiredOn: '2024-01-15', compOffDates: ['2026-12-16'], note: 'Comp-off on 16 December 2026.' },
  { id: 'E-1003', name: 'Priya Nair', role: 'Agent', brandId: 'lumen', processId: 'lumen-acc', podId: 'banyan', dedicated: true, shift: 'M', skills: ['ACC', 'Reconciliations'], hiredOn: '2023-08-01' },
  { id: 'E-1004', name: 'Owen Blake', role: 'Agent', brandId: 'vivid', processId: 'vivid-acc', podId: 'banyan', dedicated: true, shift: 'A', skills: ['ACC', 'Billing'], hiredOn: '2024-06-03' },
  { id: 'E-1005', name: 'Hannah Ivers', role: 'Agent', brandId: 'atlas', processId: 'atlas-ndr', podId: 'cedar', dedicated: true, shift: 'M', skills: ['NDR', 'Tracking'], hiredOn: '2025-02-17' },
  { id: 'E-1006', name: 'Samuel Adeyemi', role: 'Agent', brandId: 'pinnacle', processId: 'pinnacle-ndr', podId: 'cedar', dedicated: true, shift: 'A', skills: ['NDR', 'Disputes'], hiredOn: '2023-11-20' },
  { id: 'E-1007', name: 'Elena Vasquez', role: 'Senior Agent', brandId: 'kepler', processId: 'kepler-ret', podId: 'delta', dedicated: true, shift: 'M', skills: ['Retention', 'Spanish'], hiredOn: '2021-09-06' },
  { id: 'E-1008', name: 'Jordan Hale', role: 'Agent', brandId: 'sable', processId: 'sable-ret', podId: 'delta', dedicated: true, shift: 'M', skills: ['Retention', 'Saves'], hiredOn: '2024-03-12', note: 'Sole dedicated cover for Sable Retention.' },
  { id: 'E-1009', name: 'Chloe Martin', role: 'Agent', brandId: 'brightline', processId: 'brightline-cs', podId: 'ember', dedicated: true, shift: 'M', skills: ['CS', 'Refunds'], hiredOn: '2025-07-21' },
  { id: 'E-1010', name: 'Noah Kim', role: 'Agent', brandId: 'brightline', processId: 'brightline-cs', podId: 'ember', dedicated: true, shift: 'A', skills: ['CS', 'Chat', 'Operations'], hiredOn: '2022-12-05', weeklyOff: [0, 3], note: 'Allocated to Brightline CS and Always-on. Weekly off on Wednesday and Sunday. One working shift per day.' },
  { id: 'E-1011', name: 'Amira Hassan', role: 'Agent', brandId: 'meridian', processId: 'meridian-ret', podId: 'ember', dedicated: true, shift: 'M', skills: ['Retention', 'Arabic'], hiredOn: '2023-05-29' },
  { id: 'E-1012', name: 'Theo Wright', role: 'Processor', brandId: 'meridian', processId: 'meridian-ret', podId: 'ember', dedicated: true, status: 'on-leave', shift: 'M', skills: ['Retention', 'HIPAA'], hiredOn: '2024-10-14', note: 'Parental leave through December 2026.' },
  { id: 'E-1013', name: 'Sofia Rossi', role: 'Agent', brandId: 'meridian', processId: 'meridian-ret', podId: 'ember', dedicated: true, shift: 'A', skills: ['Retention', 'Saves', 'Operations'], hiredOn: '2025-01-08', note: 'Allocated to Meridian Retention and Operations. One working shift per day.' },
]

const sharedNames = [
  'Ben Carter',
  'Grace Okonkwo',
  'Leo Park',
  'Nina Petrov',
  'Caleb Brooks',
  'Aisha Rahman',
  'Diego Morales',
  'Freya Nielsen',
  'Hiro Tanaka',
  'Isla Fraser',
  'Jamal Wright',
  'Keiko Sato',
  'Lena Berg',
  'Mateo Silva',
  'Nora Quinn',
  'Omar Farouk',
  'Ruth Adler',
]

const sharedShifts: ShiftCode[] = ['M', 'A', 'N']
const podIds = pods.map(pod => pod.id)

/** Shared staff ids E-1015–E-1021. Sunday Always-on cover is Grace and Leo (Saturday weekly off). */
export const ALWAYS_ON_ONLY_IDS = ['E-1015', 'E-1016', 'E-1017', 'E-1018', 'E-1019', 'E-1020', 'E-1021'] as const
/** Shared staff ids E-1014 and E-1022–E-1027. Ben Carter is training and is not schedulable. */
export const OPS_ONLY_IDS = ['E-1014', 'E-1022', 'E-1023', 'E-1024', 'E-1025', 'E-1026', 'E-1027'] as const
export const SHARED_OVERLAP_IDS = ['E-1028', 'E-1029', 'E-1030'] as const

function sharedHomeProcess(id: string): string {
  if ((OPS_ONLY_IDS as readonly string[]).includes(id)) return 'meridian-ops'
  return 'brightline-always'
}

const sharedSeeds: Seed[] = sharedNames.map((name, index) => {
  const id = `E-${1014 + index}`
  return {
    id,
    name,
    role: index === 0 ? 'Trainee' : 'Agent',
    brandId: '',
    processId: sharedHomeProcess(id),
    podId: podIds[index % podIds.length] ?? 'aster',
    dedicated: false,
    status: index === 0 ? 'training' : 'active',
    shift: sharedShifts[index % sharedShifts.length] ?? 'M',
    skills: ['Operations'],
    hiredOn: `202${3 + (index % 3)}-0${(index % 8) + 1}-15`,
    ...(index === 0 ? { note: 'Floor certification in progress. Not available to schedule.' } : {}),
    ...(index === 1 || index === 2
      ? { weeklyOff: [6], note: 'Saturday weekly off, so the always-on desk still has Sunday cover.' }
      : {}),
  }
})

function toEmployee(seed: Seed): Employee {
  const slug = seed.name.toLowerCase().replace(/[^a-z]+/g, '.')
  return {
    id: seed.id,
    name: seed.name,
    role: seed.role,
    email: `${slug}@datastraw.example`,
    brandId: seed.brandId,
    processId: seed.processId,
    podId: seed.podId,
    dedicated: seed.dedicated,
    status: seed.status ?? 'active',
    shiftPreference: seed.shift,
    skills: seed.skills,
    hiredOn: seed.hiredOn,
    weeklyOff: seed.weeklyOff ?? [0],
    leaveDates: seed.leaveDates ?? [],
    compOffDates: seed.compOffDates ?? [],
    ...(seed.note ? { note: seed.note } : {}),
  }
}

export const employees: Employee[] = [...dedicatedSeeds, ...sharedSeeds].map(toEmployee)

const dedicatedExtraProcesses: Record<string, readonly string[]> = {
  'E-1001': ['northline-ndr'],
  'E-1010': ['brightline-always'],
  'E-1013': ['meridian-ops'],
}

export const processAllocations: ProcessAllocation[] = employees.flatMap(employee => {
  const home = { employeeId: employee.id, processId: employee.processId }
  if (employee.dedicated) {
    return [home, ...(dedicatedExtraProcesses[employee.id] ?? []).map(processId => ({ employeeId: employee.id, processId }))]
  }
  if ((ALWAYS_ON_ONLY_IDS as readonly string[]).includes(employee.id)) {
    return [{ employeeId: employee.id, processId: 'brightline-always' }]
  }
  if ((OPS_ONLY_IDS as readonly string[]).includes(employee.id)) {
    return [{ employeeId: employee.id, processId: 'meridian-ops' }]
  }
  return [
    { employeeId: employee.id, processId: 'meridian-ops' },
    { employeeId: employee.id, processId: 'brightline-always' },
  ]
})

/** Christmas Day. Every process calendar, including the always-on desk, is closed. */
export const publicHolidays = ['2026-12-25']

/** Sole Sable Retention cover. Applied after a roster has been generated. */
export const unavailabilityScenario = {
  employeeId: 'E-1008',
  name: 'Jordan Hale',
  dates: ['2026-12-15', '2026-12-16', '2026-12-17'],
}

export const defaultSettings: Settings = {
  organisation: 'DataStraw Operations',
  site: 'Bengaluru',
  timezone: 'Asia/Kolkata',
  shifts: {
    M: { label: 'Morning', start: '08:00', end: '16:00' },
    A: { label: 'Afternoon', start: '13:00', end: '21:00' },
    N: { label: 'Night', start: '22:00', end: '07:00' },
  },
  minRestHours: 11,
  maxConsecutiveDays: 5,
  notifyConflicts: true,
  notifyCoverage: true,
}

export function createScheduleInput(
  month: Date,
  rules: { minRestHours: number; maxConsecutiveDays: number },
  extraUnavailability: { employeeId: string; dates: string[] }[] = [],
  rosterEmployees: readonly Employee[] = employees,
  rosterProcesses: readonly Process[] = processes,
  rosterAllocations: readonly ProcessAllocation[] = processAllocations,
  rosterBrands: readonly Brand[] = brands,
  rosterHolidays: readonly string[] = publicHolidays,
): ScheduleInput {
  const extra = new Map(extraUnavailability.map(item => [item.employeeId, item.dates]))
  return {
    month,
    holidays: [...rosterHolidays],
    minRestHours: rules.minRestHours,
    maxConsecutiveDays: rules.maxConsecutiveDays,
    demands: rosterProcesses.map(process => ({
      id: process.id,
      brandId: process.brandId,
      brandName: rosterBrands.find(brand => brand.id === process.brandId)?.name ?? process.brandId,
      code: process.code,
      shared: process.shared,
      requiredHeadcount: process.requiredHeadcount,
      saturdayHeadcount: process.saturdayHeadcount,
      openDays: process.openDays,
      closedOnHolidays: process.closedOnHolidays,
    })),
    employees: rosterEmployees.map(employee => ({
      id: employee.id,
      name: employee.name,
      shift: employee.shiftPreference === 'O' || employee.shiftPreference === 'L' ? 'M' : employee.shiftPreference,
      status: employee.status,
      weeklyOff: employee.weeklyOff,
      leaveDates: employee.leaveDates,
      compOffDates: employee.compOffDates,
      unavailableDates: extra.get(employee.id) ?? [],
      allocationIds: rosterAllocations.filter(item => item.employeeId === employee.id).map(item => item.processId),
    })),
  }
}

function allocatedProcessIds(employeeId: string): string[] {
  return processAllocations.filter(item => item.employeeId === employeeId).map(item => item.processId)
}

function validateFixtures(): void {
  if (employees.length < 30) throw new Error('Expected at least 30 employees')
  if (pods.length < 5) throw new Error('Expected at least 5 pods')
  if (pods.some(pod => !pod.lead.trim())) throw new Error('Every pod needs a lead')
  if (brands.length < 10) throw new Error('Expected at least 10 brands')
  if (processes.length !== 13) throw new Error('Expected 13 processes')
  const codes = new Set(processes.map(process => process.code))
  for (const code of ['CS', 'ACC', 'NDR', 'Retention', 'Operations'] as const) {
    if (!codes.has(code)) throw new Error(`Missing process ${code}`)
  }
  if (!processes.some(process => process.shared)) throw new Error('Expected a shared process')

  const single = brands.filter(brand => employees.filter(employee => employee.dedicated && employee.brandId === brand.id).length === 1)
  if (single.length / brands.length !== 0.8) throw new Error('Expected exactly 80% of brands to have one dedicated employee')
  for (const brand of brands) {
    const count = employees.filter(employee => employee.dedicated && employee.brandId === brand.id).length
    if (count === 1) {
      const owned = processes.filter(process => process.brandId === brand.id && !process.shared)
      const person = employees.find(employee => employee.dedicated && employee.brandId === brand.id)
      if (!person) throw new Error(`Missing dedicated employee for ${brand.name}`)
      const allocated = new Set(allocatedProcessIds(person.id))
      for (const process of owned) {
        if (!allocated.has(process.id)) throw new Error(`${person.name} must cover ${brand.name} ${process.name}`)
      }
      continue
    }
    if (count < 2 || count > 3) throw new Error(`${brand.name} has ${count} dedicated employees`)
  }

  const alwaysOn = processes.find(process => process.id === 'brightline-always')
  const meridianOps = processes.find(process => process.id === 'meridian-ops')
  if (!alwaysOn || alwaysOn.requiredHeadcount !== 2 || alwaysOn.saturdayHeadcount !== 2) {
    throw new Error('Always-on weekday and Saturday headcount must be 2')
  }
  if (!meridianOps || meridianOps.requiredHeadcount !== 2) throw new Error('Meridian Operations weekday headcount must be 2')
  const brightlineCs = processes.find(process => process.id === 'brightline-cs')
  if (!brightlineCs || brightlineCs.requiredHeadcount !== 1) throw new Error('Brightline CS weekday headcount must be 1')

  if (allocatedProcessIds('E-1001').sort().join() !== 'northline-cs,northline-ndr') {
    throw new Error('Maya Chen must cover Northline CS and NDR')
  }
  if (allocatedProcessIds('E-1010').sort().join() !== 'brightline-always,brightline-cs') {
    throw new Error('Noah Kim must cover Brightline CS and Always-on')
  }
  if (allocatedProcessIds('E-1013').sort().join() !== 'meridian-ops,meridian-ret') {
    throw new Error('Sofia Rossi must cover Meridian Retention and Operations')
  }

  const alwaysAllocated = processAllocations.filter(item => item.processId === 'brightline-always').length
  const opsAllocated = processAllocations.filter(item => item.processId === 'meridian-ops').length
  if (alwaysAllocated !== 11) throw new Error(`Always-on must have 11 allocations, found ${alwaysAllocated}`)
  if (opsAllocated !== 11) throw new Error(`Meridian Operations must have 11 allocations, found ${opsAllocated}`)

  for (const employee of employees) {
    if (!pods.some(pod => pod.id === employee.podId)) throw new Error(`Unknown pod for ${employee.id}`)
    const allocations = processAllocations.filter(item => item.employeeId === employee.id)
    if (allocations.length === 0) throw new Error(`No process allocation for ${employee.id}`)
    if (employee.dedicated) {
      if (!brands.some(brand => brand.id === employee.brandId)) throw new Error(`Unknown brand for ${employee.id}`)
      if (!allocations.some(item => item.processId === employee.processId)) {
        throw new Error(`Dedicated employee ${employee.id} must keep their home process`)
      }
      for (const item of allocations) {
        const process = processes.find(entry => entry.id === item.processId)
        if (!process || process.brandId !== employee.brandId) {
          throw new Error(`Dedicated employee ${employee.id} is allocated off-brand`)
        }
      }
    } else if (!allocations.every(item => processes.find(process => process.id === item.processId)?.shared)) {
      throw new Error(`Shared employee ${employee.id} is allocated outside the shared process`)
    }
  }

  const shared = employees.filter(employee => !employee.dedicated)
  if (shared.length !== 17) throw new Error('Expected 17 shared employees')
  for (const id of ALWAYS_ON_ONLY_IDS) {
    const ids = allocatedProcessIds(id)
    if (ids.length !== 1 || ids[0] !== 'brightline-always') throw new Error(`${id} should be Always-on only`)
  }
  for (const id of OPS_ONLY_IDS) {
    const ids = allocatedProcessIds(id)
    if (ids.length !== 1 || ids[0] !== 'meridian-ops') throw new Error(`${id} should be Operations only`)
  }
  for (const id of SHARED_OVERLAP_IDS) {
    const ids = allocatedProcessIds(id).sort()
    if (ids.join() !== 'brightline-always,meridian-ops') throw new Error(`${id} should overlap Always-on and Operations`)
  }
}

validateFixtures()

export function findEmployee(id: string | null): Employee | undefined {
  if (!id) return undefined
  return employees.find(employee => employee.id === id)
}

export function findBrand(id: string | null): Brand | undefined {
  if (!id) return undefined
  return brands.find(brand => brand.id === id)
}

export function findPod(id: string | null): Pod | undefined {
  if (!id) return undefined
  return pods.find(pod => pod.id === id)
}

export function findProcess(id: string): Process | undefined {
  return processes.find(entry => entry.id === id)
}

export function isOnBrand(employeeId: string, brandId: string): boolean {
  const ids = new Set(processes.filter(process => process.brandId === brandId).map(process => process.id))
  return processAllocations.some(item => item.employeeId === employeeId && ids.has(item.processId))
}

export function employeesOnProcess(processId: string): Employee[] {
  const ids = new Set(processAllocations.filter(item => item.processId === processId).map(item => item.employeeId))
  return employees.filter(employee => ids.has(employee.id)).sort((a, b) => a.name.localeCompare(b.name))
}

export function employeeName(id: string | null): string {
  return findEmployee(id)?.name ?? 'Workforce'
}

export function brandName(id: string | null): string {
  return findBrand(id)?.name ?? 'All brands'
}
