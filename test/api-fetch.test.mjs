import test from 'node:test'
import assert from 'node:assert/strict'
import { apiFetch } from '../src/lib/apiFetch.ts'
import { ApiError } from '../src/lib/apiError.ts'

const originalFetch = globalThis.fetch

test.afterEach(() => {
  globalThis.fetch = originalFetch
})

test('apiFetch returns parsed JSON on 2xx', async () => {
  globalThis.fetch = async () => new Response(JSON.stringify({ ok: true, n: 3 }), { status: 200, headers: { 'Content-Type': 'application/json' } })
  const result = await apiFetch('/api/x')
  assert.deepEqual(result, { ok: true, n: 3 })
})

test('apiFetch attaches Bearer token when provided', async () => {
  let seenAuth = null
  globalThis.fetch = async (_url, init) => {
    seenAuth = init?.headers?.Authorization ?? init?.headers?.authorization ?? null
    return new Response(JSON.stringify({}), { status: 200 })
  }
  await apiFetch('/api/x', { token: 'abc123' })
  assert.equal(seenAuth, 'Bearer abc123')
})

test('apiFetch omits Authorization when no token', async () => {
  let seenHeaders = null
  globalThis.fetch = async (_url, init) => {
    seenHeaders = init?.headers ?? null
    return new Response(JSON.stringify({}), { status: 200 })
  }
  await apiFetch('/api/x')
  assert.equal(seenHeaders?.Authorization ?? seenHeaders?.authorization ?? null, null)
})

test('apiFetch throws ApiError with server message on non-2xx', async () => {
  globalThis.fetch = async () => new Response(JSON.stringify({ error: 'boom' }), { status: 502 })
  await assert.rejects(
    () => apiFetch('/api/x'),
    (err) => {
      assert.ok(err instanceof ApiError)
      assert.equal(err.status, 502)
      assert.equal(err.code, 'server')
      assert.equal(err.message, 'boom')
      return true
    },
  )
})

test('apiFetch throws paused code when body.paused is true', async () => {
  globalThis.fetch = async () => new Response(JSON.stringify({ error: 'paused', paused: true }), { status: 503 })
  await assert.rejects(
    () => apiFetch('/api/x'),
    (err) => err instanceof ApiError && err.code === 'paused',
  )
})

test('apiFetch throws budget_exceeded code when body.budget_exceeded is true', async () => {
  globalThis.fetch = async () => new Response(JSON.stringify({ error: 'budget', budget_exceeded: true }), { status: 429 })
  await assert.rejects(
    () => apiFetch('/api/x'),
    (err) => err instanceof ApiError && err.code === 'budget_exceeded',
  )
})

test('apiFetch maps 401 to unauthorized', async () => {
  globalThis.fetch = async () => new Response(JSON.stringify({ error: 'no' }), { status: 401 })
  await assert.rejects(
    () => apiFetch('/api/x', { token: 't' }),
    (err) => err instanceof ApiError && err.code === 'unauthorized' && err.status === 401,
  )
})

test('apiFetch throws network code when fetch rejects', async () => {
  globalThis.fetch = async () => { throw new TypeError('failed to fetch') }
  await assert.rejects(
    () => apiFetch('/api/x'),
    (err) => err instanceof ApiError && err.code === 'network' && err.status === 0,
  )
})

test('apiFetch handles empty body on 2xx', async () => {
  globalThis.fetch = async () => new Response(null, { status: 204 })
  const result = await apiFetch('/api/x')
  assert.equal(result, null)
})

test('apiFetch uses fallback message when body has no error string', async () => {
  globalThis.fetch = async () => new Response(JSON.stringify({}), { status: 404 })
  await assert.rejects(
    () => apiFetch('/api/x'),
    (err) => err instanceof ApiError && err.code === 'not_found' && /Request failed \(404\)/.test(err.message),
  )
})
