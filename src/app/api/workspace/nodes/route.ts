import { NextRequest, NextResponse } from 'next/server'
import { Pool } from 'pg'
import { requireBuddyUser } from '@/lib/server/auth'
import { runNodesGet, runNodesPost } from '@/lib/buddyNode'

const pool = new Pool({ connectionString: process.env.POSTGRES_PRISMA_URL ?? process.env.POSTGRES_URL })

export async function GET(request: NextRequest) {
  const user = await requireBuddyUser(request)
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const result = await runNodesGet({
    now: Date.now(),
    load: async () => {
      const { rows } = await pool.query(
        'select id, name, allowlist, last_seen_at from buddy_nodes where owner_id = $1 order by name',
        [user.id],
      )
      return rows
    },
  })
  return NextResponse.json(result.body, { status: result.status })
}

export async function POST(request: NextRequest) {
  const user = await requireBuddyUser(request)
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json().catch(() => null)
  const result = await runNodesPost({
    body,
    now: Date.now(),
    persist: async ({ name, allowlist }) => {
      const { rows } = await pool.query(
        `insert into buddy_nodes (owner_id, name, allowlist, last_seen_at)
         values ($1, $2, $3::jsonb, now())
         on conflict (owner_id, name)
         do update set allowlist = excluded.allowlist, last_seen_at = now()
         returning id, name, allowlist, last_seen_at`,
        [user.id, name, JSON.stringify(allowlist)],
      )
      return rows[0] ?? null
    },
  })
  return NextResponse.json(result.body, { status: result.status })
}
