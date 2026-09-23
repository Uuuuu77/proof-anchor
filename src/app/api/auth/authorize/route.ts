import { NextResponse } from 'next/server'

export async function GET(request: Request) {
  const authorization = request.headers.get('authorization')
  if (!authorization?.startsWith('Bearer ')) {
    return NextResponse.json({ authorized: false }, { status: 401 })
  }

  const token = authorization.slice('Bearer '.length)
  const response = await fetch(`${process.env.SUPABASE_URL}/auth/v1/user`, {
    headers: {
      apikey: process.env.SUPABASE_PUBLISHABLE_KEY ?? process.env.SUPABASE_ANON_KEY ?? '',
      Authorization: `Bearer ${token}`,
    },
    cache: 'no-store',
  })

  if (!response.ok) return NextResponse.json({ authorized: false }, { status: 401 })
  const user = await response.json()
  const allowedEmail = process.env.BUDDY_ALLOWED_EMAIL?.trim().toLowerCase()
  const authorized = Boolean(allowedEmail && user.email?.toLowerCase() === allowedEmail)

  return NextResponse.json({ authorized }, { status: authorized ? 200 : 403 })
}
