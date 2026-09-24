import { NextRequest, NextResponse } from 'next/server'

async function authorized(request: NextRequest) {
  const token = request.cookies.get('buddy_access_token')?.value || request.headers.get('authorization')?.replace(/^Bearer\s+/i, '')
  if (!token) return null
  const response = await fetch(`${process.env.SUPABASE_URL}/auth/v1/user`, { headers: { apikey: process.env.SUPABASE_SERVICE_ROLE_KEY!, Authorization: `Bearer ${token}` }, cache: 'no-store' })
  const user = response.ok ? await response.json() : null
  if (!user?.email || user.email.toLowerCase() !== process.env.BUDDY_ALLOWED_EMAIL?.toLowerCase()) return null
  return token
}

export async function POST(request: NextRequest) {
  const token = await authorized(request)
  if (!token) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const body = await request.json()
  const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : ''
  if (!prompt || prompt.length > 12000) return NextResponse.json({ error: 'Prompt is required.' }, { status: 400 })
  const provider = body.provider === 'google' ? 'google' : 'groq'
  const response = await fetch(`${process.env.SUPABASE_URL}/functions/v1/buddy-chat`, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: process.env.SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_ANON_KEY || '', Authorization: `Bearer ${token}` }, body: JSON.stringify({ prompt, provider }), cache: 'no-store' })
  const result = await response.json()
  if (!response.ok || result.error) return NextResponse.json({ error: result.error || 'Buddy could not answer.' }, { status: 502 })
  return NextResponse.json(result)
}
