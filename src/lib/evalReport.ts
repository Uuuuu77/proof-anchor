// Phase 5 eval report. Pure builder for the offline golden suite. The CLI
// script scripts/eval-report.mjs is the regression gate before any change to a
// Bud charter, prompt or model.

export type GoldenResult = {
  id: string
  name: string
  pass: boolean
  detail?: string
}

export type EvalFailure = {
  id: string
  name: string
  detail: string
}

export type EvalReport = {
  generatedAt: string
  injectedFailure: string | null
  total: number
  passed: number
  failed: number
  passRate: number
  ok: boolean
  failures: EvalFailure[]
}

// An empty run is not a pass. A single failed task fails the gate.
export function buildEvalReport(input: {
  results: GoldenResult[]
  generatedAt: string
  injectedFailure?: string | null
}): EvalReport {
  const list = Array.isArray(input.results) ? input.results : []
  const failures = list
    .filter((result) => result.pass !== true)
    .map((result) => ({ id: result.id, name: result.name, detail: result.detail ?? '' }))
  const total = list.length
  const failed = failures.length
  const passed = total - failed
  return {
    generatedAt: input.generatedAt,
    injectedFailure: input.injectedFailure ?? null,
    total,
    passed,
    failed,
    passRate: total ? Math.round((passed / total) * 10000) / 10000 : 0,
    ok: total > 0 && failed === 0,
    failures,
  }
}
