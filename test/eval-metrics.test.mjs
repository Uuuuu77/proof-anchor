import test from 'node:test'
import assert from 'node:assert/strict'
import { decideEvalWrite, runEvalPost } from '../src/lib/evalMetrics.ts'

test('eval writer returns 409 when the trace has no annotation', async () => {
  let persisted = false
  const result = await runEvalPost({
    traceEventId: 't1',
    traceExists: true,
    annotation: '',
    metrics: {},
    persist: async () => { persisted = true; return { id: 'r1' } },
  })
  assert.equal(result.status, 409)
  assert.equal(persisted, false)
})

test('eval writer returns 404 for a missing trace', async () => {
  const result = await runEvalPost({
    traceEventId: 't1',
    traceExists: false,
    annotation: 'note',
    metrics: {},
    persist: async () => ({ id: 'r1' }),
  })
  assert.equal(result.status, 404)
})

test('eval writer returns 400 when traceEventId is missing', async () => {
  const result = await runEvalPost({
    traceEventId: '',
    traceExists: true,
    annotation: 'note',
    metrics: {},
    persist: async () => ({ id: 'r1' }),
  })
  assert.equal(result.status, 400)
})

test('eval writer persists and returns 201 once an annotation exists', async () => {
  const result = await runEvalPost({
    traceEventId: 't1',
    traceExists: true,
    annotation: 'first failure',
    metrics: { score: 1 },
    persist: async (m) => ({ id: 'r1', metrics: m }),
  })
  assert.equal(result.status, 201)
  assert.deepEqual(result.body.metrics, { score: 1 })
})

test('decideEvalWrite stays consistent with the handler', () => {
  assert.equal(decideEvalWrite({ traceExists: true, annotation: '', traceEventId: 't1' }).status, 409)
  assert.equal(decideEvalWrite({ traceExists: true, annotation: 'note', traceEventId: 't1' }).status, 201)
})