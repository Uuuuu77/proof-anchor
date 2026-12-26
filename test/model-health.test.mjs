// Offline tests for the model health check: the edge probe function, the
// database-free helpers, the Next route with a stubbed pg, and the wiring.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { jsonResponse, loadRoute, withFetch } from './helpers/route-harness.mjs'
import {
  MODEL_HEALTH_INTERVAL_MS,
  buildModelHealthState,
  healthCheckDue,
  parseProbeResults,
} from '../src/lib/modelHealth.ts'

// --- Edge Function probe, loaded with the Deno import removed and fetch stubbed. ---

const edgePath = path.resolve('supabase/functions/buddy-model-health/index.ts')
const DENO_IMPORT = "import { serve } from 'https://deno.land/std@0.224.0/http/server.ts'\n"
let source = fs.readFileSync(edgePath, 'utf8')
assert.ok(source.includes(DENO_IMPORT), 'health gateway Deno import changed; update this test')
source = source.replace(DENO_IMPORT, '')

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'buddy-health-'))
const tmpFile = path.join(tmpDir, 'index.ts')
fs.writeFileSync(tmpFile, source)

let handler
const env = {
  SUPABASE_URL: 'https://project.supabase.test',
  SUPABASE_SERVICE_ROLE_KEY: 'service-key',
  BUDDY_ALLOWED_EMAIL: 'john@example.com',
  GROQ_API_KEY: 'groq-key',
  GOOGLE_AI_API_KEY: 'google-key',
}
globalThis.Deno = { env: { get: (name) => env[name] } }
globalThis.serve = (fn) => { handler = fn }
await import(pathToFileURL(tmpFile).href)
fs.rmSync(tmpDir, { recursive: true, force: true })
assert.equal(typeof handler, 'function', 'health gateway did not call serve')

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
const DEFAULT_USER = { id: 'user-1', email: 'john@example.com' }

function stubEdgeFetch(state) {
  const calls = []
  globalThis.fetch = async (url, init = {}) => {
    const href = String(url)
    calls.push({
      url: href,
      method: init.method ?? 'GET',
      headers: init.headers ?? {},
      body: init.body ? JSON.parse(init.body) : undefined,
    })
    if (href.endsWith('/auth/v1/user')) {
      if (state.authResponse) return state.authResponse
      return json(state.user ?? DEFAULT_USER)
    }
    if (href.includes('api.groq.com')) return state.groq ? state.groq() : json({ error: { message: 'groq down' } }, 500)
    if (href.includes('generativelanguage.googleapis.com')) return state.google ? state.google() : json({ error: { message: 'google down' } }, 500)
    throw new Error(`unexpected fetch: ${href}`)
  }
  return calls
}

function edgeRequest(method = 'POST') {
  return { method, headers: new Headers({ Authorization: 'Bearer session-token' }) }
}

const providerCalls = (calls) => calls.filter((call) => call.url.includes('api.groq.com') || call.url.includes('generativelanguage.googleapis.com'))

test('both providers pass and the probe uses the default model IDs', async () => {
  const calls = stubEdgeFetch({
    groq: () => json({ choices: [{ message: { content: 'OK' } }] }),
    google: () => json({ candidates: [{ content: { parts: [{ text: 'thinking', thought: true }, { text: 'OK' }] } }] }),
  })
  const response = await handler(edgeRequest())
  assert.equal(response.status, 200)
  const body = await response.json()
  assert.deepEqual(body.providers.map((item) => [item.provider, item.model, item.status, item.error]), [
    ['groq', 'openai/gpt-oss-120b', 'pass', null],
    ['google', 'gemini-3.8-flash', 'pass', null],
  ])
  assert.ok(body.providers.every((item) => typeof item.latencyMs === 'number' && item.latencyMs >= 0))

  const providers = providerCalls(calls)
  assert.equal(providers.length, 2)
  const groq = providers.find((call) => call.url.includes('api.groq.com'))
  assert.equal(groq.body.model, 'openai/gpt-oss-120b')
  assert.match(groq.body.messages[0].content, /OK/)
  assert.equal(groq.headers.Authorization, 'Bearer groq-key')
  const google = providers.find((call) => call.url.includes('generativelanguage.googleapis.com'))
  assert.match(google.url, /\/models\/gemini-3\.8-flash:generateContent/)
  assert.match(google.body.contents[0].parts[0].text, /OK/)
})

test('model secrets override the probed model IDs', async () => {
  env.GROQ_MODEL = 'test-groq-model'
  env.GOOGLE_MODEL = 'test-google-model'
  try {
    const calls = stubEdgeFetch({
      groq: () => json({ choices: [{ message: { content: 'OK' } }] }),
      google: () => json({ candidates: [{ content: { parts: [{ text: 'OK' }] } }] }),
    })
    const response = await handler(edgeRequest())
    assert.equal(response.status, 200)
    const body = await response.json()
    assert.deepEqual(body.providers.map((item) => item.model), ['test-groq-model', 'test-google-model'])
    const providers = providerCalls(calls)
    assert.equal(providers.find((call) => call.url.includes('api.groq.com')).body.model, 'test-groq-model')
    assert.match(providers.find((call) => call.url.includes('generativelanguage.googleapis.com')).url, /\/models\/test-google-model:generateContent/)
  } finally {
    delete env.GROQ_MODEL
    delete env.GOOGLE_MODEL
  }
})

test('a Groq model error is a fail with a clean message while Google passes', async () => {
  const calls = stubEdgeFetch({
    groq: () => json({ error: { message: '  The model\n`openai/gpt-oss-120b` does not exist.  ' } }, 404),
    google: () => json({ candidates: [{ content: { parts: [{ text: 'OK' }] } }] }),
  })
  const response = await handler(edgeRequest())
  assert.equal(response.status, 200)
  const body = await response.json()
  const groq = body.providers.find((item) => item.provider === 'groq')
  const google = body.providers.find((item) => item.provider === 'google')
  assert.equal(groq.status, 'fail')
  assert.equal(groq.error, 'The model `openai/gpt-oss-120b` does not exist.')
  assert.equal(google.status, 'pass')
  assert.equal(google.error, null)
  assert.equal(providerCalls(calls).length, 2)
})

test('empty replies and provider errors fail each provider', async () => {
  const calls = stubEdgeFetch({
    groq: () => json({ choices: [{ message: { content: '   ' } }] }),
    google: () => json({ error: { message: 'API key AIzaSecretKey123456 not valid. Pass key=mysecret again.' } }, 401),
  })
  const response = await handler(edgeRequest())
  assert.equal(response.status, 200)
  const body = await response.json()
  const groq = body.providers.find((item) => item.provider === 'groq')
  const google = body.providers.find((item) => item.provider === 'google')
  assert.equal(groq.status, 'fail')
  assert.equal(groq.error, 'Groq returned an empty reply.')
  assert.equal(google.status, 'fail')
  assert.equal(google.error, 'API key [redacted] not valid. Pass key=[redacted] again.')
  assert.equal(providerCalls(calls).length, 2)
})

test('network errors and timeouts become failed results', async () => {
  stubEdgeFetch({
    groq: () => { throw new Error('error sending request for url (https://api.groq.com/openai/v1?key=gsk_secret123456)') },
    google: () => {
      const timeout = new Error('The operation was aborted due to timeout')
      timeout.name = 'TimeoutError'
      throw timeout
    },
  })
  const response = await handler(edgeRequest())
  assert.equal(response.status, 200)
  const body = await response.json()
  assert.equal(body.providers[0].status, 'fail')
  assert.equal(body.providers[0].error, 'Groq request failed.')
  assert.equal(body.providers[1].status, 'fail')
  assert.equal(body.providers[1].error, 'No reply within 8 seconds.')
})

test('the health function requires the allowlisted session and POST', async () => {
  let calls = stubEdgeFetch({ user: { id: 'user-1', email: 'other@example.com' } })
  const wrongUser = await handler(edgeRequest())
  assert.equal(wrongUser.status, 401)
  assert.equal(providerCalls(calls).length, 0)

  calls = stubEdgeFetch({ authResponse: new Response('', { status: 401 }) })
  const noSession = await handler(edgeRequest())
  assert.equal(noSession.status, 401)
  assert.equal(providerCalls(calls).length, 0)

  calls = stubEdgeFetch({})
  const wrongMethod = await handler(edgeRequest('GET'))
  assert.equal(wrongMethod.status, 405)
  assert.equal(calls.length, 0)
})

// --- Builders and response validation. ---

const NOW = Date.parse('2026-12-26T12:00:00Z')
const row = (provider, status, ageMs, extra = {}) => ({
  provider,
  model: provider === 'groq' ? 'openai/gpt-oss-120b' : 'gemini-3.8-flash',
  status,
  error: status === 'fail' ? 'model not found' : null,
  latency_ms: 100,
  checked_at: new Date(NOW - ageMs).toISOString(),
  ...extra,
})

test('parseProbeResults accepts both providers and rejects bad shapes', () => {
  const valid = parseProbeResults({
    providers: [
      { provider: 'groq', model: 'openai/gpt-oss-120b', status: 'pass', error: null, latencyMs: 12.6 },
      { provider: 'google', model: 'gemini-3.8-flash', status: 'fail', error: '  bad \n key  ', latencyMs: null },
    ],
  })
  assert.deepEqual(valid, [
    { provider: 'groq', model: 'openai/gpt-oss-120b', status: 'pass', error: null, latencyMs: 13 },
    { provider: 'google', model: 'gemini-3.8-flash', status: 'fail', error: 'bad key', latencyMs: null },
  ])
  assert.equal(parseProbeResults(null), null)
  assert.equal(parseProbeResults({ providers: 'nope' }), null)
  assert.equal(parseProbeResults({ providers: [valid[0]] }), null)
  assert.equal(parseProbeResults({ providers: [valid[0], { ...valid[1], provider: 'groq' }] }), null)
  assert.equal(parseProbeResults({ providers: [valid[0], { ...valid[1], status: 'maybe' }] }), null)
  assert.equal(parseProbeResults({ providers: [valid[0], { ...valid[1], latencyMs: -1 }] }), null)
  assert.equal(parseProbeResults({ providers: [valid[0], { ...valid[1], error: 5 }] }), null)
  assert.equal(parseProbeResults({ providers: [valid[0], { ...valid[1], model: '' }] }), null)
  assert.equal(parseProbeResults({ providers: [valid[0], { ...valid[1], model: 'x'.repeat(201) }] }), null)
})

test('healthCheckDue is true for missing, invalid or older than 24 hours rows', () => {
  assert.equal(healthCheckDue([], NOW), true)
  assert.equal(healthCheckDue([row('groq', 'pass', 1000)], NOW), true)
  assert.equal(healthCheckDue([row('groq', 'pass', 1000), row('google', 'pass', 1000)], NOW), false)
  assert.equal(healthCheckDue([row('groq', 'pass', 1000), row('google', 'pass', MODEL_HEALTH_INTERVAL_MS + 1)], NOW), true)
  assert.equal(healthCheckDue([row('groq', 'pass', 1000), row('google', 'pass', 1000, { checked_at: 'bad' })], NOW), true)
})

test('buildModelHealthState uses the latest row per provider and sets the overall state', () => {
  const rows = [
    row('groq', 'fail', 5 * 60_000),
    row('groq', 'pass', 60_000, { checked_at: new Date(NOW - 60_000) }),
    row('google', 'pass', 30_000),
  ]
  const ok = buildModelHealthState(rows, NOW)
  assert.equal(ok.status, 'ok')
  assert.deepEqual(ok.providers.map((item) => [item.provider, item.status, item.latencyMs]), [
    ['groq', 'pass', 100],
    ['google', 'pass', 100],
  ])
  assert.equal(ok.checkedAt, new Date(NOW - 30_000).toISOString())

  const failed = buildModelHealthState([row('groq', 'fail', 60_000), row('google', 'pass', 60_000)], NOW)
  assert.equal(failed.status, 'failed')
  assert.equal(failed.providers[0].error, 'model not found')

  const missing = buildModelHealthState([row('groq', 'pass', 60_000)], NOW)
  assert.equal(missing.status, 'unknown')
  assert.equal(missing.providers.length, 1)

  const stale = buildModelHealthState([row('groq', 'pass', MODEL_HEALTH_INTERVAL_MS + 1), row('google', 'pass', MODEL_HEALTH_INTERVAL_MS + 1)], NOW, 'Model health check could not run.')
  assert.equal(stale.status, 'stale')
  assert.equal(stale.checkError, 'Model health check could not run.')

  const empty = buildModelHealthState([], NOW)
  assert.deepEqual(empty, { status: 'unknown', checkedAt: null, providers: [] })
})

// --- Next route with stubbed auth, pg and fetch. ---

const route = await loadRoute('src/app/api/workspace/model-health/route.ts')
const healthPost = route.handlers.POST
const USER = { id: 'user-1', email: 'john@example.com', accessToken: 'session-token' }
process.env.SUPABASE_URL = 'https://project.supabase.test'
process.env.SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_test'
delete process.env.SUPABASE_ANON_KEY

const ROUTE_NOW = Date.now()
const freshRow = (provider, status = 'pass', extra = {}) => ({
  provider,
  model: provider === 'groq' ? 'openai/gpt-oss-120b' : 'gemini-3.8-flash',
  status,
  error: status === 'fail' ? 'model not found' : null,
  latency_ms: 120,
  checked_at: new Date(ROUTE_NOW - 60 * 60 * 1000).toISOString(),
  ...extra,
})
const staleRow = (provider, extra = {}) => freshRow(provider, 'pass', {
  checked_at: new Date(ROUTE_NOW - MODEL_HEALTH_INTERVAL_MS - 60_000).toISOString(),
  ...extra,
})
const passProbe = (provider) => ({
  provider,
  model: provider === 'groq' ? 'openai/gpt-oss-120b' : 'gemini-3.8-flash',
  status: 'pass',
  error: null,
  latencyMs: provider === 'groq' ? 120 : 240,
})
const healthRequest = () => new Request('http://localhost/api/workspace/model-health')
const checkNowRequest = () => new Request('http://localhost/api/workspace/model-health', { method: 'POST' })

test('model health route rejects a request without an allowlisted user', async () => {
  route.reset()
  route.auth.setRequireBuddyUser(async () => null)
  const response = await route.handler(healthRequest())
  assert.equal(response.status, 401)
  assert.deepEqual(await response.json(), { error: 'Unauthorized' })
  assert.equal(route.pg.calls.length, 0)
})

test('fresh passing rows return ok without a probe or insert', async () => {
  route.reset()
  route.pg.handler = async () => ({
    rows: [
      freshRow('google'),
      freshRow('groq'),
    ],
    rowCount: 2,
  })
  await withFetch(
    async () => { throw new Error('a fresh state must not call the probe') },
    async (calls) => {
      const response = await route.handler(healthRequest())
      assert.equal(response.status, 200)
      const body = await response.json()
      assert.equal(body.status, 'ok')
      assert.equal(body.providers.length, 2)
      assert.equal(calls.length, 0)
      assert.equal(route.pg.calls.length, 1)
      assert.match(route.pg.calls[0].sql, /from buddy_model_health where owner_id = \$1/)
      assert.deepEqual(route.pg.calls[0].params, [USER.id])
    },
  )
})

test('a missing or stale check runs the probe, saves both rows and returns the fresh state', async () => {
  route.reset()
  let call = 0
  route.pg.handler = async () => {
    call += 1
    if (call === 1) return { rows: [], rowCount: 0 }
    if (call === 2) return { rows: [], rowCount: 2 }
    return { rows: [freshRow('groq'), freshRow('google')], rowCount: 2 }
  }
  await withFetch(
    async (url, init) => {
      assert.equal(url, 'https://project.supabase.test/functions/v1/buddy-model-health')
      assert.equal(init.method, 'POST')
      assert.equal(init.headers.Authorization, 'Bearer session-token')
      assert.equal(init.headers.apikey, 'sb_publishable_test')
      return jsonResponse({ providers: [passProbe('groq'), passProbe('google')] })
    },
    async (calls) => {
      const response = await route.handler(healthRequest())
      assert.equal(response.status, 200)
      const body = await response.json()
      assert.equal(body.status, 'ok')
      assert.equal(calls.length, 1)
      assert.equal(route.pg.calls.length, 3)
      assert.match(route.pg.calls[1].sql, /insert into buddy_model_health/)
      assert.deepEqual(route.pg.calls[1].params, [
        USER.id, 'groq', 'openai/gpt-oss-120b', 'pass', null, 120,
        'google', 'gemini-3.8-flash', 'pass', null, 240,
      ])
    },
  )
})

test('a failed probe row is saved and reported as failed with the model and error', async () => {
  route.reset()
  const error = 'The model `openai/gpt-oss-120b` does not exist.'
  let call = 0
  route.pg.handler = async () => {
    call += 1
    if (call === 1) return { rows: [staleRow('groq'), staleRow('google')], rowCount: 2 }
    if (call === 2) return { rows: [], rowCount: 2 }
    return { rows: [freshRow('groq', 'fail', { error, model: 'openai/gpt-oss-120b' }), freshRow('google')], rowCount: 2 }
  }
  await withFetch(
    async () => jsonResponse({
      providers: [
        { ...passProbe('groq'), status: 'fail', error },
        passProbe('google'),
      ],
    }),
    async () => {
      const response = await route.handler(healthRequest())
      assert.equal(response.status, 200)
      const body = await response.json()
      assert.equal(body.status, 'failed')
      const groq = body.providers.find((item) => item.provider === 'groq')
      assert.equal(groq.status, 'fail')
      assert.equal(groq.error, error)
      assert.equal(route.pg.calls[1].params[3], 'fail')
      assert.equal(route.pg.calls[1].params[4], error)
    },
  )
})

test('a probe that cannot run keeps the last state and adds a check error', async () => {
  route.reset()
  route.pg.handler = async () => ({ rows: [staleRow('groq'), staleRow('google')], rowCount: 2 })
  await withFetch(
    async () => { throw new Error('socket hang up') },
    async () => {
      const response = await route.handler(healthRequest())
      assert.equal(response.status, 200)
      const body = await response.json()
      assert.equal(body.status, 'stale')
      assert.equal(body.checkError, 'Model health check could not run.')
      assert.equal(route.pg.calls.length, 1)
    },
  )

  route.reset()
  route.pg.handler = async () => ({ rows: [], rowCount: 0 })
  await withFetch(
    async () => jsonResponse({ providers: [{ provider: 'groq' }] }),
    async () => {
      const response = await route.handler(healthRequest())
      assert.equal(response.status, 200)
      const body = await response.json()
      assert.equal(body.status, 'unknown')
      assert.equal(body.checkedAt, null)
      assert.equal(body.checkError, 'Model health check returned an invalid response.')
      assert.equal(route.pg.calls.length, 1)
    },
  )

  route.reset()
  route.pg.handler = async () => ({ rows: [], rowCount: 0 })
  await withFetch(
    async () => new Response('<html>bad gateway</html>', { status: 502 }),
    async () => {
      const response = await route.handler(healthRequest())
      assert.equal(response.status, 200)
      const body = await response.json()
      assert.equal(body.status, 'unknown')
      assert.equal(body.checkError, 'Model health check could not run.')
    },
  )
})

test('model health route returns clean 500 JSON when loading or saving fails', async () => {
  route.reset()
  route.pg.handler = async () => { throw new Error('connection refused') }
  const loadFailure = await route.handler(healthRequest())
  assert.equal(loadFailure.status, 500)
  assert.match(loadFailure.headers.get('content-type') ?? '', /application\/json/)
  assert.deepEqual(await loadFailure.json(), { error: 'Model health could not be loaded.' })

  route.reset()
  let call = 0
  route.pg.handler = async () => {
    call += 1
    if (call === 1) return { rows: [], rowCount: 0 }
    throw new Error('insert failed')
  }
  await withFetch(
    async () => jsonResponse({ providers: [passProbe('groq'), passProbe('google')] }),
    async () => {
      const response = await route.handler(healthRequest())
      assert.equal(response.status, 500)
      assert.deepEqual(await response.json(), { error: 'Model health results could not be saved.' })
      assert.equal(route.pg.calls.length, 2)
    },
  )
})

// --- Manual Check now (POST). ---

test('Check now rejects a request without an allowlisted user', async () => {
  route.reset()
  route.auth.setRequireBuddyUser(async () => null)
  const response = await healthPost(checkNowRequest())
  assert.equal(response.status, 401)
  assert.deepEqual(await response.json(), { error: 'Unauthorized' })
  assert.equal(route.pg.calls.length, 0)
})

test('Check now runs the probe even when fresh passing rows exist', async () => {
  route.reset()
  let call = 0
  route.pg.handler = async () => {
    call += 1
    if (call === 1) return { rows: [freshRow('groq'), freshRow('google')], rowCount: 2 }
    if (call === 2) return { rows: [], rowCount: 2 }
    return { rows: [freshRow('groq'), freshRow('google')], rowCount: 2 }
  }
  await withFetch(
    async (url, init) => {
      assert.equal(url, 'https://project.supabase.test/functions/v1/buddy-model-health')
      assert.equal(init.method, 'POST')
      assert.equal(init.headers.Authorization, 'Bearer session-token')
      return jsonResponse({ providers: [passProbe('groq'), passProbe('google')] })
    },
    async (calls) => {
      const response = await healthPost(checkNowRequest())
      assert.equal(response.status, 200)
      const body = await response.json()
      assert.equal(body.status, 'ok')
      assert.equal(calls.length, 1)
      assert.equal(route.pg.calls.length, 3)
      assert.match(route.pg.calls[1].sql, /insert into buddy_model_health/)
    },
  )
})

test('Check now keeps the current state and returns a check error when the probe cannot run', async () => {
  route.reset()
  route.pg.handler = async () => ({ rows: [freshRow('groq'), freshRow('google')], rowCount: 2 })
  await withFetch(
    async () => { throw new Error('socket hang up') },
    async (calls) => {
      const response = await healthPost(checkNowRequest())
      assert.equal(response.status, 200)
      const body = await response.json()
      assert.equal(body.status, 'ok')
      assert.equal(body.checkError, 'Model health check could not run.')
      assert.equal(calls.length, 1)
      assert.equal(route.pg.calls.length, 1)
    },
  )
})

test('Check now saves a failed probe and returns the failed state', async () => {
  route.reset()
  const error = 'The model `openai/gpt-oss-120b` does not exist.'
  let call = 0
  route.pg.handler = async () => {
    call += 1
    if (call === 1) return { rows: [freshRow('groq'), freshRow('google')], rowCount: 2 }
    if (call === 2) return { rows: [], rowCount: 2 }
    return { rows: [freshRow('groq', 'fail', { error, model: 'openai/gpt-oss-120b' }), freshRow('google')], rowCount: 2 }
  }
  await withFetch(
    async () => jsonResponse({
      providers: [
        { ...passProbe('groq'), status: 'fail', error },
        passProbe('google'),
      ],
    }),
    async () => {
      const response = await healthPost(checkNowRequest())
      assert.equal(response.status, 200)
      const body = await response.json()
      assert.equal(body.status, 'failed')
      assert.equal(body.providers.find((item) => item.provider === 'groq').error, error)
      assert.equal(route.pg.calls[1].params[3], 'fail')
      assert.equal(route.pg.calls[1].params[4], error)
    },
  )
})

// --- Wiring contract. ---

test('model health migration, function config, route and chat banner are wired', () => {
  const migration = fs.readFileSync('supabase/migrations/20261226120000_buddy_v8_model_health.sql', 'utf8')
  assert.match(migration, /CREATE TABLE IF NOT EXISTS public\.buddy_model_health \(/)
  assert.match(migration, /provider TEXT NOT NULL CHECK \(provider IN \('groq','google'\)\)/)
  assert.match(migration, /status TEXT NOT NULL CHECK \(status IN \('pass','fail'\)\)/)
  assert.match(migration, /ALTER TABLE public\.buddy_model_health ENABLE ROW LEVEL SECURITY/)
  assert.match(migration, /CREATE POLICY buddy_model_health_select ON public\.buddy_model_health[\s\S]*is_buddy_workspace_member\(\) AND owner_id = auth\.uid\(\)/)
  assert.match(migration, /REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public\.buddy_model_health FROM anon, authenticated/)

  const config = fs.readFileSync('supabase/config.toml', 'utf8')
  assert.match(config, /\[functions\.buddy-model-health\]\nverify_jwt = true/)

  const gateway = fs.readFileSync('supabase/functions/buddy-chat/index.ts', 'utf8')
  const healthEdge = fs.readFileSync('supabase/functions/buddy-model-health/index.ts', 'utf8')
  for (const edgeSource of [gateway, healthEdge]) {
    assert.match(edgeSource, /const DEFAULT_GROQ_MODEL = 'openai\/gpt-oss-120b'/)
    assert.match(edgeSource, /const DEFAULT_GOOGLE_MODEL = 'gemini-3\.8-flash'/)
    assert.match(edgeSource, /Deno\.env\.get\('GROQ_MODEL'\)\?\.trim\(\) \|\| DEFAULT_GROQ_MODEL/)
    assert.match(edgeSource, /Deno\.env\.get\('GOOGLE_MODEL'\)\?\.trim\(\) \|\| DEFAULT_GOOGLE_MODEL/)
  }

  const routeSource = fs.readFileSync('src/app/api/workspace/model-health/route.ts', 'utf8')
  assert.match(routeSource, /requireBuddyUser\(request\)/)
  assert.match(routeSource, /functions\/v1\/buddy-model-health/)
  assert.match(routeSource, /Authorization: `Bearer \$\{user\.accessToken\}`/)
  assert.match(routeSource, /buddy_model_health/)
  assert.match(routeSource, /export async function POST\(request: NextRequest\)/)
  assert.match(routeSource, /handleCheck\(request, true\)/)

  const banner = fs.readFileSync('src/components/chat/ModelHealthBanner.tsx', 'utf8')
  assert.match(banner, /\/api\/workspace\/model-health/)
  assert.match(banner, /Model check failed/)
  assert.match(banner, /Check now/)
  assert.match(banner, /method: 'POST'/)
  const workspace = fs.readFileSync('src/components/chat/ChatWorkspace.tsx', 'utf8')
  assert.match(workspace, /ModelHealthBanner/)
})
