import { NextRequest, NextResponse } from 'next/server'
import { Pool } from 'pg'
import { requireBuddyUser } from '@/lib/server/auth'
import { canWriteMetrics } from '@/lib/traceReview'

const pool = new Pool({ connectionString: process.env.POSTGRES_PRISMA_URL ?? process.env.POSTGRES_URL })

export async function GET(request: NextRequest) {
  const user = await requireBuddyUser(request)
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { rows } = await pool.query(
    `select id, trace_event_id, metrics, created_at
     from buddy_eval_reports
     where owner_id = $1
     order by created_at desc
     limit 50`,
    [user.id],
  )
  return NextResponse.json(rows.map((row) => ({
    id: row.id,
    traceEventId: row.trace_event_id,
    metrics: row.metrics,
    createdAt: row.created_at,
  })))
}

export async function POST(request: NextRequest) {
  const user = await requireBuddyUser(request)
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json().catch(() => null)
  const traceEventId = typeof body?.traceEventId === 'string' ? body.traceEventId : ''
  if (!traceEventId) return NextResponse.json({ error: 'traceEventId is required.' }, { status: 400 })

  const { rows: eventRows } = await pool.query(
    'select 1 from buddy_task_events where id = $1 and owner_id = $2',
    [traceEventId, user.id],
  )
  if (!eventRows[0]) return NextResponse.json({ error: 'Trace not found.' }, { status: 404 })

  const { rows: reviewRows } = await pool.query(
    'select annotation from buddy_trace_reviews where trace_event_id = $1 and owner_id = $2',
    [traceEventId, user.id],
  )
  const annotation = reviewRows[0]?.annotation
  if (!canWriteMetrics(annotation)) {
    return NextResponse.json({ error: 'Trace must be annotated before eval metrics are written.' }, { status: 409 })
  }

  const metrics = body?.metrics && typeof body.metrics === 'object' ? body.metrics : {}
  const { rows } = await pool.query(
    `insert into buddy_eval_reports (owner_id, trace_event_id, metrics)
     values ($1, $2, $3::jsonb)
     on conflict (owner_id, trace_event_id)
     do update set metrics = excluded.metrics
     returning id, trace_event_id, metrics, created_at`,
    [user.id, traceEventId, JSON.stringify(metrics)],
  )
  if (!rows[0]) return NextResponse.json({ error: 'Eval report could not be written.' }, { status: 500 })
  return NextResponse.json(rows[0], { status: 201 })
}