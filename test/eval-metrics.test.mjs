import test from 'node:test'
import assert from 'node:assert/strict'
import { decideEvalWrite } from '../src/lib/evalMetrics.ts'

test('eval writer returns 409 when the trace has no annotation', () => {
  const decision = decideEvalWrite({ traceExists: true, annotation: '', traceEventId: 't1' })
  assert.equal(decision.status, 409)
  assert.match(decision.error ?? '', /annotated/)
})

test('eval writer returns 404 for a missing trace', () => {
  const decision = decideEvalWrite({ traceExists: false, annotation: 'note', traceEventId: 't1' })
  assert.equal(decision.status, 404)
})

test('eval writer returns 400 when traceEventId is missing', () => {
  const decision = decideEvalWrite({ traceExists: true, annotation: 'note', traceEventId: '' })
  assert.equal(decision.status, 400)
})

test('eval writer proceeds once an annotation exists', () => {
  const decision = decideEvalWrite({ traceExists: true, annotation: 'first failure', traceEventId: 't1' })
  assert.equal(decision.status, 201)
})