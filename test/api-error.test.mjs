import test from 'node:test'
import assert from 'node:assert/strict'
import { ApiError, codeForStatus } from '../src/lib/apiError.ts'

test('codeForStatus maps 401 to unauthorized', () => {
  assert.equal(codeForStatus(401), 'unauthorized')
})

test('codeForStatus maps 403 to forbidden', () => {
  assert.equal(codeForStatus(403), 'forbidden')
})

test('codeForStatus maps 404 to not_found', () => {
  assert.equal(codeForStatus(404), 'not_found')
})

test('codeForStatus maps 409 to conflict', () => {
  assert.equal(codeForStatus(409), 'conflict')
})

test('codeForStatus maps 400 and 422 to validation', () => {
  assert.equal(codeForStatus(400), 'validation')
  assert.equal(codeForStatus(422), 'validation')
})

test('codeForStatus maps 5xx to server', () => {
  assert.equal(codeForStatus(500), 'server')
  assert.equal(codeForStatus(502), 'server')
  assert.equal(codeForStatus(503), 'server')
})

test('codeForStatus body flags take precedence over status', () => {
  assert.equal(codeForStatus(503, { paused: true }), 'paused')
  assert.equal(codeForStatus(429, { budget_exceeded: true }), 'budget_exceeded')
})

test('codeForStatus returns unknown for other statuses', () => {
  assert.equal(codeForStatus(418), 'unknown')
  assert.equal(codeForStatus(200), 'unknown')
})

test('ApiError carries status, code, body, and message', () => {
  const err = new ApiError('nope', 404, 'not_found', { foo: 'bar' })
  assert.equal(err.message, 'nope')
  assert.equal(err.status, 404)
  assert.equal(err.code, 'not_found')
  assert.deepEqual(err.body, { foo: 'bar' })
  assert.equal(err.name, 'ApiError')
  assert.ok(err instanceof Error)
})
