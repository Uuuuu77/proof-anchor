// Offline tests for the buddy-chat gateway. They load the real function source
// with the Deno HTTP import removed and a stub `serve`, then stub fetch.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const edgePath = path.resolve('supabase/functions/buddy-chat/index.ts')
const policyUrl = pathToFileURL(path.resolve('supabase/functions/buddy-chat/policy/index.ts')).href
const DENO_IMPORT = "import { serve } from 'https://deno.land/std@0.224.0/http/server.ts'\n"

let source = fs.readFileSync(edgePath, 'utf8')
assert.ok(source.includes(DENO_IMPORT), 'gateway Deno import changed; update this test')
assert.ok(source.includes("'./policy/index.ts'"), 'gateway policy import changed; update this test')
source = source.replace(DENO_IMPORT, '').replace("'./policy/index.ts'", `'${policyUrl}'`)

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'buddy-gateway-'))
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
assert.equal(typeof handler, 'function', 'gateway did not call serve')

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

const OK_SETTINGS = { kill_switch: false, daily_budget_usd: 1, timezone: 'Africa/Nairobi' }

function stubFetch(state) {
  const calls = []
  globalThis.fetch = async (url, init = {}) => {
    const href = String(url)
    calls.push({ url: href, method: init.method ?? 'GET', body: init.body ? JSON.parse(init.body) : undefined })
    if (href.endsWith('/auth/v1/user')) return json({ id: 'user-1', email: 'john@example.com' })
    if (href.includes('/rest/v1/buddy_settings')) return state.settingsUnreadable ? new Response('', { status: 500 }) : json([state.settings ?? OK_SETTINGS])
    if (href.includes('/rest/v1/buddy_tasks')) return json(state.tasks ?? [])
    if (href.includes('/rest/v1/buddy_buds')) return json(state.buds ?? [])
    if (href.includes('api.groq.com')) return state.groq ? state.groq() : json({ error: { message: 'groq down' } }, 500)
    if (href.includes('generativelanguage.googleapis.com')) return state.google ? state.google() : json({ error: { message: 'google down' } }, 500)
    if (href.includes('/rest/v1/buddy_task_events') || href.includes('/rest/v1/buddy_actions')) return new Response('', { status: 201 })
    throw new Error(`unexpected fetch: ${href}`)
  }
  return calls
}

function request(body = { prompt: 'hi' }) {
  return { method: 'POST', headers: new Headers({ Authorization: 'Bearer session-token' }), json: async () => body }
}

const providerCalls = (calls) => calls.filter((call) => call.url.includes('api.groq.com') || call.url.includes('generativelanguage.googleapis.com'))
const inserts = (calls, table) => calls.filter((call) => call.method === 'POST' && call.url.includes(`/rest/v1/${table}`))

test('kill switch on returns 503 paused and makes no model call', async () => {
  const calls = stubFetch({ settings: { ...OK_SETTINGS, kill_switch: true } })
  const response = await handler(request())
  assert.equal(response.status, 503)
  const body = await response.json()
  assert.equal(body.paused, true)
  assert.equal(body.reason, 'kill_switch')
  assert.match(body.error, /paused/i)
  assert.equal(providerCalls(calls).length, 0)
  const events = inserts(calls, 'buddy_task_events').map((call) => call.body)
  assert.ok(events.some((event) => event.event_type === 'policy_decision' && event.payload.policy === 'checkKillSwitch' && event.payload.allowed === false))
})

test('unreadable settings fail closed with 503 paused and no model call', async () => {
  const calls = stubFetch({ settingsUnreadable: true })
  const response = await handler(request())
  assert.equal(response.status, 503)
  const body = await response.json()
  assert.equal(body.paused, true)
  assert.equal(body.reason, 'settings_unavailable')
  assert.equal(providerCalls(calls).length, 0)
})

test('spend over the daily budget returns 429 and makes no model call', async () => {
  const calls = stubFetch({ settings: { ...OK_SETTINGS, daily_budget_usd: 0.5 }, tasks: [{ cost_usd: 0.6 }] })
  const response = await handler(request())
  assert.equal(response.status, 429)
  const body = await response.json()
  assert.equal(body.budget_exceeded, true)
  assert.match(body.error, /budget/i)
  assert.equal(providerCalls(calls).length, 0)
  const events = inserts(calls, 'buddy_task_events').map((call) => call.body)
  assert.ok(events.some((event) => event.event_type === 'policy_decision' && event.payload.policy === 'enforceBudget' && event.payload.allowed === false))
})

test('a failed Groq call falls back to Google and logs the failure', async () => {
  const calls = stubFetch({
    buds: [{ slug: 'coding', model_policy: { providers: ['groq', 'google'] } }],
    groq: () => json({ error: { message: 'groq down' } }, 500),
    google: () => json({ candidates: [{ content: { parts: [{ text: 'Hello from Google' }] } }] }),
  })
  const response = await handler(request())
  assert.equal(response.status, 200)
  const body = await response.json()
  assert.equal(body.text, 'Hello from Google')
  assert.equal(body.provider, 'google')
  assert.equal(body.fallback_from, 'groq')
  assert.equal(body.model, 'google/gemini-3.8-flash')
  assert.equal(providerCalls(calls).length, 2)

  const actions = inserts(calls, 'buddy_actions').map((call) => call.body)
  assert.ok(actions.some((action) => action.action_type === 'provider_failure' && action.detail_json.provider === 'groq' && action.detail_json.fallback === 'google'))
  const events = inserts(calls, 'buddy_task_events').map((call) => call.body)
  assert.ok(events.some((event) => event.event_type === 'model_error' && event.payload.provider === 'groq'))
  assert.ok(events.some((event) => event.event_type === 'model_call' && event.payload.used_provider === 'google' && event.payload.fallback_from === 'groq'))
})

test('a provider outside the Bud allowlist is rejected with 403 and no model call', async () => {
  const calls = stubFetch({ buds: [{ slug: 'coding', model_policy: { providers: ['google'] } }] })
  const response = await handler(request({ prompt: 'hi', provider: 'groq' }))
  assert.equal(response.status, 403)
  assert.equal(providerCalls(calls).length, 0)
})

test('follow-up requests send prior turns to Groq before the new prompt', async () => {
  const calls = stubFetch({ groq: () => json({ choices: [{ message: { content: 'Follow up answer' } }] }) })
  const response = await handler(request({
    prompt: 'What about that option?',
    history: [
      { role: 'user', content: 'Compare A and B.' },
      { role: 'assistant', content: 'A is faster.' },
      { role: 'tool', content: 'ignored' },
    ],
  }))
  assert.equal(response.status, 200)
  assert.equal((await response.json()).text, 'Follow up answer')
  const provider = providerCalls(calls)
  assert.equal(provider.length, 1)
  assert.equal(provider[0].body.model, 'openai/gpt-oss-120b')
  assert.deepEqual(provider[0].body.messages, [
    { role: 'user', content: 'Compare A and B.' },
    { role: 'assistant', content: 'A is faster.' },
    { role: 'user', content: 'What about that option?' },
  ])
})

test('follow-up requests map assistant turns to the model role for Google', async () => {
  const calls = stubFetch({
    buds: [{ slug: 'coding', model_policy: { providers: ['google'] } }],
    google: () => json({ candidates: [{ content: { parts: [{ text: 'Google follow up' }] } }] }),
  })
  const response = await handler(request({
    prompt: 'And now?',
    provider: 'google',
    history: [
      { role: 'user', content: 'Hello' },
      { role: 'assistant', content: 'Hi there' },
    ],
  }))
  assert.equal(response.status, 200)
  assert.equal((await response.json()).text, 'Google follow up')
  const provider = providerCalls(calls)
  assert.equal(provider.length, 1)
  assert.match(provider[0].url, /\/models\/gemini-3\.8-flash:generateContent/)
  assert.deepEqual(provider[0].body, {
    contents: [
      { role: 'user', parts: [{ text: 'Hello' }] },
      { role: 'model', parts: [{ text: 'Hi there' }] },
      { role: 'user', parts: [{ text: 'And now?' }] },
    ],
  })
})

test('provider model IDs can be overridden by Edge secrets', async () => {
  env.GROQ_MODEL = 'test-groq-model'
  env.GOOGLE_MODEL = 'test-google-model'
  try {
    const groqCalls = stubFetch({ groq: () => json({ choices: [{ message: { content: 'Groq answer' } }] }) })
    const groqResponse = await handler(request())
    assert.equal(groqResponse.status, 200)
    assert.equal((await groqResponse.json()).model, 'groq/test-groq-model')
    assert.equal(providerCalls(groqCalls)[0].body.model, 'test-groq-model')

    const googleCalls = stubFetch({
      buds: [{ slug: 'coding', model_policy: { providers: ['google'] } }],
      google: () => json({ candidates: [{ content: { parts: [{ text: 'Google answer' }] } }] }),
    })
    const googleResponse = await handler(request({ prompt: 'hi', provider: 'google' }))
    assert.equal(googleResponse.status, 200)
    assert.equal((await googleResponse.json()).model, 'google/test-google-model')
    assert.match(providerCalls(googleCalls)[0].url, /\/models\/test-google-model:generateContent/)
  } finally {
    delete env.GROQ_MODEL
    delete env.GOOGLE_MODEL
  }
})
