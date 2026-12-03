import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { Badge } from '../components/Badge.tsx'
import { Button } from '../components/Button.tsx'
import { Card } from '../components/Card.tsx'
import { EmptyState } from '../components/EmptyState.tsx'
import { PageHeader } from '../components/PageHeader.tsx'
import { SearchField } from '../components/SearchField.tsx'
import { SelectField } from '../components/SelectField.tsx'
import { format } from 'date-fns'
import { validateAvailability } from '../lib/availability.ts'
import type { EmployeeAvailability } from '../lib/availability.ts'
import type { Catalog, EmployeeInput, SaveResult } from '../lib/catalog.ts'
import { allocatedProcesses, findCatalogBrand, findCatalogPod, findCatalogProcess, isAllocatedToBrand, nextEmployeeId } from '../lib/catalog.ts'
import { formatLongDate } from '../lib/dates.ts'
import { PAGE_META } from '../lib/navigation.ts'
import { isWorkingShift, shiftLabel } from '../lib/shifts.ts'
import { inputClass, tableCellClass, tableHeadClass } from '../lib/styles.ts'
import type { Assignment, Employee, EmployeeStatus, Settings } from '../types.ts'

const statusTone = {
  active: 'green',
  'on-leave': 'amber',
  training: 'blue',
} as const

const statusLabel: Record<EmployeeStatus, string> = {
  active: 'Active',
  'on-leave': 'On leave',
  training: 'Training',
}

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

export function EmployeesPage({
  catalog,
  assignments,
  rosterMonth,
  settings,
  onSaveAvailability,
  onSaveEmployee,
  onDeleteEmployee,
}: {
  catalog: Catalog
  assignments: Assignment[]
  rosterMonth: Date
  settings: Settings
  onSaveAvailability: (employeeId: string, availability: EmployeeAvailability) => Promise<SaveResult>
  onSaveEmployee: (input: EmployeeInput) => Promise<SaveResult>
  onDeleteEmployee: (employeeId: string) => Promise<SaveResult>
}) {
  const [query, setQuery] = useState('')
  const [brandId, setBrandId] = useState('all')
  const [status, setStatus] = useState<'all' | EmployeeStatus>('all')
  const [selectedId, setSelectedId] = useState<string | null>(catalog.employees[0]?.id ?? null)
  const [adding, setAdding] = useState(false)
  const [feedback, setFeedback] = useState<string | null>(null)
  const detailRef = useRef<HTMLDivElement>(null)
  const needle = query.trim().toLowerCase()

  const visible = catalog.employees
    .filter(employee => {
      if (brandId !== 'all' && !isAllocatedToBrand(catalog, employee.id, brandId)) return false
      if (status !== 'all' && employee.status !== status) return false
      if (!needle) return true
      return `${employee.name} ${employee.id} ${employee.email} ${employee.role}`.toLowerCase().includes(needle)
    })
    .slice()
    .sort((a, b) => a.name.localeCompare(b.name))

  const selected = visible.find(employee => employee.id === selectedId) ?? visible[0] ?? null

  function selectEmployee(id: string) {
    setSelectedId(id)
    setAdding(false)
    requestAnimationFrame(() => {
      detailRef.current?.scrollIntoView({ block: 'nearest' })
    })
  }

  async function handleSave(input: EmployeeInput): Promise<SaveResult> {
    const createdId = input.id ?? nextEmployeeId(catalog.employees)
    const result = await onSaveEmployee(input)
    setFeedback(result.message)
    if (!result.saved) return result
    setAdding(false)
    setSelectedId(createdId)
    return result
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={PAGE_META.employees.title}
        description={`Agents and processors, their allocation, and the ${format(rosterMonth, 'MMMM yyyy')} roster. Add, edit, or remove people here. Weekly off, planned leave, and comp-off stay on the selected person.`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-sm text-muted">{visible.length} of {catalog.employees.length} shown</p>
            <Button variant="primary" onClick={() => { setAdding(true); setFeedback(null) }}>Add employee</Button>
          </div>
        }
      />

      {feedback && (
        <p className={`rounded-lg px-3 py-2 text-sm ${feedback.includes('were not removed') || feedback.includes('is required') || feedback.includes('Choose') ? 'bg-rose-50 text-rose-900' : 'bg-emerald-50 text-emerald-900'}`}>{feedback}</p>
      )}

      {adding && (
        <Card title="Add employee" description="Required fields must be filled. Shared staff need at least one shared process allocation.">
          <EmployeeForm
            catalog={catalog}
            employee={null}
            onSave={handleSave}
            onCancel={() => setAdding(false)}
          />
        </Card>
      )}

      <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_14rem_12rem]">
        <SearchField label="Search" value={query} onChange={setQuery} placeholder="Name, ID, email, or role" />
        <SelectField label="Brand" value={brandId} onChange={setBrandId}>
          <option value="all">All brands</option>
          {catalog.brands.map(brand => (
            <option key={brand.id} value={brand.id}>
              {brand.name}
            </option>
          ))}
        </SelectField>
        <SelectField label="Status" value={status} onChange={value => setStatus(value as 'all' | EmployeeStatus)}>
          <option value="all">All statuses</option>
          <option value="active">Active</option>
          <option value="on-leave">On leave</option>
          <option value="training">Training</option>
        </SelectField>
      </div>

      {visible.length === 0 ? (
        <EmptyState title="No employees match" detail="Try another name, brand, or status." />
      ) : (
        <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_22rem]">
          <Card bodyClassName="p-0">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] border-collapse">
                <thead className="bg-slate-50">
                  <tr>
                    <th className={tableHeadClass}>Employee</th>
                    <th className={tableHeadClass}>Role</th>
                    <th className={tableHeadClass}>Brand</th>
                    <th className={tableHeadClass}>Process</th>
                    <th className={tableHeadClass}>Preference</th>
                    <th className={tableHeadClass}>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map(employee => {
                    const active = employee.id === selected?.id
                    return (
                      <tr
                        key={employee.id}
                        tabIndex={0}
                        aria-selected={active}
                        onClick={() => selectEmployee(employee.id)}
                        onKeyDown={event => {
                          if (event.key === 'Enter' || event.key === ' ') {
                            event.preventDefault()
                            selectEmployee(employee.id)
                          }
                        }}
                        className={`cursor-pointer border-t border-line ${active ? 'bg-sky-50' : 'hover:bg-slate-50'}`}
                      >
                        <td className={tableCellClass}>
                          <span className="block font-medium">{employee.name}</span>
                          <span className="font-mono text-xs text-muted">{employee.id}</span>
                        </td>
                        <td className={tableCellClass}>{employee.role}</td>
                        <td className={tableCellClass}>{employee.dedicated ? findCatalogBrand(catalog, employee.brandId)?.name : 'Shared'}</td>
                        <td className={tableCellClass}>{findCatalogProcess(catalog, employee.processId)?.name}</td>
                        <td className={tableCellClass}>{shiftLabel(employee.shiftPreference, settings)}</td>
                        <td className={tableCellClass}>
                          <Badge tone={statusTone[employee.status]}>{statusLabel[employee.status]}</Badge>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </Card>

          {selected && (
            <div ref={detailRef}>
              <EmployeeDetail
                catalog={catalog}
                employee={selected}
                assignments={assignments}
                rosterMonth={rosterMonth}
                settings={settings}
                onSaveAvailability={onSaveAvailability}
                onSaveEmployee={handleSave}
                onDeleteEmployee={async id => {
                  const result = await onDeleteEmployee(id)
                  setFeedback(result.message)
                  return result
                }}
              />
            </div>
          )}
        </div>
      )}
    </div>
  )
}

function EmployeeDetail({
  catalog,
  employee,
  assignments,
  rosterMonth,
  settings,
  onSaveAvailability,
  onSaveEmployee,
  onDeleteEmployee,
}: {
  catalog: Catalog
  employee: Employee
  assignments: Assignment[]
  rosterMonth: Date
  settings: Settings
  onSaveAvailability: (employeeId: string, availability: EmployeeAvailability) => Promise<SaveResult>
  onSaveEmployee: (input: EmployeeInput) => Promise<SaveResult>
  onDeleteEmployee: (employeeId: string) => Promise<SaveResult>
}) {
  const [editing, setEditing] = useState(false)
  const mine = assignments.filter(item => item.employeeId === employee.id)
  const working = mine.filter(item => isWorkingShift(item.shift)).length
  const leave = mine.filter(item => item.shift === 'L').length
  const off = mine.filter(item => item.shift === 'O').length
  const brand = findCatalogBrand(catalog, employee.brandId)
  const process = findCatalogProcess(catalog, employee.processId)
  const pod = findCatalogPod(catalog, employee.podId)
  const allocations = allocatedProcesses(catalog, employee.id)

  useEffect(() => {
    setEditing(false)
  }, [employee.id])

  return (
    <Card title={employee.name} description={`${employee.id} · ${employee.role}`}>
      {editing ? (
        <EmployeeForm
          catalog={catalog}
          employee={employee}
          onSave={async input => {
            const result = await onSaveEmployee(input)
            if (result.saved) setEditing(false)
            return result
          }}
          onCancel={() => setEditing(false)}
          onDelete={onDeleteEmployee}
        />
      ) : (
        <dl className="space-y-3 text-sm">
          <Detail label="Status">
            <Badge tone={statusTone[employee.status]}>{statusLabel[employee.status]}</Badge>
          </Detail>
          <Detail label="Email">
            <a className="text-accent hover:underline" href={`mailto:${employee.email}`}>
              {employee.email}
            </a>
          </Detail>
          <Detail label="Pod">{pod ? `${pod.name} · Lead ${pod.lead}` : '—'}</Detail>
          <Detail label="Brand">{employee.dedicated ? brand?.name : 'Shared'}</Detail>
          <Detail label="Allocation">{employee.dedicated ? 'Dedicated to this brand' : 'Shared process'}</Detail>
          <Detail label="Process">{process ? `${process.name} · ${process.channel}` : '—'}</Detail>
          <div>
            <dt className="text-xs font-medium text-muted">Process allocations</dt>
            <dd className="mt-0.5 text-ink">
              {allocations.length === 0
                ? 'None'
                : allocations.map(entry => `${findCatalogBrand(catalog, entry.brandId)?.name ?? entry.brandId} ${entry.name}`).join(', ')}
            </dd>
          </div>
          <AvailabilityEditor key={employee.id} employee={employee} onSave={value => onSaveAvailability(employee.id, value)} />
          <Detail label="Preference">{shiftLabel(employee.shiftPreference, settings)}</Detail>
          <Detail label="Hired">{formatLongDate(employee.hiredOn)}</Detail>
          <Detail label={format(rosterMonth, 'MMMM')}>{`${working} working · ${leave} leave · ${off} off`}</Detail>
          <div>
            <dt className="text-xs font-medium text-muted">Skills</dt>
            <dd className="mt-1 flex flex-wrap gap-1.5">
              {employee.skills.map(skill => (
                <Badge key={skill}>{skill}</Badge>
              ))}
            </dd>
          </div>
          {employee.note && <Detail label="Note">{employee.note}</Detail>}
          <Button onClick={() => setEditing(true)}>Edit employee</Button>
        </dl>
      )}
    </Card>
  )
}

export function EmployeeForm({
  catalog,
  employee,
  onSave,
  onCancel,
  onDelete,
}: {
  catalog: Catalog
  employee: Employee | null
  onSave: (input: EmployeeInput) => Promise<SaveResult>
  onCancel: () => void
  onDelete?: (employeeId: string) => Promise<SaveResult>
}) {
  const [name, setName] = useState(employee?.name ?? '')
  const [role, setRole] = useState(employee?.role ?? 'Agent')
  const [email, setEmail] = useState(employee?.email ?? '')
  const [podId, setPodId] = useState(employee?.podId ?? catalog.pods[0]?.id ?? '')
  const [dedicated, setDedicated] = useState(employee?.dedicated ?? true)
  const [brandId, setBrandId] = useState(employee?.brandId || catalog.brands[0]?.id || '')
  const [processId, setProcessId] = useState(employee?.processId ?? '')
  const [allocationIds, setAllocationIds] = useState<string[]>(
    employee ? allocatedProcesses(catalog, employee.id).map(process => process.id) : [],
  )
  const [status, setStatus] = useState<EmployeeStatus>(employee?.status ?? 'active')
  const [shiftPreference, setShiftPreference] = useState<'M' | 'A' | 'N'>(
    employee?.shiftPreference === 'A' || employee?.shiftPreference === 'N' ? employee.shiftPreference : 'M',
  )
  const [hiredOn, setHiredOn] = useState(employee?.hiredOn ?? '2026-01-12')
  const [skills, setSkills] = useState(employee?.skills.join(', ') ?? '')
  const [note, setNote] = useState(employee?.note ?? '')
  const [error, setError] = useState<string | null>(null)
  const [confirmation, setConfirmation] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [saving, setSaving] = useState(false)
  const brandProcesses = catalog.processes.filter(process => process.brandId === brandId)
  const sharedProcesses = catalog.processes.filter(process => process.shared)

  useEffect(() => {
    setName(employee?.name ?? '')
    setRole(employee?.role ?? 'Agent')
    setEmail(employee?.email ?? '')
    setPodId(employee?.podId ?? catalog.pods[0]?.id ?? '')
    setDedicated(employee?.dedicated ?? true)
    setBrandId(employee?.brandId || catalog.brands[0]?.id || '')
    setProcessId(employee?.processId ?? '')
    setAllocationIds(employee ? allocatedProcesses(catalog, employee.id).map(process => process.id) : [])
    setStatus(employee?.status ?? 'active')
    setShiftPreference(employee?.shiftPreference === 'A' || employee?.shiftPreference === 'N' ? employee.shiftPreference : 'M')
    setHiredOn(employee?.hiredOn ?? '2026-01-12')
    setSkills(employee?.skills.join(', ') ?? '')
    setNote(employee?.note ?? '')
    setError(null)
    setConfirmation(null)
    setConfirmDelete(false)
  }, [employee?.id])

  async function save() {
    setSaving(true)
    const result = await onSave({
      id: employee?.id,
      name,
      role,
      email,
      brandId: dedicated ? brandId : '',
      processId: dedicated ? processId : allocationIds[0] ?? '',
      podId,
      dedicated,
      status,
      shiftPreference,
      skills: skills.split(',').map(skill => skill.trim()).filter(Boolean),
      hiredOn,
      weeklyOff: employee?.weeklyOff ?? [0],
      leaveDates: employee?.leaveDates ?? [],
      compOffDates: employee?.compOffDates ?? [],
      note,
      allocationIds: dedicated ? [...new Set([processId, ...allocationIds].filter(Boolean))] : allocationIds,
    })
    setSaving(false)
    if (!result.saved) {
      setError(result.message)
      setConfirmation(null)
      return
    }
    setError(null)
    setConfirmation(result.message)
  }

  async function remove() {
    if (!employee || !onDelete) return
    if (!confirmDelete) {
      setConfirmDelete(true)
      return
    }
    setSaving(true)
    const result = await onDelete(employee.id)
    setSaving(false)
    if (!result.saved) {
      setError(result.message)
      setConfirmation(null)
      setConfirmDelete(false)
      return
    }
    setError(null)
    setConfirmation(result.message)
  }

  return (
    <div className="space-y-3">
      <label className="block text-sm">
        <span className="mb-1 block text-xs font-medium text-muted">Name</span>
        <input className={inputClass} value={name} onChange={event => { setName(event.target.value); setError(null) }} />
      </label>
      <label className="block text-sm">
        <span className="mb-1 block text-xs font-medium text-muted">Role</span>
        <input className={inputClass} value={role} onChange={event => { setRole(event.target.value); setError(null) }} />
      </label>
      <label className="block text-sm">
        <span className="mb-1 block text-xs font-medium text-muted">Email</span>
        <input className={inputClass} value={email} onChange={event => { setEmail(event.target.value); setError(null) }} />
      </label>
      <SelectField label="Pod" value={podId} onChange={setPodId}>
        {catalog.pods.map(pod => (
          <option key={pod.id} value={pod.id}>{pod.name} · {pod.lead}</option>
        ))}
      </SelectField>
      <SelectField label="Status" value={status} onChange={value => setStatus(value as EmployeeStatus)}>
        <option value="active">Active</option>
        <option value="on-leave">On leave</option>
        <option value="training">Training</option>
      </SelectField>
      <SelectField label="Shift preference" value={shiftPreference} onChange={value => setShiftPreference(value as 'M' | 'A' | 'N')}>
        <option value="M">Morning</option>
        <option value="A">Afternoon</option>
        <option value="N">Night</option>
      </SelectField>
      <label className="block text-sm">
        <span className="mb-1 block text-xs font-medium text-muted">Hired on</span>
        <input className={inputClass} type="date" value={hiredOn} onChange={event => setHiredOn(event.target.value)} />
      </label>
      <label className="inline-flex items-center gap-2 text-sm text-ink">
        <input type="checkbox" checked={dedicated} onChange={event => {
          const nextDedicated = event.target.checked
          setDedicated(nextDedicated)
          setAllocationIds(current => nextDedicated
            ? current.filter(id => catalog.processes.some(process => process.id === id && process.brandId === brandId))
            : current.filter(id => catalog.processes.some(process => process.id === id && process.shared)))
          setError(null)
        }} />
        Dedicated to one brand
      </label>
      {dedicated ? (
        <>
          <SelectField label="Brand" value={brandId} onChange={value => { setBrandId(value); setProcessId(''); setAllocationIds([]) }}>
            {catalog.brands.map(brand => (
              <option key={brand.id} value={brand.id}>{brand.name}</option>
            ))}
          </SelectField>
          <SelectField label="Home process" value={processId} onChange={value => {
            setProcessId(value)
            setAllocationIds(current => value && !current.includes(value) ? [...current, value] : current)
          }}>
            <option value="">Choose a process</option>
            {brandProcesses.map(process => (
              <option key={process.id} value={process.id}>{process.name}</option>
            ))}
          </SelectField>
          <fieldset aria-label="Process allocations" className="rounded-lg border border-line px-3 py-2">
            <legend className="px-1 text-xs font-medium text-muted">Process allocations</legend>
            <p className="text-xs text-muted">Every process of this brand. The home process stays selected. Check or clear the others to add or remove extra allocations.</p>
            {brandProcesses.length === 0 ? (
              <p className="mt-2 text-sm text-ink">This brand has no processes.</p>
            ) : (
              <div className="mt-2 space-y-1">
                {brandProcesses.map(process => {
                  const home = process.id === processId
                  const label = `${findCatalogBrand(catalog, process.brandId)?.name ?? ''} ${process.name}`.trim()
                  return (
                    <label key={process.id} className="flex items-center gap-2 text-sm text-ink">
                      <input
                        type="checkbox"
                        checked={home || allocationIds.includes(process.id)}
                        disabled={home}
                        onChange={() => {
                          if (home) return
                          setAllocationIds(current => current.includes(process.id)
                            ? current.filter(id => id !== process.id)
                            : [...current, process.id])
                          setError(null)
                        }}
                      />
                      <span>{label}</span>
                      {home && <span className="text-xs font-medium text-muted">Home process</span>}
                    </label>
                  )
                })}
              </div>
            )}
          </fieldset>
        </>
      ) : (
        <fieldset aria-label="Process allocations" className="rounded-lg border border-line px-3 py-2">
          <legend className="px-1 text-xs font-medium text-muted">Process allocations</legend>
          <p className="text-xs text-muted">Shared processes this person can cover.</p>
          <div className="mt-2 space-y-1">
            {sharedProcesses.map(process => (
              <label key={process.id} className="flex items-center gap-2 text-sm text-ink">
                <input
                  type="checkbox"
                  checked={allocationIds.includes(process.id)}
                  onChange={() => {
                    setAllocationIds(current => current.includes(process.id)
                      ? current.filter(id => id !== process.id)
                      : [...current, process.id])
                    setError(null)
                  }}
                />
                {findCatalogBrand(catalog, process.brandId)?.name} {process.name}
              </label>
            ))}
          </div>
        </fieldset>
      )}
      <label className="block text-sm">
        <span className="mb-1 block text-xs font-medium text-muted">Skills</span>
        <input className={inputClass} value={skills} onChange={event => setSkills(event.target.value)} placeholder="CS, Escalations" />
      </label>
      <label className="block text-sm">
        <span className="mb-1 block text-xs font-medium text-muted">Note</span>
        <input className={inputClass} value={note} onChange={event => setNote(event.target.value)} />
      </label>
      <p className="text-xs text-muted">Saving writes this person to the shared database. A draft is revalidated. Illegal shifts are removed, empty seats are not filled, and the published roster is not changed.</p>
      {error && <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-900">{error}</p>}
      {confirmation && <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-900">{confirmation}</p>}
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" onClick={() => { void save() }} disabled={saving}>{employee ? 'Save employee' : 'Add employee'}</Button>
        <Button onClick={onCancel}>Cancel</Button>
        {employee && onDelete && (
          <Button onClick={() => { void remove() }} disabled={saving}>{confirmDelete ? 'Confirm delete' : 'Delete employee'}</Button>
        )}
      </div>
    </div>
  )
}

function AvailabilityEditor({
  employee,
  onSave,
}: {
  employee: Employee
  onSave: (availability: EmployeeAvailability) => Promise<SaveResult>
}) {
  const [weeklyOff, setWeeklyOff] = useState<number[]>(employee.weeklyOff)
  const [leaveDates, setLeaveDates] = useState<string[]>(employee.leaveDates)
  const [compOffDates, setCompOffDates] = useState<string[]>(employee.compOffDates)
  const [leaveInput, setLeaveInput] = useState('')
  const [compInput, setCompInput] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [confirmation, setConfirmation] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    setWeeklyOff([...employee.weeklyOff])
    setLeaveDates([...employee.leaveDates])
    setCompOffDates([...employee.compOffDates])
    setLeaveInput('')
    setCompInput('')
    setError(null)
    setConfirmation(null)
  }, [employee.id])

  function toggleDay(day: number) {
    setWeeklyOff(current => {
      const next = current.includes(day) ? current.filter(item => item !== day) : [...current, day]
      return next.sort((left, right) => left - right)
    })
    setError(null)
    setConfirmation(null)
  }

  function addDate(kind: 'leave' | 'comp-off') {
    const value = kind === 'leave' ? leaveInput : compInput
    if (!value) {
      setError('Choose a date.')
      setConfirmation(null)
      return
    }
    const next = validateAvailability({
      weeklyOff,
      leaveDates: kind === 'leave' ? [...leaveDates, value] : leaveDates,
      compOffDates: kind === 'comp-off' ? [...compOffDates, value] : compOffDates,
    })
    if (!next.ok) {
      setError(next.message)
      setConfirmation(null)
      return
    }
    setLeaveDates(next.value.leaveDates)
    setCompOffDates(next.value.compOffDates)
    if (kind === 'leave') setLeaveInput('')
    else setCompInput('')
    setError(null)
  }

  async function save() {
    setSaving(true)
    const result = await onSave({ weeklyOff, leaveDates, compOffDates })
    setSaving(false)
    if (!result.saved) {
      setError(result.message)
      setConfirmation(null)
      return
    }
    setError(null)
    setConfirmation(result.message)
  }

  return (
    <div className="space-y-3 border-t border-line pt-3">
      <div>
        <p className="text-xs font-medium text-muted">Weekly off</p>
        <p className="mt-0.5 text-xs text-muted">A weekday this person is never given a working shift.</p>
        <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1">
          {WEEKDAYS.map((label, day) => (
            <label key={label} className="inline-flex items-center gap-1.5 text-sm text-ink">
              <input type="checkbox" checked={weeklyOff.includes(day)} onChange={() => toggleDay(day)} />
              {label}
            </label>
          ))}
        </div>
      </div>
      <DateList
        label="Planned leave"
        help="Approved leave. A working shift on one of these dates is removed when a draft is revalidated."
        dates={leaveDates}
        value={leaveInput}
        onChange={setLeaveInput}
        onAdd={() => addDate('leave')}
        onRemove={date => { setLeaveDates(current => current.filter(item => item !== date)); setError(null); setConfirmation(null) }}
      />
      <DateList
        label="Comp-off"
        help="A day off in place of extra work. It cannot also be planned leave."
        dates={compOffDates}
        value={compInput}
        onChange={setCompInput}
        onAdd={() => addDate('comp-off')}
        onRemove={date => { setCompOffDates(current => current.filter(item => item !== date)); setError(null); setConfirmation(null) }}
      />
      <p className="text-xs text-muted">Saving writes availability to the shared database. A draft is revalidated and illegal shifts are removed. Seats are not filled, and the published roster is not changed.</p>
      {error && <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-900">{error}</p>}
      {confirmation && <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-900">{confirmation}</p>}
      <Button variant="primary" onClick={() => { void save() }} disabled={saving}>Save availability</Button>
    </div>
  )
}

function DateList({
  label,
  help,
  dates,
  value,
  onChange,
  onAdd,
  onRemove,
}: {
  label: string
  help: string
  dates: string[]
  value: string
  onChange: (value: string) => void
  onAdd: () => void
  onRemove: (date: string) => void
}) {
  return (
    <div>
      <p className="text-xs font-medium text-muted">{label}</p>
      <p className="mt-0.5 text-xs text-muted">{help}</p>
      {dates.length === 0 ? <p className="mt-1 text-sm text-ink">None</p> : (
        <ul className="mt-1 space-y-1">
          {dates.map(date => (
            <li key={date} className="flex items-center justify-between gap-2 text-sm text-ink">
              <span>{formatLongDate(date)}</span>
              <Button variant="ghost" onClick={() => onRemove(date)}>Remove</Button>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-2 flex items-center gap-2">
        <input type="date" aria-label={label} className={inputClass} value={value} onChange={event => onChange(event.target.value)} />
        <Button onClick={onAdd}>Add</Button>
      </div>
    </div>
  )
}

function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-xs font-medium text-muted">{label}</dt>
      <dd className="mt-0.5 text-ink">{children || '—'}</dd>
    </div>
  )
}
