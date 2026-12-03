import { Search } from 'lucide-react'
import { inputClass } from '../lib/styles.ts'

export function SearchField({
  label,
  value,
  onChange,
  placeholder,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  placeholder: string
}) {
  return (
    <label className="block min-w-0 flex-1 text-sm">
      <span className="mb-1 block text-xs font-medium text-muted">{label}</span>
      <span className="relative block">
        <Search className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted" size={16} />
        <input
          className={`${inputClass} pl-9`}
          value={value}
          onChange={event => onChange(event.target.value)}
          placeholder={placeholder}
        />
      </span>
    </label>
  )
}
