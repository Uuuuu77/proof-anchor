import { canWriteMetrics } from './traceReview.ts'

export type EvalWriteDecision = {
  status: 400 | 404 | 409 | 201
  error?: string
}

// Pure decision for POST /api/workspace/evals. The route performs the DB
// lookups, then calls this to decide the response status.
export function decideEvalWrite(input: {
  traceExists: boolean
  annotation: string | null | undefined
  traceEventId: string
}): EvalWriteDecision {
  if (!input.traceEventId) return { status: 400, error: 'traceEventId is required.' }
  if (!input.traceExists) return { status: 404, error: 'Trace not found.' }
  if (!canWriteMetrics(input.annotation)) {
    return { status: 409, error: 'Trace must be annotated before eval metrics are written.' }
  }
  return { status: 201 }
}