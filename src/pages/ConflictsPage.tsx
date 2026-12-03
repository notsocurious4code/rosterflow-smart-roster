import { useState } from 'react'
import { Badge } from '../components/Badge.tsx'
import { Button } from '../components/Button.tsx'
import { EmptyState } from '../components/EmptyState.tsx'
import { PageHeader } from '../components/PageHeader.tsx'
import { SearchField } from '../components/SearchField.tsx'
import { SelectField } from '../components/SelectField.tsx'
import type { Catalog } from '../lib/catalog.ts'
import { catalogBrandName, catalogEmployeeName } from '../lib/catalog.ts'
import { formatLongDate } from '../lib/dates.ts'
import { PAGE_META } from '../lib/navigation.ts'
import type { Conflict, ConflictStatus, PublishedRules, Severity } from '../types.ts'

const filters = ['open', 'acknowledged', 'resolved', 'all'] as const
type Filter = (typeof filters)[number]

const severityTone = {
  high: 'rose',
  medium: 'amber',
  low: 'neutral',
} as const

const statusTone = {
  open: 'rose',
  acknowledged: 'amber',
  resolved: 'green',
} as const

const severityRank: Record<Severity, number> = { high: 0, medium: 1, low: 2 }
const statusRank: Record<ConflictStatus, number> = { open: 0, acknowledged: 1, resolved: 2 }

export function ConflictsPage({
  catalog,
  conflicts,
  rules,
  source,
  onUpdate,
}: {
  catalog: Catalog
  conflicts: Conflict[]
  rules: PublishedRules
  source: 'draft' | 'published'
  onUpdate: (id: string, status: ConflictStatus) => void
}) {
  const [filter, setFilter] = useState<Filter>('open')
  const [severity, setSeverity] = useState<'all' | Severity>('all')
  const [query, setQuery] = useState('')
  const needle = query.trim().toLowerCase()

  const visible = conflicts
    .filter(conflict => {
      if (filter !== 'all' && conflict.status !== filter) return false
      if (severity !== 'all' && conflict.severity !== severity) return false
      if (!needle) return true
      const haystack = `${conflict.type} ${conflict.summary} ${conflict.detail} ${catalogEmployeeName(catalog, conflict.employeeId)} ${catalogBrandName(catalog, conflict.brandId)} ${conflict.id}`
      return haystack.toLowerCase().includes(needle)
    })
    .slice()
    .sort((a, b) => statusRank[a.status] - statusRank[b.status] || severityRank[a.severity] - severityRank[b.severity] || a.date.localeCompare(b.date))

  return (
    <div className="space-y-6">
      <PageHeader
        title={PAGE_META.conflicts.title}
        description={source === 'draft'
          ? 'Coverage gaps on the draft, with the reason recorded for each open seat.'
          : PAGE_META.conflicts.description}
      />
      <p className="text-sm text-muted">
        {source === 'draft' ? 'Rules for this draft' : 'Rules for this published roster'}: {rules.minRestHours} hours minimum rest · {rules.maxConsecutiveDays} consecutive working days maximum.
        Morning {rules.shifts.M.start}–{rules.shifts.M.end} · Afternoon {rules.shifts.A.start}–{rules.shifts.A.end} · Night {rules.shifts.N.start}–{rules.shifts.N.end}.
      </p>

      <div className="flex flex-wrap gap-2">
        {filters.map(item => {
          const count = item === 'all' ? conflicts.length : conflicts.filter(conflict => conflict.status === item).length
          const active = filter === item
          return (
            <button
              key={item}
              type="button"
              aria-pressed={active}
              onClick={() => setFilter(item)}
              className={`cursor-pointer rounded-full px-3 py-1.5 text-sm font-medium capitalize ${active ? 'bg-navy-900 text-white' : 'bg-white text-muted ring-1 ring-line ring-inset hover:text-ink'}`}
            >
              {item} <span className="tabular-nums">{count}</span>
            </button>
          )
        })}
      </div>

      <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_12rem]">
        <SearchField label="Search" value={query} onChange={setQuery} placeholder="Employee, brand, type, or summary" />
        <SelectField label="Severity" value={severity} onChange={value => setSeverity(value as 'all' | Severity)}>
          <option value="all">All severities</option>
          <option value="high">High</option>
          <option value="medium">Medium</option>
          <option value="low">Low</option>
        </SelectField>
      </div>

      {visible.length === 0 ? (
        <EmptyState
          title="Nothing in this view"
          detail="Change the status filter or clear the search. Resolved items stay in the history."
        />
      ) : (
        <ul className="space-y-3">
          {visible.map(conflict => (
            <li key={conflict.id} className="rounded-xl border border-line bg-white p-5 shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-ink">
                    {formatLongDate(conflict.date)} · {catalogBrandName(catalog, conflict.brandId)}
                  </p>
                  <p className="mt-1 text-sm text-ink">{conflict.summary}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone={severityTone[conflict.severity]}>{conflict.severity}</Badge>
                  <Badge tone={statusTone[conflict.status]}>{conflict.status}</Badge>
                  <span className="text-xs text-muted">{conflict.type}</span>
                </div>
              </div>
              <p className="mt-3 text-sm text-muted">
                <span className="font-medium text-ink">Reason. </span>
                {conflict.detail}
              </p>
              <p className="mt-2 text-xs text-muted">
                {conflict.employeeId ? `${catalogEmployeeName(catalog, conflict.employeeId)} · ` : ''}
                {conflict.id}
              </p>
              {conflict.status !== 'resolved' && (
                <div className="mt-4 flex flex-wrap gap-2">
                  {conflict.status === 'open' && (
                    <Button onClick={() => onUpdate(conflict.id, 'acknowledged')}>Acknowledge</Button>
                  )}
                  <Button variant="primary" onClick={() => onUpdate(conflict.id, 'resolved')}>
                    Resolve
                  </Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
