export type PageId =
  | 'dashboard'
  | 'roster'
  | 'employees'
  | 'brands'
  | 'conflicts'
  | 'settings'

export type ShiftCode = 'M' | 'A' | 'N' | 'O' | 'L'

export type ProcessCode = 'CS' | 'ACC' | 'NDR' | 'Retention' | 'Operations'

export type AssignmentKind =
  | 'shift'
  | 'leave'
  | 'comp-off'
  | 'weekly-off'
  | 'holiday'
  | 'unavailable'
  | 'open'

export type Channel = 'Voice' | 'Chat' | 'Email' | 'Back office'

export type EmployeeStatus = 'active' | 'on-leave' | 'training'

export type Severity = 'high' | 'medium' | 'low'

export type ConflictStatus = 'open' | 'acknowledged' | 'resolved'

export type Pod = {
  id: string
  name: string
  /** Display name of the person who leads this pod. */
  lead: string
}

export type Brand = {
  id: string
  name: string
  industry: string
  accountLead: string
  podId: string
  status: 'active' | 'paused'
}

export type Process = {
  id: string
  brandId: string
  name: string
  code: ProcessCode
  channel: Channel
  shared: boolean
  requiredHeadcount: number
  saturdayHeadcount: number
  hours: string
  /** 0 Sunday through 6 Saturday. */
  openDays: number[]
  closedOnHolidays: boolean
}

export type ProcessAllocation = {
  employeeId: string
  processId: string
}

export type Employee = {
  id: string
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
  /** Weekdays the employee must not be scheduled. 0 Sunday through 6 Saturday. */
  weeklyOff: number[]
  leaveDates: string[]
  compOffDates: string[]
  note?: string
}

export type Assignment = {
  employeeId: string
  date: string
  shift: ShiftCode
  brandId: string | null
  processId: string | null
  kind: AssignmentKind
}

export type Conflict = {
  id: string
  type: string
  severity: Severity
  status: ConflictStatus
  employeeId: string | null
  brandId: string | null
  date: string
  summary: string
  detail: string
}

export type ShiftWindow = {
  label: string
  start: string
  end: string
}

export type Settings = {
  organisation: string
  site: string
  timezone: string
  shifts: {
    M: ShiftWindow
    A: ShiftWindow
    N: ShiftWindow
  }
  minRestHours: number
  maxConsecutiveDays: number
  notifyConflicts: boolean
  notifyCoverage: boolean
}

/** Rules captured when a roster is generated. Later setting edits do not change a published roster. */
export type PublishedRules = {
  minRestHours: number
  maxConsecutiveDays: number
  shifts: Settings['shifts']
}
