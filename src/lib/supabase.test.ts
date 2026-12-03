import { afterEach, describe, expect, it, vi } from 'vitest'
import { looksLikeSecretKey, readSupabaseConfig } from './supabase.ts'

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('supabase configuration', () => {
  it('explains missing URL and publishable key', () => {
    vi.stubEnv('VITE_SUPABASE_URL', '')
    vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', '')
    const result = readSupabaseConfig()
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.message).toMatch(/VITE_SUPABASE_URL/)
    expect(result.message).toMatch(/publishable/)
    expect(result.message).not.toMatch(/service-role key is/)
  })

  it('rejects a service-role key in the frontend', () => {
    vi.stubEnv('VITE_SUPABASE_URL', 'https://example.supabase.co')
    vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', 'eyJ.service_role.secret')
    const result = readSupabaseConfig()
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.message).toMatch(/must not be used in the frontend/)
    expect(looksLikeSecretKey('sb_secret_example')).toBe(true)
    expect(looksLikeSecretKey('sb_publishable_example')).toBe(false)
  })

  it('accepts a project URL and publishable key', () => {
    vi.stubEnv('VITE_SUPABASE_URL', 'https://example.supabase.co')
    vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', 'sb_publishable_example')
    const result = readSupabaseConfig()
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.config.url).toBe('https://example.supabase.co')
    expect(result.config.publishableKey).toBe('sb_publishable_example')
  })
})
