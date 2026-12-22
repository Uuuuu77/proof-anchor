import { NextRequest, NextResponse } from 'next/server'
import { Pool } from 'pg'
import { requireBuddyUser } from '@/lib/server/auth'
import { traceSummary } from '@/lib/traceReview'

const pool = new Pool({ connectionString: process.env.POSTGRES_PRISMA_URL ?? process.env.POSTGRES_URL })

type TraceRow = {
  id: string
  event_type: string
  payload: unknown
  task_id: string | null
  created_at: string
  review_id: string | null
  annotation: string | null
  annotated_at: string | null
}

export async function GET(request: NextRequest) {
  const user = await requireBuddyUser(request)
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const limit = Math.min(Number(new URL(request.url).searchParams.get('limit') ?? '30') || 30, 100)
  const { rows } = await pool.query<TraceRow>(
    `select e.id, e.event_type, e.payload, e.task_id, e.created_at,
            r.id as review_id, r.annotation, r.annotated_at
     from buddy_task_events e
     left join buddy_trace_reviews r
       on r.trace_event_id = e.id and r.owner_id = e.owner_id
     where e.owner_id = $1
     order by e.created_at desc
     limit $2`,
    [user.id, limit],
  )
  return NextResponse.json(rows.map((row) => ({
    id: row.id,
    eventType: row.event_type,
    payload: row.payload,
    taskId: row.task_id,
    createdAt: row.created_at,
    reviewId: row.review_id,
    annotation: row.annotation ?? '',
    annotatedAt: row.annotated_at,
    reviewed: Boolean(row.annotated_at && row.annotation && row.annotation.trim().length > 0),
    summary: traceSummary(row.payload),
  })))
}

export async function POST(request: NextRequest) {
  const user = await requireBuddyUser(request)
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json().catch(() => null)
  const traceEventId = typeof body?.traceEventId === 'string' ? body.traceEventId : ''
  const annotation = typeof body?.annotation === 'string' ? body.annotation.trim().slice(0, 4000) : ''
  if (!traceEventId) return NextResponse.json({ error: 'traceEventId is required.' }, { status: 400 })
  if (!annotation) return NextResponse.json({ error: 'Annotation is required.' }, { status: 400 })

  const { rowCount: owns } = await pool.query(
    'select 1 from buddy_task_events where id = $1 and owner_id = $2',
    [traceEventId, user.id],
  )
  if (!owns) return NextResponse.json({ error: 'Trace not found.' }, { status: 404 })

  const { rows } = await pool.query(
    `insert into buddy_trace_reviews (owner_id, trace_event_id, annotation, annotated_at)
     values ($1, $2, $3, now())
     on conflict (owner_id, trace_event_id)
     do update set annotation = excluded.annotation, annotated_at = now()
     returning id, trace_event_id, annotation, annotated_at`,
    [user.id, traceEventId, annotation],
  )
  if (!rows[0]) return NextResponse.json({ error: 'Annotation could not be saved.' }, { status: 500 })
  return NextResponse.json(rows[0], { status: 201 })
}