import { NextRequest, NextResponse } from 'next/server'
const skills = {
  'claims-audit': 'Audit the following project claims for unsupported or vague statements and return a concise table with claim, risk, and suggested proof.',
  'daily-brief': 'Create a focused daily brief for John covering CoinByte, Mbote Foundation, Portfolio, and Buddy. Give three priorities and one thing to ignore.',
  'research-brief': 'Create a research brief for the active project. State the decision, known context, open questions, and recommended next action.',
} as const

export async function POST(request: NextRequest) {
  const token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '')
  if (!token) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const auth = await fetch(`${process.env.SUPABASE_URL}/auth/v1/user`, { headers: { apikey: process.env.SUPABASE_SERVICE_ROLE_KEY!, Authorization: `Bearer ${token}` } })
  const user = auth.ok ? await auth.json() : null
  if (!user?.email || user.email.toLowerCase() !== process.env.BUDDY_ALLOWED_EMAIL?.toLowerCase()) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const body = await request.json()
  const skill = body.skill as keyof typeof skills
  if (!skills[skill]) return NextResponse.json({ error: 'Unknown skill.' }, { status: 400 })
  const response = await fetch(`${process.env.SUPABASE_URL}/functions/v1/buddy-chat`, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: process.env.SUPABASE_PUBLISHABLE_KEY ?? process.env.SUPABASE_ANON_KEY ?? '', Authorization: `Bearer ${token}` }, body: JSON.stringify({ prompt: `${skills[skill]}\nActive project: ${body.project || 'Buddy'}.` }) })
  const result = await response.json()
  if (!response.ok || result.error) return NextResponse.json({ error: result.error || 'Skill failed.' }, { status: 502 })
  return NextResponse.json({ skill, result: result.text, model: result.model })
}
