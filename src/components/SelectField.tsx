import type { ReactNode } from 'react'
import { inputClass } from '../lib/styles.ts'

export function SelectField({
  label,
  value,
  onChange,
  children,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  children: ReactNode
}) {
  return (
    <label className="block text-sm">
      <span className="mb-1 block text-xs font-medium text-muted">{label}</span>
      <select className={inputClass} value={value} onChange={event => onChange(event.target.value)}>
        {children}
      </select>
    </label>
  )
}
