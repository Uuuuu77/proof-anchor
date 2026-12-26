// Model health helpers and the owner-only Next route. Provider probes run
// through the real models module with stubbed provider fetch.
import test from 'node:test'
import assert from 'node:assert/strict'
import { loadRoute, withFetch, jsonResponse } from './helpers/route-harness.mjs'
import { createFakeSupabase, queryCalls } from './helpers/fakeSupabase.mjs'
import {
  MODEL_HEALTH_INTERVAL_MS,
  buildModelHealthState,
  healthCheckDue,
  parseProbeResults,
} from '../src/lib/modelHealth.ts'

const OWNER_ID = '11111111-1111-4111-8111-111111111111'
process.env.GROQ_API_KEY = 'groq-test-key'
process.env.GOOGLE_AI_API_KEY = 'google-test-key'
delete process.env.GROQ_MODEL
delete process.env.GOOGLE_MODEL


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
    row('groq', 'pass', 60_000, { checked_at: new Date(NOW - 60_000).toISOString() }),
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

// --- Route behavior ---

const route = await loadRoute('src/app/api/workspace/model-health/route.ts')
const { GET: healthGet, POST: healthPost } = route.handlers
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

function setOwner(supabase) {
  route.auth.setOwner({ userId: OWNER_ID, email: 'john@example.com', supabase })
}

function providerFetchFailures(list = {}) {
  return (url) => {
    if (url.includes('api.groq.com/openai/v1/models')) {
      if (list.groqModels) return list.groqModels()
      return jsonResponse({ data: [{ id: 'openai/gpt-oss-120b' }, { id: 'other-model' }] })
    }
    if (url.includes('api.groq.com/openai/v1/chat/completions')) {
      if (list.groqChat) return list.groqChat()
      return jsonResponse({ choices: [{ message: { content: 'OK' } }] })
    }
    if (url.includes('generativelanguage.googleapis.com/v1beta/models') && !url.includes(':generateContent')) {
      if (list.googleModels) return list.googleModels()
      return jsonResponse({ models: [{ name: 'models/gemini-3.8-flash' }] })
    }
    if (url.includes('generativelanguage.googleapis.com/v1beta/models/') && url.includes(':generateContent')) {
      if (list.googleGenerate) return list.googleGenerate()
      return jsonResponse({ candidates: [{ content: { parts: [{ text: 'thinking', thought: true }, { text: 'OK' }] } }] })
    }
    throw new Error(`unexpected fetch: ${url}`)
  }
}

const healthRequest = () => new Request('http://localhost/api/workspace/model-health')
const checkNowRequest = (headers = {}) => new Request('http://localhost/api/workspace/model-health', {
  method: 'POST',
  headers: { host: 'localhost', ...headers },
})

test('model health route rejects requests without the owner gate', async () => {
  route.reset()
  const get = await healthGet(healthRequest())
  assert.equal(get.status, 401)
  assert.equal((await get.json()).code, 'signed_out')
  const post = await healthPost(checkNowRequest())
  assert.equal(post.status, 401)
  assert.equal((await post.json()).code, 'signed_out')
})

test('fresh passing rows return ok without a probe or insert', async () => {
  route.reset()
  const fake = createFakeSupabase({
    handlers: {
      'buddy_model_health:select': () => ({ data: [freshRow('google'), freshRow('groq')], error: null }),
    },
  })
  setOwner(fake)
  await withFetch(async () => { throw new Error('a fresh state must not call the probe') }, async (calls) => {
    const response = await healthGet(healthRequest())
    assert.equal(response.status, 200)
    const body = await response.json()
    assert.equal(body.status, 'ok')
    assert.equal(body.providers.length, 2)
    assert.equal(calls.length, 0)
    assert.equal(queryCalls(fake, 'buddy_model_health', 'insert').length, 0)
    const query = queryCalls(fake, 'buddy_model_health', 'select')[0]
    assert.deepEqual(query.filters, [['owner_id', OWNER_ID]])
  })
})

test('a missing check runs both provider probes, saves both rows and returns the fresh state', async () => {
  route.reset()
  let selects = 0
  const fake = createFakeSupabase({
    handlers: {
      'buddy_model_health:select': () => {
        selects += 1
        if (selects === 1) return { data: [], error: null }
        return { data: [freshRow('groq'), freshRow('google')], error: null }
      },
      'buddy_model_health:insert': () => ({ data: null, error: null }),
    },
  })
  setOwner(fake)
  await withFetch(providerFetchFailures(), async (calls) => {
    const response = await healthGet(healthRequest())
    assert.equal(response.status, 200)
    const body = await response.json()
    assert.equal(body.status, 'ok')
    assert.equal(selects, 2)

    const urls = calls.map((call) => call.url).sort()
    assert.deepEqual(urls, [
      'https://api.groq.com/openai/v1/chat/completions',
      'https://api.groq.com/openai/v1/models',
      'https://generativelanguage.googleapis.com/v1beta/models',
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent',
    ])
    for (const call of calls) {
      assert.equal(call.url.includes('groq-test-key'), false)
      assert.equal(call.url.includes('google-test-key'), false)
    }
    const groqList = calls.find((call) => call.url === 'https://api.groq.com/openai/v1/models')
    assert.equal(groqList.init.headers.Authorization, 'Bearer groq-test-key')
    const googleList = calls.find((call) => call.url === 'https://generativelanguage.googleapis.com/v1beta/models')
    assert.equal(googleList.init.headers['x-goog-api-key'], 'google-test-key')

    const inserted = queryCalls(fake, 'buddy_model_health', 'insert')[0].payload
    assert.equal(inserted.length, 2)
    assert.deepEqual(inserted.map((item) => [item.owner_id, item.provider, item.model, item.status, item.error]), [
      [OWNER_ID, 'groq', 'openai/gpt-oss-120b', 'pass', null],
      [OWNER_ID, 'google', 'gemini-3.8-flash', 'pass', null],
    ])
    assert.ok(inserted.every((item) => typeof item.latency_ms === 'number' && item.latency_ms >= 0))
  })
})

test('a failed probe row is saved and reported as failed with the model and error', async () => {
  route.reset()
  const error = 'The model `openai/gpt-oss-120b` is not in the Groq model list.'
  let selects = 0
  const fake = createFakeSupabase({
    handlers: {
      'buddy_model_health:select': () => {
        selects += 1
        if (selects === 1) return { data: [staleRow('groq'), staleRow('google')], error: null }
        return { data: [freshRow('groq', 'fail', { error }), freshRow('google')], error: null }
      },
      'buddy_model_health:insert': () => ({ data: null, error: null }),
    },
  })
  setOwner(fake)
  await withFetch(
    providerFetchFailures({ groqModels: () => jsonResponse({ data: [{ id: 'other-model' }] }) }),
    async () => {
      const response = await healthGet(healthRequest())
      assert.equal(response.status, 200)
      const body = await response.json()
      assert.equal(body.status, 'failed')
      const groq = body.providers.find((item) => item.provider === 'groq')
      assert.equal(groq.status, 'fail')
      assert.equal(groq.error, error)
      const inserted = queryCalls(fake, 'buddy_model_health', 'insert')[0].payload
      const groqRow = inserted.find((item) => item.provider === 'groq')
      assert.equal(groqRow.status, 'fail')
      assert.equal(groqRow.error, error)
    },
  )
})

test('provider error messages are redacted before they are saved or returned', async () => {
  route.reset()
  const redacted = 'API key [redacted] not valid. Pass key=[redacted] again.'
  let selects = 0
  const fake = createFakeSupabase({
    handlers: {
      'buddy_model_health:select': () => {
        selects += 1
        if (selects === 1) return { data: [], error: null }
        return { data: [freshRow('groq'), freshRow('google', 'fail', { error: redacted })], error: null }
      },
      'buddy_model_health:insert': () => ({ data: null, error: null }),
    },
  })
  setOwner(fake)
  await withFetch(
    providerFetchFailures({
      googleModels: () => jsonResponse({ error: { message: 'API key AIzaSecretKey123456 not valid. Pass key=mysecret again.' } }, 401),
    }),
    async () => {
      const response = await healthGet(healthRequest())
      assert.equal(response.status, 200)
      const body = await response.json()
      const google = body.providers.find((item) => item.provider === 'google')
      assert.equal(google.status, 'fail')
      assert.equal(google.error, redacted)
      const inserted = queryCalls(fake, 'buddy_model_health', 'insert')[0].payload
      const googleRow = inserted.find((item) => item.provider === 'google')
      assert.equal(googleRow.error, redacted)
      const text = JSON.stringify({ body, inserted })
      assert.equal(text.includes('AIzaSecretKey123456'), false)
      assert.equal(text.includes('mysecret'), false)
    },
  )
})

test('model health route returns safe database_down errors when loading or saving fails', async () => {
  route.reset()
  const loadFailure = createFakeSupabase({
    handlers: { default: () => ({ data: null, error: { message: 'connection refused' } }) },
  })
  setOwner(loadFailure)
  const load = await healthGet(healthRequest())
  assert.equal(load.status, 503)
  const loadBody = await load.json()
  assert.equal(loadBody.code, 'database_down')
  assert.equal(loadBody.error, 'Model health could not be loaded.')

  route.reset()
  let selects = 0
  const saveFailure = createFakeSupabase({
    handlers: {
      'buddy_model_health:select': () => {
        selects += 1
        if (selects === 1) return { data: [], error: null }
        throw new Error('should not reach a second read')
      },
      'buddy_model_health:insert': () => ({ data: null, error: { message: 'insert failed' } }),
    },
  })
  setOwner(saveFailure)
  await withFetch(providerFetchFailures(), async () => {
    const response = await healthGet(healthRequest())
    assert.equal(response.status, 503)
    const body = await response.json()
    assert.equal(body.code, 'database_down')
    assert.equal(body.error, 'Model health results could not be saved.')
  })
})

test('Check now rejects cross-site writes and probes even when fresh rows exist', async () => {
  route.reset()
  const fake = createFakeSupabase({
    handlers: {
      'buddy_model_health:select': () => ({ data: [freshRow('groq'), freshRow('google')], error: null }),
      'buddy_model_health:insert': () => ({ data: null, error: null }),
    },
  })
  setOwner(fake)

  const crossSite = await healthPost(checkNowRequest({ origin: 'https://evil.example' }))
  assert.equal(crossSite.status, 403)
  assert.equal((await crossSite.json()).code, 'bad_origin')

  await withFetch(providerFetchFailures(), async (calls) => {
    const response = await healthPost(checkNowRequest({ origin: 'http://localhost' }))
    assert.equal(response.status, 200)
    const body = await response.json()
    assert.equal(body.status, 'ok')
    assert.equal(calls.length, 4)
    assert.equal(queryCalls(fake, 'buddy_model_health', 'insert').length, 1)
  })
})
