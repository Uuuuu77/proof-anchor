import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { isSameOrigin, requireOwner } from '@/server/auth'
import { runEvalPost } from '@/lib/evalMetrics'
import { apiError, authFailureResponse, failureResponse } from '@/server/respond'
import { parseJson } from '@/server/validate'

const EvalSchema = z.object({
  traceEventId: z.string().optional(),
  metrics: z.record(z.string(), z.unknown()).optional(),
})

export async function GET() {
  const auth = await requireOwner()
  if (auth.ok === false) return authFailureResponse(auth)
  const { owner } = auth
  try {
    const { data, error } = await owner.supabase
      .from('buddy_eval_reports')
      .select('id,trace_event_id,metrics,created_at')
      .eq('owner_id', owner.userId)
      .order('created_at', { ascending: false })
      .limit(50)
    if (error) return apiError(503, 'database_down', 'Eval reports could not be loaded.', 'Try again in a moment.')
    return NextResponse.json((data ?? []).map((row) => ({
      id: row.id,
      traceEventId: row.trace_event_id,
      metrics: row.metrics,
      createdAt: row.created_at,
    })))
  } catch {
    return apiError(503, 'database_down', 'Eval reports could not be loaded.', 'Try again in a moment.')
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireOwner()
  if (auth.ok === false) return authFailureResponse(auth)
  const { owner } = auth

  if (!isSameOrigin(request)) {
    return apiError(403, 'bad_origin', 'This request came from another site.', 'Use the Buddy app directly.')
  }
  const parsed = await parseJson(request, EvalSchema)
  if (parsed.ok === false) return failureResponse(parsed)
  const traceEventId = parsed.data.traceEventId ?? ''
  const metrics = parsed.data.metrics ?? {}

  try {
    const eventRows = traceEventId
      ? await owner.supabase
        .from('buddy_task_events')
        .select('id')
        .eq('id', traceEventId)
        .eq('owner_id', owner.userId)
        .maybeSingle()
      : { data: null, error: null }
    if (eventRows.error) return apiError(503, 'database_down', 'Trace could not be checked.', 'Try again in a moment.')
    const traceExists = Boolean(eventRows.data)

    const reviewRows = traceEventId
      ? await owner.supabase
        .from('buddy_trace_reviews')
        .select('annotation')
        .eq('trace_event_id', traceEventId)
        .eq('owner_id', owner.userId)
        .maybeSingle()
      : { data: null, error: null }
    if (reviewRows.error) return apiError(503, 'database_down', 'Trace review could not be loaded.', 'Try again in a moment.')
    const annotation = reviewRows.data?.annotation

    const result = await runEvalPost({
      traceEventId,
      traceExists,
      annotation,
      metrics,
      persist: async (value) => {
        const { data, error } = await owner.supabase
          .from('buddy_eval_reports')
          .upsert(
            { owner_id: owner.userId, trace_event_id: traceEventId, metrics: value },
            { onConflict: 'owner_id,trace_event_id' },
          )
          .select('id,trace_event_id,metrics,created_at')
          .single()
        if (error) return null
        return data ?? null
      },
    })
    return NextResponse.json(result.body, { status: result.status })
  } catch {
    return apiError(503, 'database_down', 'Eval report could not be saved.', 'Try again in a moment.')
  }
}
