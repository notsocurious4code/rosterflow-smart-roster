import { addMonths, format } from 'date-fns'
import { createScheduleInput } from '../data/mock.ts'
import { generateRoster } from '../engine/schedule.ts'
import type { Assignment, PublishedRules, Settings } from '../types.ts'
import type { Catalog } from './catalog.ts'
import { ROSTER_DATA_VERSION } from './storage.ts'
import type { StoredRoster } from './storage.ts'

export function publishedRules(settings: Settings): PublishedRules {
  return {
    minRestHours: settings.minRestHours,
    maxConsecutiveDays: settings.maxConsecutiveDays,
    shifts: settings.shifts,
  }
}

export function scheduleInputFrom(
  month: Date,
  rules: PublishedRules,
  prior: Assignment[] | undefined,
  catalog: Catalog,
  extra: { employeeId: string; dates: string[] }[] = [],
) {
  return {
    ...createScheduleInput(
      month,
      { minRestHours: rules.minRestHours, maxConsecutiveDays: rules.maxConsecutiveDays },
      extra,
      catalog.employees,
      catalog.processes,
      catalog.allocations,
      catalog.brands,
      catalog.holidays,
    ),
    shifts: rules.shifts,
    ...(prior && prior.length > 0 ? { priorAssignments: prior } : {}),
  }
}

export function generatedRoster(month: Date, settings: Settings, catalog: Catalog, prior: Assignment[] = []): StoredRoster {
  const rules = publishedRules(settings)
  const result = generateRoster(scheduleInputFrom(month, rules, prior, catalog))
  return {
    month: format(month, 'yyyy-MM'),
    dataVersion: ROSTER_DATA_VERSION,
    generated: true,
    unavailableApplied: false,
    rules,
    assignments: result.assignments,
    conflicts: result.conflicts,
    ...(prior.length > 0 ? { priorAssignments: prior } : {}),
  }
}

export function priorFor(month: Date, roster: StoredRoster): Assignment[] {
  const target = format(month, 'yyyy-MM')
  const previous = format(addMonths(month, -1), 'yyyy-MM')
  if (roster.month === previous) return roster.assignments
  if (roster.month === target) return roster.priorAssignments ?? []
  return []
}
