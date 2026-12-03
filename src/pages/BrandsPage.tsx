import { useEffect, useState } from 'react'
import { Badge } from '../components/Badge.tsx'
import { Button } from '../components/Button.tsx'
import { Card } from '../components/Card.tsx'
import { EmptyState } from '../components/EmptyState.tsx'
import { PageHeader } from '../components/PageHeader.tsx'
import { SearchField } from '../components/SearchField.tsx'
import { SelectField } from '../components/SelectField.tsx'
import { format } from 'date-fns'
import type { BrandInput, Catalog, PodInput, ProcessInput, SaveResult } from '../lib/catalog.ts'
import { CHANNELS, employeesOnProcess, findCatalogPod, PROCESS_CODES } from '../lib/catalog.ts'
import { PAGE_META } from '../lib/navigation.ts'
import { coverageBarClass, getBrandCoverage } from '../lib/metrics.ts'
import { formatOpenDays, validateProcessSettings, WEEKDAY_NAMES } from '../lib/processSettings.ts'
import type { ProcessSettings } from '../lib/processSettings.ts'
import { inputClass } from '../lib/styles.ts'
import type { Assignment, Brand, Process } from '../types.ts'

function seatCount(count: number): string {
  return `${count} ${count === 1 ? 'seat' : 'seats'}`
}

const channelTone = {
  Voice: 'blue',
  Chat: 'navy',
  Email: 'amber',
  'Back office': 'neutral',
} as const

export function BrandsPage({
  catalog,
  assignments,
  rosterMonth,
  onSaveProcessCalendar,
  onSavePod,
  onDeletePod,
  onSaveBrand,
  onDeleteBrand,
  onSaveProcess,
  onDeleteProcess,
}: {
  catalog: Catalog
  assignments: Assignment[]
  rosterMonth: Date
  onSaveProcessCalendar: (processId: string, settings: ProcessSettings) => Promise<SaveResult>
  onSavePod: (input: PodInput) => Promise<SaveResult>
  onDeletePod: (podId: string) => Promise<SaveResult>
  onSaveBrand: (input: BrandInput) => Promise<SaveResult>
  onDeleteBrand: (brandId: string) => Promise<SaveResult>
  onSaveProcess: (input: ProcessInput) => Promise<SaveResult>
  onDeleteProcess: (processId: string) => Promise<SaveResult>
}) {
  const [query, setQuery] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editingBrandId, setEditingBrandId] = useState<string | null>(null)
  const [addingBrand, setAddingBrand] = useState(false)
  const [addingProcessBrandId, setAddingProcessBrandId] = useState<string | null>(null)
  const [feedback, setFeedback] = useState<string | null>(null)
  const needle = query.trim().toLowerCase()
  const coverage = getBrandCoverage(catalog.brands, catalog.processes, assignments, catalog.holidays, rosterMonth)
  const visible = catalog.brands.filter(brand => {
    if (!needle) return true
    const owned = catalog.processes.filter(entry => entry.brandId === brand.id)
    const haystack = `${brand.name} ${brand.industry} ${brand.accountLead} ${owned.map(entry => entry.name).join(' ')}`
    return haystack.toLowerCase().includes(needle)
  })

  async function report(result: Promise<SaveResult> | SaveResult): Promise<SaveResult> {
    const next = await result
    setFeedback(next.message)
    return next
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={PAGE_META.brands.title}
        description={`${PAGE_META.brands.description} Maintain pods, pod leads, brands, processes, and coverage calendars.`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-sm text-muted">{visible.length} of {catalog.brands.length} brands</p>
            <Button variant="primary" onClick={() => { setAddingBrand(true); setFeedback(null) }}>Add brand</Button>
          </div>
        }
      />

      {feedback && (
        <p className={`rounded-lg px-3 py-2 text-sm ${feedback.includes('were not removed') || feedback.includes('is required') || feedback.includes('Choose') || feedback.includes('Nothing was') ? 'bg-rose-50 text-rose-900' : 'bg-emerald-50 text-emerald-900'}`}>{feedback}</p>
      )}

      <PodsCard
        catalog={catalog}
        onSave={input => report(onSavePod(input))}
        onDelete={podId => report(onDeletePod(podId))}
      />

      {addingBrand && (
        <Card title="Add brand" description="A brand needs a pod and an account lead before you add processes.">
          <BrandForm
            catalog={catalog}
            brand={null}
            onSave={async input => {
              const result = await report(onSaveBrand(input))
              if (result.saved) setAddingBrand(false)
              return result
            }}
            onCancel={() => setAddingBrand(false)}
          />
        </Card>
      )}

      <SearchField label="Search" value={query} onChange={setQuery} placeholder="Brand, industry, lead, or process" />

      {visible.length === 0 ? (
        <EmptyState title="No brands match" detail="Try a client name or a process such as CS or Operations." />
      ) : (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          {visible.map(brand => {
            const owned = catalog.processes.filter(entry => entry.brandId === brand.id)
            const dedicatedCount = catalog.employees.filter(employee => employee.dedicated && employee.brandId === brand.id).length
            const stats = coverage.find(entry => entry.brandId === brand.id)
            const weekday = owned.reduce((sum, entry) => sum + entry.requiredHeadcount, 0)
            const saturday = owned.reduce((sum, entry) => sum + entry.saturdayHeadcount, 0)
            const editingBrand = editingBrandId === brand.id
            return (
              <Card
                key={brand.id}
                title={brand.name}
                description={`${brand.industry} · ${findCatalogPod(catalog, brand.podId)?.name ?? 'Pod'} · Account lead ${brand.accountLead}`}
                action={<Badge tone={brand.status === 'active' ? 'green' : 'amber'}>{brand.status === 'active' ? 'Active' : 'Paused'}</Badge>}
              >
                {editingBrand ? (
                  <BrandForm
                    catalog={catalog}
                    brand={brand}
                    onSave={async input => {
                      const result = await report(onSaveBrand(input))
                      if (result.saved) setEditingBrandId(null)
                      return result
                    }}
                    onCancel={() => setEditingBrandId(null)}
                    onDelete={id => report(onDeleteBrand(id))}
                  />
                ) : (
                  <div className="mb-3 flex flex-wrap gap-2">
                    <Button variant="ghost" onClick={() => { setEditingBrandId(brand.id); setFeedback(null) }}>Edit brand</Button>
                    <Button variant="ghost" onClick={() => { setAddingProcessBrandId(brand.id); setFeedback(null) }}>Add process</Button>
                  </div>
                )}
                {stats && (
                  <div className="mb-4">
                    <div className="mb-1 flex justify-between text-xs text-muted">
                      <span>{format(rosterMonth, 'MMMM')} coverage</span>
                      <span className="tabular-nums">{stats.percent}% · {stats.filled}/{stats.required}</span>
                    </div>
                    <span className="block h-2 overflow-hidden rounded-full bg-slate-100">
                      <span
                        className={`block h-full rounded-full ${coverageBarClass(stats.percent, stats.required)}`}
                        style={{ width: `${Math.min(stats.percent, 100)}%` }}
                      />
                    </span>
                    <p className="mt-1 text-xs text-muted">
                      {seatCount(weekday)} on weekdays · {seatCount(saturday)} on Saturday · {dedicatedCount} dedicated {dedicatedCount === 1 ? 'employee' : 'employees'}
                    </p>
                  </div>
                )}
                {addingProcessBrandId === brand.id && (
                  <div className="mb-4 rounded-lg bg-slate-50 p-3">
                    <p className="mb-2 text-sm font-medium text-ink">Add process</p>
                    <ProcessDetailsForm
                      brandId={brand.id}
                      process={null}
                      onSave={async input => {
                        const result = await report(onSaveProcess(input))
                        if (result.saved) setAddingProcessBrandId(null)
                        return result
                      }}
                      onCancel={() => setAddingProcessBrandId(null)}
                    />
                  </div>
                )}
                <ul className="divide-y divide-line">
                  {owned.map(entry => {
                    const rostered = employeesOnProcess(catalog, entry.id)
                    const editing = editingId === entry.id
                    return (
                      <li key={entry.id} className="py-3 first:pt-0 last:pb-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-sm font-medium text-ink">{entry.name}</p>
                          <Badge tone={channelTone[entry.channel]}>{entry.channel}</Badge>
                          {entry.shared && <Badge tone="navy">Shared</Badge>}
                          {!editing && (
                            <>
                              <Button variant="ghost" onClick={() => setEditingId(entry.id)}>Edit calendar</Button>
                              <Button
                                variant="ghost"
                                onClick={() => {
                                  void report(onDeleteProcess(entry.id)).then(result => {
                                    if (result.saved) setEditingId(null)
                                  })
                                }}
                              >
                                Delete process
                              </Button>
                            </>
                          )}
                        </div>
                        {editing ? (
                          <ProcessEditor
                            process={entry}
                            onSave={value => onSaveProcessCalendar(entry.id, value)}
                            onCancel={() => setEditingId(null)}
                          />
                        ) : (
                          <>
                            <p className="mt-1 text-xs text-muted">
                              {entry.hours} · Weekday {entry.requiredHeadcount} · Saturday {entry.saturdayHeadcount}
                            </p>
                            <p className="mt-1 text-xs text-muted">
                              Open {formatOpenDays(entry.openDays)}. {entry.closedOnHolidays ? 'Closes on public holidays.' : 'Stays open on public holidays.'}
                            </p>
                            <p className="mt-1 text-sm text-ink">
                              {entry.shared ? `Shared pool · ${rostered.length} employees` : rostered.map(person => person.name).join(', ') || 'No employees allocated'}
                            </p>
                          </>
                        )}
                      </li>
                    )
                  })}
                </ul>
              </Card>
            )
          })}
        </div>
      )}
    </div>
  )
}

function PodsCard({
  catalog,
  onSave,
  onDelete,
}: {
  catalog: Catalog
  onSave: (input: PodInput) => Promise<SaveResult>
  onDelete: (podId: string) => Promise<SaveResult>
}) {
  const [adding, setAdding] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  return (
    <Card
      title="Pods"
      description="Each pod has a named lead. Brands and employees stay on a pod until you reassign them."
      action={<Button variant="ghost" onClick={() => setAdding(true)}>Add pod</Button>}
    >
      {adding && (
        <div className="mb-4">
          <PodForm
            pod={null}
            onSave={async input => {
              const result = await onSave(input)
              if (result.saved) setAdding(false)
              return result
            }}
            onCancel={() => setAdding(false)}
          />
        </div>
      )}
      <ul className="divide-y divide-line">
        {catalog.pods.map(pod => (
          <li key={pod.id} className="py-3 first:pt-0 last:pb-0">
            {editingId === pod.id ? (
              <PodForm
                pod={pod}
                onSave={async input => {
                  const result = await onSave(input)
                  if (result.saved) setEditingId(null)
                  return result
                }}
                onCancel={() => setEditingId(null)}
                onDelete={onDelete}
              />
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm text-ink">
                  <span className="font-medium">{pod.name}</span>
                  <span className="text-muted"> · Lead {pod.lead}</span>
                </p>
                <Button variant="ghost" onClick={() => setEditingId(pod.id)}>Edit</Button>
              </div>
            )}
          </li>
        ))}
      </ul>
    </Card>
  )
}

function PodForm({
  pod,
  onSave,
  onCancel,
  onDelete,
}: {
  pod: { id: string; name: string; lead: string } | null
  onSave: (input: PodInput) => Promise<SaveResult>
  onCancel: () => void
  onDelete?: (podId: string) => Promise<SaveResult>
}) {
  const [name, setName] = useState(pod?.name ?? '')
  const [lead, setLead] = useState(pod?.lead ?? '')
  const [error, setError] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)

  async function save() {
    const result = await onSave({ id: pod?.id, name, lead })
    if (!result.saved) setError(result.message)
  }

  async function remove() {
    if (!pod || !onDelete) return
    if (!confirmDelete) {
      setConfirmDelete(true)
      return
    }
    const result = await onDelete(pod.id)
    if (!result.saved) {
      setError(result.message)
      setConfirmDelete(false)
    }
  }

  return (
    <div className="space-y-3">
      <label className="block text-sm">
        <span className="mb-1 block text-xs font-medium text-muted">Pod name</span>
        <input className={inputClass} value={name} onChange={event => { setName(event.target.value); setError(null) }} />
      </label>
      <label className="block text-sm">
        <span className="mb-1 block text-xs font-medium text-muted">Pod lead</span>
        <input className={inputClass} value={lead} onChange={event => { setLead(event.target.value); setError(null) }} />
      </label>
      {error && <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-900">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" onClick={() => { void save() }}>{pod ? 'Save pod' : 'Add pod'}</Button>
        <Button onClick={onCancel}>Cancel</Button>
        {pod && onDelete && (
          <Button onClick={() => { void remove() }}>{confirmDelete ? 'Confirm delete' : 'Delete pod'}</Button>
        )}
      </div>
    </div>
  )
}

function BrandForm({
  catalog,
  brand,
  onSave,
  onCancel,
  onDelete,
}: {
  catalog: Catalog
  brand: Brand | null
  onSave: (input: BrandInput) => Promise<SaveResult>
  onCancel: () => void
  onDelete?: (brandId: string) => Promise<SaveResult>
}) {
  const [name, setName] = useState(brand?.name ?? '')
  const [industry, setIndustry] = useState(brand?.industry ?? '')
  const [accountLead, setAccountLead] = useState(brand?.accountLead ?? '')
  const [podId, setPodId] = useState(brand?.podId ?? catalog.pods[0]?.id ?? '')
  const [status, setStatus] = useState<Brand['status']>(brand?.status ?? 'active')
  const [error, setError] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)

  async function save() {
    const result = await onSave({ id: brand?.id, name, industry, accountLead, podId, status })
    if (!result.saved) setError(result.message)
  }

  async function remove() {
    if (!brand || !onDelete) return
    if (!confirmDelete) {
      setConfirmDelete(true)
      return
    }
    const result = await onDelete(brand.id)
    if (!result.saved) {
      setError(result.message)
      setConfirmDelete(false)
    }
  }

  return (
    <div className="mb-4 space-y-3">
      <label className="block text-sm">
        <span className="mb-1 block text-xs font-medium text-muted">Brand name</span>
        <input className={inputClass} value={name} onChange={event => { setName(event.target.value); setError(null) }} />
      </label>
      <label className="block text-sm">
        <span className="mb-1 block text-xs font-medium text-muted">Industry</span>
        <input className={inputClass} value={industry} onChange={event => { setIndustry(event.target.value); setError(null) }} />
      </label>
      <label className="block text-sm">
        <span className="mb-1 block text-xs font-medium text-muted">Account lead</span>
        <input className={inputClass} value={accountLead} onChange={event => { setAccountLead(event.target.value); setError(null) }} />
      </label>
      <SelectField label="Pod" value={podId} onChange={setPodId}>
        {catalog.pods.map(pod => (
          <option key={pod.id} value={pod.id}>{pod.name} · {pod.lead}</option>
        ))}
      </SelectField>
      <SelectField label="Status" value={status} onChange={value => setStatus(value as Brand['status'])}>
        <option value="active">Active</option>
        <option value="paused">Paused</option>
      </SelectField>
      {error && <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-900">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" onClick={() => { void save() }}>{brand ? 'Save brand' : 'Add brand'}</Button>
        <Button onClick={onCancel}>Cancel</Button>
        {brand && onDelete && (
          <Button onClick={() => { void remove() }}>{confirmDelete ? 'Confirm delete' : 'Delete brand'}</Button>
        )}
      </div>
    </div>
  )
}

function ProcessDetailsForm({
  brandId,
  process,
  onSave,
  onCancel,
}: {
  brandId: string
  process: Process | null
  onSave: (input: ProcessInput) => Promise<SaveResult>
  onCancel: () => void
}) {
  const [name, setName] = useState(process?.name ?? 'CS')
  const [code, setCode] = useState<Process['code']>(process?.code ?? 'CS')
  const [channel, setChannel] = useState<Process['channel']>(process?.channel ?? 'Voice')
  const [shared, setShared] = useState(process?.shared ?? false)
  const [weekday, setWeekday] = useState(String(process?.requiredHeadcount ?? 1))
  const [saturday, setSaturday] = useState(String(process?.saturdayHeadcount ?? 0))
  const [hours, setHours] = useState(process?.hours ?? '09:00–18:00')
  const [openDays, setOpenDays] = useState<number[]>(process?.openDays ?? [1, 2, 3, 4, 5])
  const [closedOnHolidays, setClosedOnHolidays] = useState(process?.closedOnHolidays ?? true)
  const [error, setError] = useState<string | null>(null)

  async function save() {
    const result = await onSave({
      id: process?.id,
      brandId,
      name,
      code,
      channel,
      shared,
      requiredHeadcount: weekday.trim() === '' ? Number.NaN : Number(weekday),
      saturdayHeadcount: saturday.trim() === '' ? Number.NaN : Number(saturday),
      hours,
      openDays,
      closedOnHolidays,
    })
    if (!result.saved) setError(result.message)
  }

  return (
    <div className="space-y-3">
      <label className="block text-sm">
        <span className="mb-1 block text-xs font-medium text-muted">Process name</span>
        <input className={inputClass} value={name} onChange={event => { setName(event.target.value); setError(null) }} />
      </label>
      <SelectField label="Code" value={code} onChange={value => setCode(value as Process['code'])}>
        {PROCESS_CODES.map(item => (
          <option key={item} value={item}>{item}</option>
        ))}
      </SelectField>
      <SelectField label="Channel" value={channel} onChange={value => setChannel(value as Process['channel'])}>
        {CHANNELS.map(item => (
          <option key={item} value={item}>{item}</option>
        ))}
      </SelectField>
      <label className="inline-flex items-center gap-2 text-sm text-ink">
        <input type="checkbox" checked={shared} onChange={event => setShared(event.target.checked)} />
        Shared process
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm">
          <span className="mb-1 block text-xs font-medium text-muted">Weekday headcount</span>
          <input className={inputClass} type="number" min={0} step={1} value={weekday} onChange={event => setWeekday(event.target.value)} />
        </label>
        <label className="block text-sm">
          <span className="mb-1 block text-xs font-medium text-muted">Saturday headcount</span>
          <input className={inputClass} type="number" min={0} step={1} value={saturday} onChange={event => setSaturday(event.target.value)} />
        </label>
      </div>
      <label className="block text-sm">
        <span className="mb-1 block text-xs font-medium text-muted">Working hours</span>
        <input className={inputClass} value={hours} onChange={event => setHours(event.target.value)} />
      </label>
      <div>
        <p className="text-xs font-medium text-muted">Open days</p>
        <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1">
          {WEEKDAY_NAMES.map((label, day) => (
            <label key={label} className="inline-flex items-center gap-1.5 text-sm text-ink">
              <input
                type="checkbox"
                checked={openDays.includes(day)}
                onChange={() => setOpenDays(current => current.includes(day) ? current.filter(item => item !== day) : [...current, day].sort((a, b) => a - b))}
              />
              {label}
            </label>
          ))}
        </div>
      </div>
      <label className="inline-flex items-center gap-2 text-sm text-ink">
        <input type="checkbox" checked={closedOnHolidays} onChange={event => setClosedOnHolidays(event.target.checked)} />
        Close on public holidays
      </label>
      {error && <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-900">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" onClick={() => { void save() }}>{process ? 'Save process' : 'Add process'}</Button>
        <Button onClick={onCancel}>Cancel</Button>
      </div>
    </div>
  )
}

function ProcessEditor({
  process,
  onSave,
  onCancel,
}: {
  process: Process
  onSave: (settings: ProcessSettings) => Promise<SaveResult>
  onCancel: () => void
}) {
  const [openDays, setOpenDays] = useState<number[]>([...process.openDays])
  const [closedOnHolidays, setClosedOnHolidays] = useState(process.closedOnHolidays)
  const [weekday, setWeekday] = useState(String(process.requiredHeadcount))
  const [saturday, setSaturday] = useState(String(process.saturdayHeadcount))
  const [hours, setHours] = useState(process.hours)
  const [error, setError] = useState<string | null>(null)
  const [confirmation, setConfirmation] = useState<string | null>(null)

  useEffect(() => {
    setOpenDays([...process.openDays])
    setClosedOnHolidays(process.closedOnHolidays)
    setWeekday(String(process.requiredHeadcount))
    setSaturday(String(process.saturdayHeadcount))
    setHours(process.hours)
    setError(null)
    setConfirmation(null)
  }, [process.id])

  function toggleDay(day: number) {
    setOpenDays(current => {
      const next = current.includes(day) ? current.filter(item => item !== day) : [...current, day]
      return next.sort((left, right) => left - right)
    })
    setError(null)
    setConfirmation(null)
  }

  async function save() {
    const valid = validateProcessSettings({
      openDays,
      closedOnHolidays,
      requiredHeadcount: weekday.trim() === '' ? Number.NaN : Number(weekday),
      saturdayHeadcount: saturday.trim() === '' ? Number.NaN : Number(saturday),
      hours,
    })
    if (!valid.ok) {
      setError(valid.message)
      setConfirmation(null)
      return
    }
    const result = await onSave(valid.value)
    if (!result.saved) {
      setError(result.message)
      setConfirmation(null)
      return
    }
    setOpenDays([...valid.value.openDays])
    setClosedOnHolidays(valid.value.closedOnHolidays)
    setWeekday(String(valid.value.requiredHeadcount))
    setSaturday(String(valid.value.saturdayHeadcount))
    setHours(valid.value.hours)
    setError(null)
    setConfirmation(result.message)
  }

  function cancel() {
    setOpenDays([...process.openDays])
    setClosedOnHolidays(process.closedOnHolidays)
    setWeekday(String(process.requiredHeadcount))
    setSaturday(String(process.saturdayHeadcount))
    setHours(process.hours)
    setError(null)
    setConfirmation(null)
    onCancel()
  }

  return (
    <div className="mt-3 space-y-3">
      <div>
        <p className="text-xs font-medium text-muted">Open days</p>
        <p className="mt-0.5 text-xs text-muted">Leave every day unchecked to close this process. At least one open day is required when it should run.</p>
        <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1">
          {WEEKDAY_NAMES.map((label, day) => (
            <label key={label} className="inline-flex items-center gap-1.5 text-sm text-ink">
              <input type="checkbox" checked={openDays.includes(day)} onChange={() => toggleDay(day)} />
              {label}
            </label>
          ))}
        </div>
      </div>
      <label className="inline-flex items-center gap-2 text-sm text-ink">
        <input type="checkbox" checked={closedOnHolidays} onChange={event => { setClosedOnHolidays(event.target.checked); setError(null); setConfirmation(null) }} />
        Close on public holidays
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm">
          <span className="mb-1 block text-xs font-medium text-muted">Weekday headcount</span>
          <input className={inputClass} type="number" min={0} step={1} value={weekday} onChange={event => { setWeekday(event.target.value); setError(null); setConfirmation(null) }} />
        </label>
        <label className="block text-sm">
          <span className="mb-1 block text-xs font-medium text-muted">Saturday headcount</span>
          <input className={inputClass} type="number" min={0} step={1} value={saturday} onChange={event => { setSaturday(event.target.value); setError(null); setConfirmation(null) }} />
        </label>
      </div>
      <label className="block text-sm">
        <span className="mb-1 block text-xs font-medium text-muted">Working hours</span>
        <input className={inputClass} value={hours} onChange={event => { setHours(event.target.value); setError(null); setConfirmation(null) }} placeholder="09:00–18:00" />
        <span className="mt-1 block text-xs text-muted">Use 09:00–18:00. Process hours are stored with the process and do not change shift rest rules.</span>
      </label>
      <p className="text-xs text-muted">Saving writes this process calendar to the shared database. A draft is revalidated. Illegal shifts are removed, seats are not filled, and the published roster is not changed.</p>
      {error && <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-900">{error}</p>}
      {confirmation && <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-900">{confirmation}</p>}
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" onClick={() => { void save() }}>Save process</Button>
        <Button onClick={cancel}>Cancel</Button>
      </div>
    </div>
  )
}
