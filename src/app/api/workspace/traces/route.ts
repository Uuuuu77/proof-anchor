import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { isSameOrigin, requireOwner } from '@/server/auth'
import { traceSummary } from '@/lib/traceReview'
import { apiError, authFailureResponse, failureResponse } from '@/server/respond'
import { parseJson, uuidSchema } from '@/server/validate'

const TraceReviewSchema = z.object({
  traceEventId: uuidSchema,
  annotation: z.string().trim().min(1, 'Annotation is required.').max(4000, 'Annotation is too long.'),
})

const LimitSchema = z.coerce.number().int().min(1).max(100)

type ReviewRow = { id: string; annotation: string | null; annotated_at: string | null }
type TraceRow = {
  id: string
  event_type: string
  payload: unknown
  task_id: string | null
  created_at: string
  buddy_trace_reviews?: ReviewRow[] | ReviewRow | null
}

export async function GET(request: NextRequest) {
  const auth = await requireOwner()
  if (auth.ok === false) return authFailureResponse(auth)
  const { owner } = auth

  const parsedLimit = LimitSchema.safeParse(new URL(request.url).searchParams.get('limit') ?? '30')
  const limit = parsedLimit.success ? parsedLimit.data : 30

  try {
    const { data, error } = await owner.supabase
      .from('buddy_task_events')
      .select('id,event_type,payload,task_id,created_at,buddy_trace_reviews!trace_event_id(id,annotation,annotated_at)')
      .eq('owner_id', owner.userId)
      .order('created_at', { ascending: false })
      .limit(limit)
    if (error) return apiError(503, 'database_down', 'Trace events could not be loaded.', 'Try again in a moment.')

    return NextResponse.json(((data ?? []) as TraceRow[]).map((row) => {
      const review = Array.isArray(row.buddy_trace_reviews) ? row.buddy_trace_reviews[0] : row.buddy_trace_reviews
      return {
        id: row.id,
        eventType: row.event_type,
        payload: row.payload,
        taskId: row.task_id,
        createdAt: row.created_at,
        reviewId: review?.id ?? null,
        annotation: review?.annotation ?? '',
        annotatedAt: review?.annotated_at ?? null,
        reviewed: Boolean(review?.annotated_at && review.annotation && review.annotation.trim().length > 0),
        summary: traceSummary(row.payload),
      }
    }))
  } catch {
    return apiError(503, 'database_down', 'Trace events could not be loaded.', 'Try again in a moment.')
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireOwner()
  if (auth.ok === false) return authFailureResponse(auth)
  const { owner } = auth

  if (!isSameOrigin(request)) {
    return apiError(403, 'bad_origin', 'This request came from another site.', 'Use the Buddy app directly.')
  }
  const parsed = await parseJson(request, TraceReviewSchema)
  if (parsed.ok === false) return failureResponse(parsed)
  const { traceEventId, annotation } = parsed.data

  try {
    const owns = await owner.supabase
      .from('buddy_task_events')
      .select('id')
      .eq('id', traceEventId)
      .eq('owner_id', owner.userId)
      .maybeSingle()
    if (owns.error) return apiError(503, 'database_down', 'Trace could not be loaded.', 'Try again in a moment.')
    if (!owns.data) return apiError(404, 'not_found', 'Trace not found.', 'Reload the trace list.')

    const { data, error } = await owner.supabase
      .from('buddy_trace_reviews')
      .upsert(
        { owner_id: owner.userId, trace_event_id: traceEventId, annotation, annotated_at: new Date().toISOString() },
        { onConflict: 'owner_id,trace_event_id' },
      )
      .select('id,trace_event_id,annotation,annotated_at')
      .single()
    if (error || !data) return apiError(503, 'database_down', 'Annotation could not be saved.', 'Try again in a moment.')
    return NextResponse.json(data, { status: 201 })
  } catch {
    return apiError(503, 'database_down', 'Annotation could not be saved.', 'Try again in a moment.')
  }
}
