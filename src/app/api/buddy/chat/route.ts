import { NextRequest, NextResponse } from 'next/server'
import { requireBuddyUser } from '@/lib/server/auth'

export async function POST(request: NextRequest) {
  const user = await requireBuddyUser(request)
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const body = await request.json()
  const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : ''
  if (!prompt || prompt.length > 12000) return NextResponse.json({ error: 'Prompt must be between 1 and 12,000 characters.' }, { status: 400 })
  const provider = body.provider === 'google' ? 'google' : 'groq'
  const response = await fetch(`${process.env.SUPABASE_URL}/functions/v1/buddy-chat`, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: process.env.SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_ANON_KEY || '', Authorization: `Bearer ${user.accessToken}` }, body: JSON.stringify({ prompt, provider }), cache: 'no-store' })
  const result = await response.json()
  if (result.paused) return NextResponse.json({ error: result.error || 'Buddy is paused.', paused: true }, { status: 503 })
  if (result.budget_exceeded) return NextResponse.json({ error: result.error || 'Daily model budget reached.', budget_exceeded: true }, { status: 429 })
  if (!response.ok || result.error) return NextResponse.json({ error: result.error || 'Buddy could not answer.' }, { status: 502 })
  return NextResponse.json(result)
}
