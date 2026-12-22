import { canWriteMetrics } from './traceReview.ts'

export type EvalPostResult = {
  status: 400 | 404 | 409 | 201 | 500
  body: Record<string, unknown>
}

// Pure, database-free decision + orchestration for POST /api/workspace/evals.
// The route supplies the lookups and a persist function; tests supply fakes.
export async function runEvalPost(input: {
  traceEventId: string
  traceExists: boolean
  annotation: string | null | undefined
  metrics: unknown
  persist: (metrics: Record<string, unknown>) => Promise<Record<string, unknown> | null>
}): Promise<EvalPostResult> {
  if (!input.traceEventId) {
    return { status: 400, body: { error: 'traceEventId is required.' } }
  }
  if (!input.traceExists) {
    return { status: 404, body: { error: 'Trace not found.' } }
  }
  if (!canWriteMetrics(input.annotation)) {
    return { status: 409, body: { error: 'Trace must be annotated before eval metrics are written.' } }
  }
  const metrics = input.metrics && typeof input.metrics === 'object' ? (input.metrics as Record<string, unknown>) : {}
  const row = await input.persist(metrics)
  if (!row) {
    return { status: 500, body: { error: 'Eval report could not be written.' } }
  }
  return { status: 201, body: row }
}

export function decideEvalWrite(input: {
  traceExists: boolean
  annotation: string | null | undefined
  traceEventId: string
}): { status: 400 | 404 | 409 | 201; error?: string } {
  if (!input.traceEventId) return { status: 400, error: 'traceEventId is required.' }
  if (!input.traceExists) return { status: 404, error: 'Trace not found.' }
  if (!canWriteMetrics(input.annotation)) {
    return { status: 409, error: 'Trace must be annotated before eval metrics are written.' }
  }
  return { status: 201 }
}