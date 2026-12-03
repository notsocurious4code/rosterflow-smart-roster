import { useState } from 'react'
import type { FormEvent } from 'react'
import { Button } from '../components/Button.tsx'
import { Card } from '../components/Card.tsx'
import { inputClass } from '../lib/styles.ts'

export function SignInPage({
  onSignIn,
}: {
  onSignIn: (email: string, password: string) => Promise<{ ok: true } | { ok: false; message: string }>
}) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function submit(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError(null)
    const result = await onSignIn(email.trim(), password)
    setBusy(false)
    if (!result.ok) setError(result.message)
  }

  return (
    <div className="grid min-h-screen place-items-center bg-canvas px-4 py-10 text-ink">
      <Card
        title="Sign in to RosterFlow"
        description="Operational data is stored in the shared Supabase database. An unauthenticated visitor cannot edit employees, assignments, or rosters."
        className="w-full max-w-lg"
      >
        <form className="space-y-4" onSubmit={submit}>
          <label className="block text-sm">
            <span className="mb-1 block text-xs font-medium text-muted">Email</span>
            <input
              className={inputClass}
              type="email"
              autoComplete="username"
              value={email}
              onChange={event => setEmail(event.target.value)}
              required
            />
          </label>
          <label className="block text-sm">
            <span className="mb-1 block text-xs font-medium text-muted">Password</span>
            <input
              className={inputClass}
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={event => setPassword(event.target.value)}
              required
            />
          </label>
          {error && <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-900">{error}</p>}
          <Button variant="primary" type="submit" disabled={busy} className="w-full">
            {busy ? 'Signing in…' : 'Sign in'}
          </Button>
          <p className="text-xs text-muted">
            Create the first user in the Supabase dashboard: Authentication → Users → Add user. Public sign-up is not offered in this app. Disable “Allow new users to sign up” in Authentication → Providers so only people you add can write roster data.
          </p>
        </form>
      </Card>
    </div>
  )
}
