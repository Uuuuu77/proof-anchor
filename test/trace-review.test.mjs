import test from 'node:test'
import assert from 'node:assert/strict'
import { canWriteMetrics, traceSummary } from '../src/lib/traceReview.ts'

test('metrics are blocked until a non-empty annotation exists', () => {
  assert.equal(canWriteMetrics(''), false)
  assert.equal(canWriteMetrics('   '), false)
  assert.equal(canWriteMetrics(null), false)
  assert.equal(canWriteMetrics('first failure in provider call'), true)
  assert.equal(canWriteMetrics('annotated'), true)
})

test('traceSummary returns a short readable summary', () => {
  assert.equal(traceSummary({ error: 'Groq request failed' }), 'Groq request failed')
  const long = 'x'.repeat(100)
  assert.equal(traceSummary(long).length, 80)
})