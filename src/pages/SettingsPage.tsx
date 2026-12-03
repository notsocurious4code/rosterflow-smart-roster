import { useState } from 'react'
import { Button } from '../components/Button.tsx'
import { Card } from '../components/Card.tsx'
import { PageHeader } from '../components/PageHeader.tsx'
import { PAGE_META } from '../lib/navigation.ts'
import { inputClass } from '../lib/styles.ts'
import type { SaveResult } from '../lib/catalog.ts'
import type { Settings, ShiftCode } from '../types.ts'

const timezones = ['Asia/Kolkata', 'Europe/London', 'America/New_York', 'Australia/Sydney']
const shiftCodes = ['M', 'A', 'N'] as const satisfies readonly ShiftCode[]

export function SettingsPage({
  settings,
  onSave,
}: {
  settings: Settings
  onSave: (settings: Settings) => Promise<SaveResult>
}) {
  const [draft, setDraft] = useState(settings)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  function patch(partial: Partial<Settings>) {
    setDraft(current => ({ ...current, ...partial }))
    setMessage(null)
    setError(null)
  }

  function updateShift(code: (typeof shiftCodes)[number], field: 'label' | 'start' | 'end', value: string) {
    setDraft(current => ({
      ...current,
      shifts: {
        ...current.shifts,
        [code]: { ...current.shifts[code], [field]: value },
      },
    }))
    setMessage(null)
    setError(null)
  }

  async function save() {
    const organisation = draft.organisation.trim()
    const site = draft.site.trim()
    if (!organisation || !site) {
      setError('Organisation and site are required.')
      setMessage(null)
      return
    }
    for (const code of shiftCodes) {
      const window = draft.shifts[code]
      if (!window.label.trim() || !window.start || !window.end) {
        setError('Each shift needs a label, start, and end.')
        setMessage(null)
        return
      }
    }
    const result = await onSave({
      ...draft,
      organisation,
      site,
      minRestHours: clamp(draft.minRestHours, 0, 24),
      maxConsecutiveDays: clamp(draft.maxConsecutiveDays, 1, 14),
      shifts: {
        M: cleanShift(draft.shifts.M),
        A: cleanShift(draft.shifts.A),
        N: cleanShift(draft.shifts.N),
      },
    })
    if (!result.saved) {
      setError(result.message)
      setMessage(null)
      return
    }
    setError(null)
    setMessage(result.message)
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={PAGE_META.settings.title}
        description={PAGE_META.settings.description}
        actions={
          <Button variant="primary" onClick={() => { void save() }}>
            Save changes
          </Button>
        }
      />
      {message && <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{message}</p>}
      {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-800">{error}</p>}

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Card title="Workspace" description="Shown in the sidebar and the top bar.">
          <div className="space-y-4">
            <Field label="Organisation" value={draft.organisation} onChange={value => patch({ organisation: value })} />
            <Field label="Site" value={draft.site} onChange={value => patch({ site: value })} />
            <label className="block text-sm">
              <span className="mb-1 block text-xs font-medium text-muted">Timezone</span>
              <select className={inputClass} value={draft.timezone} onChange={event => patch({ timezone: event.target.value })}>
                {timezones.map(zone => (
                  <option key={zone} value={zone}>
                    {zone}
                  </option>
                ))}
              </select>
            </label>
            <p className="text-xs text-muted">The dashboard shows the first seven days of the published month.</p>
          </div>
        </Card>

        <Card title="Shift windows" description="Saved for the next Generate roster. The published roster keeps the windows it was built with.">
          <div className="space-y-4">
            {shiftCodes.map(code => (
              <div key={code} className="grid grid-cols-1 items-end gap-2 sm:grid-cols-[4rem_minmax(0,1fr)_7rem_7rem]">
                <p className="pb-2 text-sm font-semibold text-ink">{code}</p>
                <Field label="Label" value={draft.shifts[code].label} onChange={value => updateShift(code, 'label', value)} />
                <Field label="Start" type="time" value={draft.shifts[code].start} onChange={value => updateShift(code, 'start', value)} />
                <Field label="End" type="time" value={draft.shifts[code].end} onChange={value => updateShift(code, 'end', value)} />
              </div>
            ))}
          </div>
        </Card>

        <Card title="Roster rules" description="Used the next time you generate. The Conflicts page shows the rules stored with the published roster.">
          <div className="grid gap-4 sm:grid-cols-2">
            <NumberField
              label="Minimum rest (hours)"
              value={draft.minRestHours}
              min={0}
              max={24}
              onChange={value => patch({ minRestHours: value })}
            />
            <NumberField
              label="Max consecutive days"
              value={draft.maxConsecutiveDays}
              min={1}
              max={14}
              onChange={value => patch({ maxConsecutiveDays: value })}
            />
          </div>
        </Card>

        <Card title="Notifications" description="Stored with the workspace profile for this session.">
          <div className="space-y-3">
            <Toggle
              label="Conflict alerts"
              checked={draft.notifyConflicts}
              onChange={value => patch({ notifyConflicts: value })}
            />
            <Toggle
              label="Coverage alerts"
              checked={draft.notifyCoverage}
              onChange={value => patch({ notifyCoverage: value })}
            />
          </div>
        </Card>
      </div>
    </div>
  )
}

function clamp(value: number, min: number, max: number): number {
  if (Number.isNaN(value)) return min
  return Math.min(max, Math.max(min, value))
}

function cleanShift(window: Settings['shifts']['M']): Settings['shifts']['M'] {
  return { label: window.label.trim(), start: window.start, end: window.end }
}

function Field({
  label,
  value,
  onChange,
  type = 'text',
}: {
  label: string
  value: string
  onChange: (value: string) => void
  type?: 'text' | 'time'
}) {
  return (
    <label className="block text-sm">
      <span className="mb-1 block text-xs font-medium text-muted">{label}</span>
      <input className={inputClass} type={type} value={value} onChange={event => onChange(event.target.value)} />
    </label>
  )
}

function NumberField({
  label,
  value,
  min,
  max,
  onChange,
}: {
  label: string
  value: number
  min: number
  max: number
  onChange: (value: number) => void
}) {
  return (
    <label className="block text-sm">
      <span className="mb-1 block text-xs font-medium text-muted">{label}</span>
      <input
        className={inputClass}
        type="number"
        min={min}
        max={max}
        value={value}
        onChange={event => onChange(Number(event.target.value))}
      />
    </label>
  )
}

function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (value: boolean) => void }) {
  return (
    <button
      type="button"
      aria-pressed={checked}
      onClick={() => onChange(!checked)}
      className="flex w-full cursor-pointer items-center justify-between rounded-lg border border-line px-3 py-2 text-left text-sm"
    >
      <span className="text-ink">{label}</span>
      <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${checked ? 'bg-emerald-50 text-emerald-800' : 'bg-slate-100 text-muted'}`}>
        {checked ? 'On' : 'Off'}
      </span>
    </button>
  )
}
