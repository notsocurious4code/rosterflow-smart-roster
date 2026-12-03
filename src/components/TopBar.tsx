import { Menu } from 'lucide-react'
import { format } from 'date-fns'
import { APP_TODAY } from '../lib/dates.ts'
import { PAGE_META } from '../lib/navigation.ts'
import type { PageId } from '../types.ts'
import { Badge } from './Badge.tsx'
import { Button } from './Button.tsx'

export function TopBar({
  page,
  site,
  timezone,
  userEmail,
  onSignOut,
  onMenu,
}: {
  page: PageId
  site: string
  timezone: string
  userEmail: string
  onSignOut: () => void
  onMenu: () => void
}) {
  return (
    <header className="sticky top-0 z-20 flex h-14 items-center gap-3 border-b border-line bg-white/95 px-4 backdrop-blur sm:px-6">
      <button
        type="button"
        className="grid h-9 w-9 cursor-pointer place-items-center rounded-lg text-ink hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent lg:hidden"
        onClick={onMenu}
        aria-label="Open navigation"
      >
        <Menu size={18} />
      </button>
      <p className="min-w-0 truncate text-sm text-muted">
        <span className="font-medium text-ink">RosterFlow</span>
        <span className="px-1.5 text-slate-300">/</span>
        {PAGE_META[page].title}
      </p>
      <div className="ml-auto flex items-center gap-2 sm:gap-3">
        <Badge>Shared database</Badge>
        <p className="hidden text-sm text-muted md:block">
          {site} · {timezone} · {format(APP_TODAY, 'EEE d MMM')}
        </p>
        <Button variant="ghost" className="hidden sm:inline-flex" onClick={onSignOut} title={userEmail}>
          Sign out
        </Button>
      </div>
    </header>
  )
}
