import { createUserSupabase, createUserSupabaseFromToken, getBearerToken, type DbClient } from '../db/index.ts'

export type Owner = {
  userId: string
  email: string | null
  supabase: DbClient
}

export type OwnerAuthFailure = {
  ok: false
  status: number
  code: string
  error: string
  nextStep: string
}

export type OwnerAuth = { ok: true; owner: Owner } | OwnerAuthFailure

function signedOut(): OwnerAuthFailure {
  return {
    ok: false,
    status: 401,
    code: 'signed_out',
    error: 'You are signed out.',
    nextStep: 'Sign in with Google again.',
  }
}

function databaseDown(error = 'Buddy cannot reach its database right now.'): OwnerAuthFailure {
  return {
    ok: false,
    status: 503,
    code: 'database_down',
    error,
    nextStep: 'Try again in a moment.',
  }
}

async function resolveSession(): Promise<{ supabase: DbClient; userId: string; email: string | null } | null> {
  // Normal browser path: the session cookies written by /auth/callback.
  try {
    const supabase = await createUserSupabase()
    const { data, error } = await supabase.auth.getUser()
    if (!error && data?.user?.id) {
      return {
        supabase,
        userId: data.user.id,
        email: typeof data.user.email === 'string' ? data.user.email : null,
      }
    }
  } catch {
    // Fall through to the bearer-token path.
  }

  // Token path for smoke tests and scripts. The token belongs to the caller.
  const token = await getBearerToken()
  if (!token) return null
  try {
    const supabase = await createUserSupabaseFromToken(token)
    const { data, error } = await supabase.auth.getUser(token)
    if (!error && data?.user?.id) {
      return {
        supabase,
        userId: data.user.id,
        email: typeof data.user.email === 'string' ? data.user.email : null,
      }
    }
  } catch {
    return null
  }
  return null
}

// The only owner gate. A valid Supabase session AND a row in
// buddy_workspace_members for that user id are both required. The membership
// check uses the security-definer helper, keyed by auth.uid().
export async function requireOwner(): Promise<OwnerAuth> {
  let session: Awaited<ReturnType<typeof resolveSession>>
  try {
    session = await resolveSession()
  } catch {
    return databaseDown()
  }
  if (!session) return signedOut()

  try {
    const { data, error } = await session.supabase.rpc('is_buddy_workspace_member')
    if (error) return databaseDown()
    if (data !== true) {
      return {
        ok: false,
        status: 403,
        code: 'not_authorized',
        error: 'This account is not on the Buddy workspace member list.',
        nextStep: 'Sign out and sign in with the approved Google account.',
      }
    }
  } catch {
    return databaseDown()
  }

  return {
    ok: true,
    owner: { userId: session.userId, email: session.email, supabase: session.supabase },
  }
}

// Same-origin check for state-changing requests. A missing Origin is allowed so
// server-to-server scripts and curl can call the API with a session cookie or
// bearer token.
export function isSameOrigin(request: Request): boolean {
  const origin = request.headers.get('origin')
  if (!origin) return true
  const host = request.headers.get('host') ?? request.headers.get('x-forwarded-host')
  if (!host) return false
  try {
    return new URL(origin).host.toLowerCase() === host.toLowerCase()
  } catch {
    return false
  }
}
