import type { LucideIcon } from 'lucide-react'

const iconTones = {
  blue: 'bg-sky-50 text-sky-700',
  green: 'bg-emerald-50 text-emerald-700',
  amber: 'bg-amber-50 text-amber-700',
  rose: 'bg-rose-50 text-rose-700',
  navy: 'bg-slate-100 text-navy-800',
} as const

type Tone = keyof typeof iconTones

export function StatCard({
  label,
  value,
  hint,
  icon: Icon,
  tone = 'blue',
  valueClassName = '',
  title,
  onClick,
}: {
  label: string
  value: string
  hint: string
  icon: LucideIcon
  tone?: Tone
  valueClassName?: string
  title?: string
  onClick?: () => void
}) {
  const className = `w-full rounded-xl border border-line bg-white p-4 text-left shadow-sm ${onClick ? 'cursor-pointer hover:border-slate-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent' : ''}`
  const content = (
    <>
      <div className="flex items-start justify-between gap-3">
        <p className="text-sm text-muted">{label}</p>
        <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg ${iconTones[tone]}`}>
          <Icon size={18} />
        </span>
      </div>
      <p className={`mt-3 text-3xl font-semibold tracking-tight tabular-nums ${valueClassName || 'text-ink'}`}>{value}</p>
      <p className="mt-1 text-xs text-muted">{hint}</p>
    </>
  )

  if (onClick) {
    return (
      <button type="button" onClick={onClick} className={className} title={title}>
        {content}
      </button>
    )
  }

  return <div className={className} title={title}>{content}</div>
}
