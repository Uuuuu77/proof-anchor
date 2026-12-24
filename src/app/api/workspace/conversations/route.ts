import { NextRequest, NextResponse } from 'next/server'
import { Pool } from 'pg'
import { requireBuddyUser } from '@/lib/server/auth'

const pool = new Pool({ connectionString: process.env.POSTGRES_PRISMA_URL ?? process.env.POSTGRES_URL })

export async function GET(request: NextRequest) {
  const user = await requireBuddyUser(request)
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  try {
    const { rows } = await pool.query(
      'select id, title, created_at from buddy_conversations where owner_id = $1 order by created_at desc',
      [user.id],
    )
    return NextResponse.json(rows)
  } catch {
    return NextResponse.json({ error: 'Conversations could not be loaded.' }, { status: 500 })
  }
}
