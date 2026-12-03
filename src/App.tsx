import { useEffect, useMemo, useState } from 'react'
import type { Session, SupabaseClient } from '@supabase/supabase-js'
import { WorkspaceApp } from './WorkspaceApp.tsx'
import { createSupabaseStore, explainDatabaseError } from './lib/dataStore.ts'
import { loadOrInitializeWorkspace } from './lib/database.ts'
import type { Workspace } from './lib/database.ts'
import { generatedRoster } from './lib/rosterBuild.ts'
import { getRosterflowClient, readSupabaseConfig } from './lib/supabase.ts'
import { ROSTER_MONTH } from './lib/dates.ts'
import { SignInPage } from './pages/SignInPage.tsx'
import { RetryButton, SetupScreen } from './pages/SetupScreen.tsx'

export default function App() {
  const config = readSupabaseConfig()
  if (!config.ok) {
    return <SetupScreen title="Database configuration missing" message={config.message} />
  }
  return <SessionApp url={config.config.url} publishableKey={config.config.publishableKey} />
}

function SessionApp({ url, publishableKey }: { url: string; publishableKey: string }) {
  const client = useMemo(() => getRosterflowClient({ url, publishableKey }), [url, publishableKey])
  const [session, setSession] = useState<Session | null | undefined>(undefined)

  useEffect(() => {
    let active = true
    void client.auth.getSession().then(({ data, error }) => {
      if (!active) return
      if (error) {
        setSession(null)
        return
      }
      setSession(data.session)
    })
    const { data } = client.auth.onAuthStateChange((_event, next) => {
      setSession(next)
    })
    return () => {
      active = false
      data.subscription.unsubscribe()
    }
  }, [client])

  if (session === undefined) {
    return <SetupScreen title="Signing in" message="Checking the current session…" />
  }

  if (!session) {
    return (
      <SignInPage
        onSignIn={async (email, password) => {
          const { error } = await client.auth.signInWithPassword({ email, password })
          if (error) return { ok: false, message: error.message }
          return { ok: true }
        }}
      />
    )
  }

  return (
    <WorkspaceLoader
      client={client}
      email={session.user.email ?? session.user.id}
      onSignOut={() => { void client.auth.signOut() }}
    />
  )
}

function WorkspaceLoader({
  client,
  email,
  onSignOut,
}: {
  client: SupabaseClient
  email: string
  onSignOut: () => void
}) {
  const store = useMemo(() => createSupabaseStore(client), [client])
  const [workspace, setWorkspace] = useState<Workspace | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [token, setToken] = useState(0)

  useEffect(() => {
    let active = true
    setWorkspace(null)
    setError(null)
    void loadOrInitializeWorkspace(store, (catalog, settings) => generatedRoster(ROSTER_MONTH, settings, catalog))
      .then(result => {
        if (!active) return
        if (!result.workspace.published) {
          setError('The database loaded without a published roster, and RosterFlow did not fall back to browser storage.')
          return
        }
        setWorkspace(result.workspace)
      })
      .catch(cause => {
        if (!active) return
        setError(explainDatabaseError(cause))
      })
    return () => {
      active = false
    }
  }, [store, token])

  if (error) {
    return (
      <SetupScreen
        title="Database unavailable"
        message={error}
        action={<RetryButton onClick={() => setToken(value => value + 1)} />}
      />
    )
  }

  if (!workspace || !workspace.published) {
    return <SetupScreen title="Loading RosterFlow" message="Loading the shared catalog and rosters from the database…" />
  }

  return <WorkspaceApp store={store} email={email} onSignOut={onSignOut} initial={workspace} />
}
