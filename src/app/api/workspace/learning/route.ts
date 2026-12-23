import { NextRequest, NextResponse } from 'next/server'
import { requireBuddyUser } from '@/lib/server/auth'
import { runLearningPost } from '@/lib/learning'

export async function POST(request: NextRequest) {
  const user = await requireBuddyUser(request)
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json().catch(() => null)
  const updated = typeof body?.updated === 'string' && body.updated.trim()
    ? body.updated.trim()
    : new Date().toISOString().slice(0, 10)

  const result = runLearningPost({ runs: body?.runs, updated })
  return NextResponse.json(result.body, { status: result.status })
}