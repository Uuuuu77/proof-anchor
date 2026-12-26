// GET /api/health is owner-only and reports database, providers, model IDs and
// env var presence without ever returning env values.
import test from 'node:test'
import assert from 'node:assert/strict'
import { loadRoute, withFetch, jsonResponse } from './helpers/route-harness.mjs'
import { createFakeSupabase } from './helpers/fakeSupabase.mjs'

const OWNER_ID = '11111111-1111-4111-8111-111111111111'
const SECRET_VALUES = {
  url: 'https://secret-project-ref.supabase.co',
  key: 'sb_publishable_secret_value_123',
  groq: 'gsk_secret_value_123',
  google: 'AIzaSecretValue123',
}
process.env.NEXT_PUBLIC_SUPABASE_URL = SECRET_VALUES.url
process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = SECRET_VALUES.key
process.env.GROQ_API_KEY = SECRET_VALUES.groq
process.env.GOOGLE_AI_API_KEY = SECRET_VALUES.google
delete process.env.GROQ_MODEL
delete process.env.GOOGLE_MODEL


const route = await loadRoute('src/app/api/health/route.ts')
const health = route.handlers.GET

function setOwner(supabase) {
  route.auth.setOwner({ userId: OWNER_ID, email: 'john@example.com', supabase })
}

function probeFetch(overrides = {}) {
  return (url) => {
    if (url.includes('api.groq.com/openai/v1/models')) {
      if (overrides.groqList) return overrides.groqList()
      return jsonResponse({ data: [{ id: 'openai/gpt-oss-120b' }] })
    }
    if (url.includes('api.groq.com/openai/v1/chat/completions')) {
      if (overrides.groqChat) return overrides.groqChat()
      return jsonResponse({ choices: [{ message: { content: 'OK' } }] })
    }
    if (url.includes('generativelanguage.googleapis.com/v1beta/models') && !url.includes(':generateContent')) {
      if (overrides.googleList) return overrides.googleList()
      return jsonResponse({ models: [{ name: 'models/gemini-3.8-flash' }] })
    }
    if (url.includes('generativelanguage.googleapis.com/v1beta/models/') && url.includes(':generateContent')) {
      if (overrides.googleGenerate) return overrides.googleGenerate()
      return jsonResponse({ candidates: [{ content: { parts: [{ text: 'OK' }] } }] })
    }
    throw new Error(`unexpected fetch: ${url}`)
  }
}

function okDb() {
  return createFakeSupabase({
    handlers: { 'buddy_settings:select': () => ({ data: [{ owner_id: OWNER_ID }], error: null }) },
  })
}

test('health route rejects unauthenticated callers', async () => {
  route.reset()
  const response = await health(new Request('http://localhost/api/health'))
  assert.equal(response.status, 401)
  assert.equal((await response.json()).code, 'signed_out')
})

test('health is ok when the database, both providers, model IDs and env names pass, and leaks no values', async () => {
  route.reset()
  const fake = okDb()
  setOwner(fake)
  await withFetch(probeFetch(), async (calls) => {
    const response = await health(new Request('http://localhost/api/health'))
    assert.equal(response.status, 200)
    const body = await response.json()
    assert.equal(body.status, 'ok')
    assert.equal(body.database.ok, true)
    assert.deepEqual(body.env, {
      NEXT_PUBLIC_SUPABASE_URL: true,
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: true,
      GROQ_API_KEY: true,
      GOOGLE_AI_API_KEY: true,
    })
    assert.deepEqual(body.models.map((model) => [model.provider, model.model, model.ok]), [
      ['groq', 'openai/gpt-oss-120b', true],
      ['google', 'gemini-3.8-flash', true],
    ])
    assert.equal(body.providers.length, 2)
    assert.ok(body.providers.every((provider) => provider.status === 'pass'))
    assert.equal(calls.length, 4)
    const raw = JSON.stringify(body)
    for (const secret of Object.values(SECRET_VALUES)) {
      assert.equal(raw.includes(secret), false, `health response leaked ${secret}`)
    }
    assert.equal('GROQ_API_KEY' in body.env, true)
    assert.equal(typeof body.env.GROQ_API_KEY, 'boolean')
  })
})

test('health is degraded when a required env var is missing or a provider fails', async () => {
  route.reset()
  setOwner(okDb())
  const savedGoogle = process.env.GOOGLE_AI_API_KEY
  delete process.env.GOOGLE_AI_API_KEY
  try {
    await withFetch(probeFetch(), async (calls) => {
      const response = await health(new Request('http://localhost/api/health'))
      assert.equal(response.status, 200)
      const body = await response.json()
      assert.equal(body.status, 'degraded')
      assert.equal(body.env.GOOGLE_AI_API_KEY, false)
      assert.equal(body.env.GROQ_API_KEY, true)
      const google = body.providers.find((provider) => provider.provider === 'google')
      assert.equal(google.status, 'fail')
      assert.match(google.error, /not configured/)
      // Groq still probes (list + generation); Google fails without a fetch.
      assert.equal(calls.filter((call) => call.url.includes('generativelanguage')).length, 0)
    })
  } finally {
    process.env.GOOGLE_AI_API_KEY = savedGoogle
  }

  route.reset()
  setOwner(okDb())
  await withFetch(probeFetch({
    groqChat: () => jsonResponse({ error: { message: 'model unavailable' } }, 503),
  }), async () => {
    const response = await health(new Request('http://localhost/api/health'))
    assert.equal(response.status, 200)
    const body = await response.json()
    assert.equal(body.status, 'degraded')
    const groq = body.models.find((model) => model.provider === 'groq')
    assert.equal(groq.ok, false)
    assert.equal(groq.status, 'fail')
    assert.match(groq.error, /model unavailable/)
    assert.equal(JSON.stringify(body).includes(SECRET_VALUES.groq), false)
  })
})

test('health is degraded when the database check fails', async () => {
  route.reset()
  setOwner(createFakeSupabase({
    handlers: { default: () => ({ data: null, error: { message: 'connection refused' } }) },
  }))
  await withFetch(probeFetch(), async () => {
    const response = await health(new Request('http://localhost/api/health'))
    assert.equal(response.status, 200)
    const body = await response.json()
    assert.equal(body.status, 'degraded')
    assert.equal(body.database.ok, false)
    assert.ok(body.providers.every((provider) => provider.status === 'pass'))
  })
})

test('health uses the single config file model IDs, including env overrides', async () => {
  route.reset()
  setOwner(okDb())
  process.env.GROQ_MODEL = 'test-groq-model'
  try {
    await withFetch(probeFetch({
      groqList: () => jsonResponse({ data: [{ id: 'test-groq-model' }] }),
    }), async (calls) => {
      const response = await health(new Request('http://localhost/api/health'))
      const body = await response.json()
      assert.equal(body.models.find((model) => model.provider === 'groq').model, 'test-groq-model')
      const groqChat = calls.find((call) => call.url.includes('chat/completions'))
      assert.equal(JSON.parse(groqChat.init.body).model, 'test-groq-model')
    })
  } finally {
    delete process.env.GROQ_MODEL
  }
})
