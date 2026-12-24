import { NextRequest, NextResponse } from 'next/server'
import { Pool } from 'pg'
import { requireBuddyUser } from '@/lib/server/auth'

const pool = new Pool({ connectionString: process.env.POSTGRES_PRISMA_URL ?? process.env.POSTGRES_URL })
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await requireBuddyUser(request)
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  let id: string
  try {
    id = (await params).id
  } catch {
    return NextResponse.json({ error: 'Conversation not found.' }, { status: 404 })
  }
  if (!UUID.test(id)) return NextResponse.json({ error: 'Conversation not found.' }, { status: 404 })

  try {
    const owned = await pool.query('select id from buddy_conversations where id = $1 and owner_id = $2', [id, user.id])
    if (!owned.rowCount) return NextResponse.json({ error: 'Conversation not found.' }, { status: 404 })

    const { rows } = await pool.query(
      'select id, role, content, model_used, created_at from buddy_messages where conversation_id = $1 and owner_id = $2 order by created_at asc',
      [id, user.id],
    )
    return NextResponse.json(rows)
  } catch {
    return NextResponse.json({ error: 'Messages could not be loaded.' }, { status: 500 })
  }
}
