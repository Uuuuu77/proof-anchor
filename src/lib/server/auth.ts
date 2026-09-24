import { NextRequest } from 'next/server'

type AuthorizedUser = { id: string; email: string; accessToken: string }

function bearerToken(request: NextRequest) {
  return request.headers.get('authorization')?.replace(/^Bearer\s+/i, '').trim() || request.cookies.get('buddy_access_token')?.value
}

export function isAllowlistedEmail(email: unknown, allowedEmail = process.env.BUDDY_ALLOWED_EMAIL) {
  return typeof email === 'string' && Boolean(allowedEmail) && email.trim().toLowerCase() === allowedEmail.trim().toLowerCase()
}

export async function requireBuddyUser(request: NextRequest): Promise<AuthorizedUser | null> {
  const token = bearerToken(request)
  const url = process.env.SUPABASE_URL
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!token || !url || !serviceRoleKey || !process.env.BUDDY_ALLOWED_EMAIL) return null

  const response = await fetch(`${url}/auth/v1/user`, {
    headers: { apikey: serviceRoleKey, Authorization: `Bearer ${token}` },
    cache: 'no-store',
  })
  if (!response.ok) return null
  const user = await response.json() as { id?: unknown; email?: unknown }
  if (typeof user.id !== 'string' || !isAllowlistedEmail(user.email)) return null
  return { id: user.id, email: user.email.trim().toLowerCase(), accessToken: token }
}
