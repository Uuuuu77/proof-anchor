import { createServerClient } from '@supabase/ssr'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { cookies, headers } from 'next/headers'

// One data path: every request-time module uses a Supabase client bound to the
// signed-in user's session, so Postgres RLS applies. No `pg` pool lives in a
// request handler.
export type DbClient = SupabaseClient

function supabaseConfig() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? process.env.SUPABASE_URL
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.SUPABASE_PUBLISHABLE_KEY
  if (!url || !key) throw new Error('Supabase is not configured.')
  return { url, key }
}

export async function createUserSupabase(): Promise<DbClient> {
  const { url, key } = supabaseConfig()
  const cookieStore = await cookies()
  return createServerClient(url, key, {
    cookies: {
      getAll() {
        return cookieStore.getAll()
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, options)
          }
        } catch {
          // Server Components cannot write cookies. The proxy refreshes them.
        }
      },
    },
  })
}

// Smoke tests and scripts can send a user access token as `Authorization:
// Bearer <token>` when no cookie session is present. The token is the caller's
// own Supabase session, sent as the PostgREST Authorization header so RLS still
// runs as that user. No service-role key is involved.
export async function createUserSupabaseFromToken(token: string): Promise<DbClient> {
  const { url, key } = supabaseConfig()
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  })
}

export async function getBearerToken(): Promise<string | null> {
  try {
    const store = await headers()
    const value = store.get('authorization')
    if (!value) return null
    const match = /^Bearer\s+(.+)$/i.exec(value)
    return match?.[1]?.trim() || null
  } catch {
    return null
  }
}
