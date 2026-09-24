import { NextRequest, NextResponse } from 'next/server'
import { requireBuddyUser } from '@/lib/server/auth'

const skills = {
  'daily-brief': 'Create a concise daily brief: current focus, one risk, and one next action. Ground every point in the provided library context.',
  'claims-audit': 'Audit the active project claims. List supported claims, unsupported claims, and exact evidence needed before publishing.',
  'research-brief': 'Create a research brief with known facts, open questions, and next validation steps. Do not invent sources.',
} as const

export async function POST(request: NextRequest) {
  const user = await requireBuddyUser(request)
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const body = await request.json(); const skill = body.skill as keyof typeof skills
  if (!skills[skill]) return NextResponse.json({ error: 'Unknown skill.' }, { status: 400 })
  const response = await fetch(`${process.env.SUPABASE_URL}/functions/v1/buddy-chat`, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: process.env.SUPABASE_PUBLISHABLE_KEY ?? process.env.SUPABASE_ANON_KEY ?? '', Authorization: `Bearer ${request.headers.get('authorization')}` }, body: JSON.stringify({ prompt: `${skills[skill]}\nActive project: ${typeof body.project === 'string' ? body.project.slice(0, 120) : 'Buddy'}.` }), cache: 'no-store' })
  const result = await response.json()
  if (!response.ok || result.error) return NextResponse.json({ error: result.error || 'Skill failed.' }, { status: 502 })
  return NextResponse.json({ skill, result: result.text, model: result.model })
}
