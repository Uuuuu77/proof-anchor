import test from 'node:test'
import assert from 'node:assert/strict'
import { canWriteMetrics } from '../src/lib/traceReview.ts'

test('eval writer returns 409 when the trace has no annotation', () => {
  // The POST /api/workspace/evals handler returns 409 exactly when this guard
  // is false, so an unannotated trace can never produce an eval report.
  assert.equal(canWriteMetrics(undefined), false)
  assert.equal(canWriteMetrics(null), false)
  assert.equal(canWriteMetrics(''), false)
  assert.equal(canWriteMetrics('   '), false)
})

test('eval writer proceeds once an annotation exists', () => {
  assert.equal(canWriteMetrics('first upstream failure in the provider call'), true)
})