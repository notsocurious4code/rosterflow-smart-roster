import {
  Building,
  CalendarDays,
  LayoutDashboard,
  Settings,
  TriangleExclamationPoint,
  Users,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import type { PageId } from '../types.ts'

export const NAV_ITEMS: { id: PageId; label: string; icon: LucideIcon }[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'roster', label: 'Monthly Roster', icon: CalendarDays },
  { id: 'employees', label: 'Employees', icon: Users },
  { id: 'brands', label: 'Brands & Processes', icon: Building },
  { id: 'conflicts', label: 'Conflicts', icon: TriangleExclamationPoint },
  { id: 'settings', label: 'Settings', icon: Settings },
]

export const PAGE_META: Record<PageId, { title: string; description: string }> = {
  dashboard: {
    title: 'Dashboard',
    description: 'Staffing, coverage, and conflicts for the published roster.',
  },
  roster: {
    title: 'Monthly Roster',
    description: 'Generate a month from allocations, weekly offs, leave, comp-offs, and each process calendar.',
  },
  employees: {
    title: 'Employees',
    description: 'Agents and processors, their allocation, availability, and the published month.',
  },
  brands: {
    title: 'Brands & Processes',
    description: 'Pods, pod leads, client accounts, processes, and the seats RosterFlow has to fill each operating day.',
  },
  conflicts: {
    title: 'Conflicts',
    description: 'Coverage gaps on the published roster, with the rule that left each seat empty.',
  },
  settings: {
    title: 'Settings',
    description: 'Workspace profile, shift windows, and the rules referenced across RosterFlow.',
  },
}
