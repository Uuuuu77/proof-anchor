import { NextRequest, NextResponse } from 'next/server'
import { Pool } from 'pg'
import { requireBuddyUser } from '@/lib/server/auth'
import { nodeStatus } from '@/lib/buddyNode'

const pool = new Pool({ connectionString: process.env.POSTGRES_PRISMA_URL ?? process.env.POSTGRES_URL })

export async function GET(request: NextRequest) {
  const user = await requireBuddyUser(request)
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { rows } = await pool.query(
    'select id, name, allowlist, last_seen_at from buddy_nodes where owner_id = $1 order by name',
    [user.id],
  )
  const now = Date.now()
  const nodes = rows.map((row) => ({
    id: row.id,
    name: row.name,
    allowlist: row.allowlist,
    lastSeenAt: row.last_seen_at,
    status: nodeStatus({ lastSeenAt: row.last_seen_at, now }),
  }))
  return NextResponse.json({
    status: nodes.some((node) => node.status === 'online') ? 'online' : 'offline',
    nodes,
  })
}

export async function POST(request: NextRequest) {
  const user = await requireBuddyUser(request)
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json().catch(() => null)
  const name = typeof body?.name === 'string' && body.name.trim() ? body.name.trim().slice(0, 80) : 'home'
  const allowlist = Array.isArray(body?.allowlist)
    ? body.allowlist.filter((item) => typeof item === 'string' && item.trim()).map((item) => item.trim())
    : []

  const { rows } = await pool.query(
    `insert into buddy_nodes (owner_id, name, allowlist, last_seen_at)
     values ($1, $2, $3::jsonb, now())
     on conflict (owner_id, name)
     do update set allowlist = excluded.allowlist, last_seen_at = now()
     returning id, name, allowlist, last_seen_at`,
    [user.id, name, JSON.stringify(allowlist)],
  )
  const row = rows[0]
  return NextResponse.json({
    id: row.id,
    name: row.name,
    allowlist: row.allowlist,
    lastSeenAt: row.last_seen_at,
    status: 'online',
  })
}
