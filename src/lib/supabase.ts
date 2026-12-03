import { createClient, type SupabaseClient } from '@supabase/supabase-js'

export type SupabaseConfig = {
  url: string
  publishableKey: string
}

const MISSING_CONFIG =
  'RosterFlow needs VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in a .env.local file. Create a Supabase project, copy the Project URL and the publishable (anon) key from Settings → API, save .env.local, then restart npm run dev. Never put the database password or the service-role/secret key in frontend code.'

const SECRET_KEY =
  'The service-role or secret key must not be used in the frontend. Use the publishable (anon) key from Settings → API.'

export function readSupabaseConfig(): { ok: true; config: SupabaseConfig } | { ok: false; message: string } {
  const url = import.meta.env.VITE_SUPABASE_URL?.trim() ?? ''
  const publishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim() ?? ''
  if (!url || !publishableKey) return { ok: false, message: MISSING_CONFIG }
  if (looksLikeSecretKey(publishableKey)) return { ok: false, message: SECRET_KEY }
  return { ok: true, config: { url, publishableKey } }
}

export function looksLikeSecretKey(key: string): boolean {
  const value = key.toLowerCase()
  return value.includes('service_role') || value.includes('service-role') || value.startsWith('sb_secret_')
}

export function createRosterflowClient(config: SupabaseConfig): SupabaseClient {
  return createClient(config.url, config.publishableKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  })
}

let cached: { token: string; client: SupabaseClient } | null = null

export function getRosterflowClient(config: SupabaseConfig): SupabaseClient {
  const token = `${config.url}\0${config.publishableKey}`
  if (cached?.token === token) return cached.client
  cached = { token, client: createRosterflowClient(config) }
  return cached.client
}

export function requireSupabaseConfig(): SupabaseConfig {
  const result = readSupabaseConfig()
  if (!result.ok) throw new Error(result.message)
  return result.config
}
