import { addDays, eachDayOfInterval, format } from 'date-fns'
import { Building, CalendarCheck, TriangleExclamationPoint, Users, UserCheck } from 'lucide-react'
import { Button } from '../components/Button.tsx'
import { Badge } from '../components/Badge.tsx'
import { Card } from '../components/Card.tsx'
import { HowToUse } from '../components/HowToUse.tsx'
import { PageHeader } from '../components/PageHeader.tsx'
import { StatCard } from '../components/StatCard.tsx'
import { APP_TODAY_KEY, formatLongDate } from '../lib/dates.ts'
import { PAGE_META } from '../lib/navigation.ts'
import { coverageBarClass, getBrandCoverage, getDailyCoverage, getDashboardSummary } from '../lib/metrics.ts'
import { shiftHours, shiftLabel } from '../lib/shifts.ts'
import type { Assignment, Brand, Conflict, Employee, PageId, Process, Settings, ShiftCode } from '../types.ts'

const severityTone = {
  high: 'rose',
  medium: 'amber',
  low: 'neutral',
} as const

export function DashboardPage({
  assignments,
  conflicts,
  employees,
  brands,
  processes,
  holidays,
  rosterMonth,
  settings,
  source,
  onNavigate,
}: {
  assignments: Assignment[]
  conflicts: Conflict[]
  employees: Employee[]
  brands: Brand[]
  processes: Process[]
  holidays: readonly string[]
  rosterMonth: Date
  settings: Settings
  source: 'draft' | 'published'
  onNavigate: (page: PageId) => void
}) {
  const summary = getDashboardSummary(employees, brands, processes, assignments, conflicts, holidays, rosterMonth)
  const weekStart = rosterMonth
  const week = getDailyCoverage(
    eachDayOfInterval({ start: weekStart, end: addDays(weekStart, 6) }),
    assignments,
    processes,
    holidays,
  )
  const brandCoverage = getBrandCoverage(brands, processes, assignments, holidays, rosterMonth)
  const openConflicts = conflicts
    .filter(conflict => conflict.status === 'open')
    .slice()
    .sort((a, b) => a.date.localeCompare(b.date))
  const today = assignments.filter(item => item.date === APP_TODAY_KEY)
  const groups = (['M', 'A', 'N'] as const).map(code => ({
    code,
    people: today
      .filter(item => item.shift === code)
      .flatMap(item => {
        const employee = employees.find(entry => entry.id === item.employeeId)
        if (!employee) return []
        return [{ id: employee.id, name: employee.name, processName: processes.find(entry => entry.id === (item.processId ?? employee.processId))?.name ?? '' }]
      })
      .sort((a, b) => a.name.localeCompare(b.name)),
  }))
  const leaveToday = today.filter(item => item.shift === 'L').map(item => employees.find(entry => entry.id === item.employeeId)?.name ?? 'Workforce')
  const offToday = today.filter(item => item.shift === 'O').map(item => employees.find(entry => entry.id === item.employeeId)?.name ?? 'Workforce')
  const showingToday = assignments.some(item => item.date === APP_TODAY_KEY)
  const coverageTone = summary.coveragePercent >= 95 ? 'green' : summary.coveragePercent >= 80 ? 'amber' : 'rose'
  const openSeats = summary.requiredSeats - summary.filledSeats
  const monthLabel = format(rosterMonth, 'MMMM yyyy')

  return (
    <div className="space-y-6">
      <PageHeader
        title={PAGE_META.dashboard.title}
        description={`RosterFlow fills each brand and process for one month, then shows the seats it could not fill.`}
        actions={
          <Button variant="primary" onClick={() => onNavigate('roster')}>
            Open roster
          </Button>
        }
      />

      <section className="rounded-xl border border-line bg-white px-5 py-4 shadow-sm">
        <p className="text-sm text-ink">
          {source === 'draft'
            ? `${monthLabel} is a draft. Coverage, open seats, and conflicts below belong to this draft. The published roster stays in place until you publish.`
            : `${monthLabel} is the published roster. Open Monthly Roster to review the grid, edit a shift, or generate a draft.`}
        </p>
        <p className="mt-1 text-sm text-muted">
          Coverage counts required seats on open days only. Open conflicts are the coverage gaps still waiting for a decision.
        </p>
      </section>
      <HowToUse />

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <StatCard
          label="Total employees"
          value={String(summary.totalEmployees)}
          hint={`${summary.activeEmployees} active · ${summary.training} training · ${summary.onLeave} on leave`}
          title="Everyone in the directory. Training and on-leave people are included, and they are not given a working shift."
          icon={Users}
          tone="blue"
          onClick={() => onNavigate('employees')}
        />
        <StatCard
          label="Total brands"
          value={String(summary.totalBrands)}
          hint={`${summary.totalProcesses} processes on the book`}
          title="Client accounts in this workspace. Each brand has one or more processes that need seats on their operating days."
          icon={Building}
          tone="navy"
          onClick={() => onNavigate('brands')}
        />
        <StatCard
          label="Scheduled employees"
          value={String(summary.scheduledEmployees)}
          hint={`${summary.totalEmployees - summary.scheduledEmployees} with no working shift this month`}
          title="Employees with at least one Morning, Afternoon, or Night shift in the published month."
          icon={UserCheck}
          tone="green"
          onClick={() => onNavigate('roster')}
        />
        <StatCard
          label="Coverage"
          value={`${summary.coveragePercent}%`}
          hint={`${summary.filledSeats} of ${summary.requiredSeats} required seats · ${openSeats} still open`}
          title="Filled working shifts divided by seats the process calendars require. Closed days and holidays with no demand are excluded."
          icon={CalendarCheck}
          tone={coverageTone}
          onClick={() => onNavigate('roster')}
        />
        <StatCard
          label="Open conflicts"
          value={String(summary.openConflicts)}
          hint={summary.highConflicts === 0 ? 'No empty seats in the open list' : summary.highConflicts === 1 ? '1 high severity · the seat is empty' : `${summary.highConflicts} high severity · those seats are empty`}
          title="Coverage gaps whose status is still open. High severity means nobody is in the seat. Medium means the seat is only partly filled."
          icon={TriangleExclamationPoint}
          tone="rose"
          valueClassName={summary.openConflicts > 0 ? 'text-rose-700' : ''}
          onClick={() => onNavigate('conflicts')}
        />
      </section>

      <section className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <Card
          className="xl:col-span-2"
          title="This week"
          description={`${format(weekStart, 'd')}–${format(addDays(weekStart, 6), 'd MMMM')}. Filled working shifts against the daily requirement. Closed days stay empty.`}
        >
          <ul className="space-y-3">
            {week.map(day => (
              <li key={day.key} className="grid grid-cols-[4.5rem_minmax(0,1fr)_4.5rem] items-center gap-3">
                <span className={`text-sm ${day.key === APP_TODAY_KEY ? 'font-semibold text-accent' : 'text-ink'}`}>
                  {day.label}
                </span>
                {day.required === 0 ? (
                  <span className="text-xs text-muted">Closed</span>
                ) : (
                  <span className="h-2 overflow-hidden rounded-full bg-slate-100">
                    <span
                      className={`block h-full rounded-full ${coverageBarClass(day.percent, day.required)}`}
                      style={{ width: `${Math.min(day.percent, 100)}%` }}
                    />
                  </span>
                )}
                <span className="text-right text-xs text-muted tabular-nums">
                  {day.required === 0 ? '—' : `${day.filled}/${day.required}`}
                </span>
              </li>
            ))}
          </ul>
        </Card>

        <Card
          title="Open conflicts"
          description={openConflicts.length === 0 ? 'Nothing open on this roster.' : `${openConflicts.length} still need a decision.`}
          action={
            <Button variant="ghost" onClick={() => onNavigate('conflicts')}>
              View all
            </Button>
          }
          bodyClassName="p-0"
        >
          {openConflicts.length === 0 ? (
            <p className="px-5 py-8 text-sm text-muted">Resolved items stay on the Conflicts page.</p>
          ) : (
            <ul>
              {openConflicts.slice(0, 4).map(conflict => (
                <li key={conflict.id} className="border-t border-line px-5 py-3 first:border-t-0">
                  <div className="flex items-center gap-2">
                    <Badge tone={severityTone[conflict.severity]}>{conflict.severity}</Badge>
                    <span className="text-xs text-muted">{conflict.type}</span>
                  </div>
                  <p className="mt-1.5 text-sm text-ink">{conflict.summary}</p>
                  <p className="mt-1 text-xs text-muted">{conflict.detail}</p>
                  <p className="mt-1 text-xs text-muted">{conflictContext(conflict, employees, brands)}</p>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </section>

      <section className="grid grid-cols-1 gap-4 lg:grid-cols-5">
        <Card
          className="lg:col-span-3"
          title="On shift today"
          description={showingToday ? `${formatLongDate(APP_TODAY_KEY)} · times follow the shift windows used to build this roster.` : `No shifts on ${formatLongDate(APP_TODAY_KEY)} in the ${format(rosterMonth, 'MMMM yyyy')} roster.`}
        >
          <div className="grid gap-4 sm:grid-cols-3">
            {groups.map(group => (
              <ShiftColumn key={group.code} code={group.code} people={group.people} settings={settings} />
            ))}
          </div>
          <p className="mt-4 text-xs text-muted">
            {leaveToday.length > 0 ? `On leave: ${leaveToday.join(', ')}.` : 'Nobody on leave.'}{' '}
            {offToday.length > 6 ? `${offToday.length} off.` : offToday.length > 0 ? `Off: ${offToday.join(', ')}.` : 'Nobody off.'}
          </p>
        </Card>

        <Card className="lg:col-span-2" title="Coverage by brand" description={`${format(rosterMonth, 'MMMM yyyy')} operating days, after weekly closures and public holidays.`}>
          <ul className="space-y-3">
            {brandCoverage.map(brand => (
              <li key={brand.brandId}>
                <div className="mb-1 flex items-baseline justify-between gap-3">
                  <span className="truncate text-sm text-ink">{brand.name}</span>
                  <span className="shrink-0 text-xs text-muted tabular-nums">
                    {brand.percent}% · {brand.filled}/{brand.required}
                  </span>
                </div>
                <span className="block h-2 overflow-hidden rounded-full bg-slate-100">
                  <span
                    className={`block h-full rounded-full ${coverageBarClass(brand.percent, brand.required)}`}
                    style={{ width: `${Math.min(brand.percent, 100)}%` }}
                  />
                </span>
              </li>
            ))}
          </ul>
        </Card>
      </section>
    </div>
  )
}

function conflictContext(conflict: Conflict, employees: Employee[], brands: Brand[]): string {
  const parts = [
    conflict.employeeId ? employees.find(entry => entry.id === conflict.employeeId)?.name ?? 'Workforce' : null,
    brands.find(brand => brand.id === conflict.brandId)?.name ?? 'All brands',
    formatLongDate(conflict.date),
  ]
  return parts.filter(part => part).join(' · ')
}

function ShiftColumn({
  code,
  people,
  settings,
}: {
  code: Extract<ShiftCode, 'M' | 'A' | 'N'>
  people: { id: string; name: string; processName: string }[]
  settings: Settings
}) {
  const hours = shiftHours(code, settings)
  return (
    <div>
      <p className="text-sm font-medium text-ink">{shiftLabel(code, settings)}</p>
      <p className="text-xs text-muted">{hours}</p>
      <ul className="mt-2 space-y-1.5">
        {people.length === 0 && <li className="text-sm text-muted">No one published</li>}
        {people.map(person => (
          <li key={person.id} className="text-sm text-ink">
            {person.name}
            <span className="text-muted"> · {person.processName}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}
