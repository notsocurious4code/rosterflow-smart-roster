import type { PageId } from '../types.ts'
import { NAV_ITEMS } from '../lib/navigation.ts'

export function Sidebar({
  page,
  onNavigate,
  openConflicts,
  organisation,
  mobileOpen,
  userEmail,
  onSignOut,
}: {
  page: PageId
  onNavigate: (page: PageId) => void
  openConflicts: number
  organisation: string
  mobileOpen: boolean
  userEmail: string
  onSignOut: () => void
}) {
  return (
    <aside
      className={`fixed inset-y-0 left-0 z-40 flex h-screen w-64 flex-col bg-navy-950 text-slate-300 transition-transform duration-150 lg:translate-x-0 ${mobileOpen ? 'translate-x-0' : '-translate-x-full'}`}
      aria-label="Sidebar"
    >
      <div className="flex items-center gap-3 px-5 py-5">
        <div className="grid h-9 w-9 place-items-center rounded-lg bg-accent text-sm font-semibold text-white">
          RF
        </div>
        <div className="min-w-0">
          <p className="text-sm font-semibold tracking-tight text-white">RosterFlow</p>
          <p className="truncate text-xs text-slate-400" title={organisation}>
            {organisation}
          </p>
        </div>
      </div>

      <nav className="flex-1 space-y-1 px-3" aria-label="Primary">
        {NAV_ITEMS.map(item => {
          const active = item.id === page
          const Icon = item.icon
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate(item.id)}
              aria-current={active ? 'page' : undefined}
              className={`flex w-full cursor-pointer items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${active ? 'bg-navy-800 font-medium text-white' : 'hover:bg-white/5 hover:text-white'}`}
            >
              <Icon size={18} />
              <span className="truncate">{item.label}</span>
              {item.id === 'conflicts' && openConflicts > 0 && (
                <span className="ml-auto rounded-full bg-rose-500 px-1.5 py-0.5 text-[11px] font-semibold text-white tabular-nums">
                  {openConflicts}
                </span>
              )}
            </button>
          )
        })}
      </nav>

      <div className="border-t border-white/10 px-4 py-4">
        <div className="flex items-center gap-3">
          <div className="grid h-9 w-9 place-items-center rounded-full bg-navy-700 text-xs font-semibold text-white">
            {initials(userEmail)}
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm font-medium text-white" title={userEmail}>{userEmail}</p>
            <button type="button" className="cursor-pointer text-xs text-slate-400 hover:text-white" onClick={onSignOut}>
              Sign out
            </button>
          </div>
        </div>
      </div>
    </aside>
  )
}

function initials(email: string): string {
  const local = email.split('@')[0] ?? email
  const parts = local.split(/[._-]+/).filter(Boolean)
  if (parts.length >= 2) return `${parts[0]![0] ?? ''}${parts[1]![0] ?? ''}`.toUpperCase()
  return local.slice(0, 2).toUpperCase() || 'RF'
}
