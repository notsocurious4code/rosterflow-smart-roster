import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import type { PageId } from '../types.ts'
import { Sidebar } from './Sidebar.tsx'
import { TopBar } from './TopBar.tsx'

export function AppShell({
  page,
  onNavigate,
  openConflicts,
  organisation,
  site,
  timezone,
  userEmail,
  onSignOut,
  children,
}: {
  page: PageId
  onNavigate: (page: PageId) => void
  openConflicts: number
  organisation: string
  site: string
  timezone: string
  userEmail: string
  onSignOut: () => void
  children: ReactNode
}) {
  const [mobileOpen, setMobileOpen] = useState(false)

  useEffect(() => {
    if (!mobileOpen) return
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') setMobileOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [mobileOpen])

  function navigate(next: PageId) {
    onNavigate(next)
    setMobileOpen(false)
  }

  return (
    <div className="min-h-screen bg-canvas text-ink">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:top-3 focus:left-3 focus:z-50 focus:rounded-lg focus:bg-white focus:px-3 focus:py-2 focus:shadow"
      >
        Skip to content
      </a>
      {mobileOpen && (
        <button
          type="button"
          aria-label="Close navigation"
          className="fixed inset-0 z-30 bg-navy-950/60 lg:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}
      <Sidebar
        page={page}
        onNavigate={navigate}
        openConflicts={openConflicts}
        organisation={organisation}
        mobileOpen={mobileOpen}
        userEmail={userEmail}
        onSignOut={onSignOut}
      />
      <div className="min-w-0 lg:pl-64">
        <TopBar page={page} site={site} timezone={timezone} userEmail={userEmail} onSignOut={onSignOut} onMenu={() => setMobileOpen(true)} />
        <main id="main" className="px-4 py-6 sm:px-6 lg:px-8">
          {children}
        </main>
      </div>
    </div>
  )
}
