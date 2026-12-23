import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { authorizeBrokerToken, runBrokerPost } from '../src/lib/credentialBroker.ts'
import { buildSandboxEnv } from '../src/lib/policy/sandbox.ts'

const GROQ = 'gsk_test_secret_123'
const GOOGLE = 'AIza_test_secret_456'

const validBody = {
  provider: 'groq',
  url: 'https://api.groq.com/openai/v1/chat/completions',
  dataClass: 'P1',
  estimatedUsd: 0.01,
  payload: { model: 'llama-3.3-70b-versatile', messages: [{ role: 'user', content: 'hello' }] },
}

test('broker route injects the key server-side and never returns it to the sandbox', async () => {
  const calls = []
  const result = await runBrokerPost({
    body: validBody,
    keys: { groq: GROQ, google: GOOGLE },
    paused: false,
    spentUsd: 0,
    budgetUsd: 1,
    forward: async (request) => {
      calls.push(request)
      return { status: 200, text: JSON.stringify({ choices: [{ message: { content: 'ok' } }] }) }
    },
  })
  assert.equal(result.status, 200)
  assert.equal(calls.length, 1)
  assert.equal(calls[0].url, validBody.url)
  assert.equal(calls[0].headers.Authorization, `Bearer ${GROQ}`)
  assert.equal(calls[0].headers['Content-Type'], 'application/json')
  assert.equal(JSON.parse(calls[0].body).model, 'llama-3.3-70b-versatile')
  assert.equal(result.body.choices[0].message.content, 'ok')

  const returned = JSON.stringify(result.body)
  assert.equal(returned.includes(GROQ), false, 'provider key leaked in broker response')
  assert.equal(returned.includes(GOOGLE), false, 'other provider key leaked in broker response')

  const sandboxEnv = buildSandboxEnv({ PATH: '/usr/bin', GROQ_API_KEY: GROQ, GOOGLE_AI_API_KEY: GOOGLE })
  assert.equal(JSON.stringify(sandboxEnv).includes(GROQ), false, 'provider key leaked in sandbox env')
  assert.equal(JSON.stringify(sandboxEnv).includes(GOOGLE), false, 'provider key leaked in sandbox env')
})

test('broker injects the Google header and scrubs an echoed key from provider errors', async () => {
  const calls = []
  const google = await runBrokerPost({
    body: {
      provider: 'google',
      url: 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent',
      dataClass: 'P0',
      payload: { contents: [{ parts: [{ text: 'hello' }] }] },
    },
    keys: { groq: GROQ, google: GOOGLE },
    paused: false,
    spentUsd: 0,
    budgetUsd: 1,
    forward: async (request) => {
      calls.push(request)
      return { status: 200, text: JSON.stringify({ candidates: [{ content: { parts: [{ text: 'ok' }] } }] }) }
    },
  })
  assert.equal(google.status, 200)
  assert.equal(calls[0].headers['x-goog-api-key'], GOOGLE)

  const echoed = await runBrokerPost({
    body: validBody,
    keys: { groq: GROQ },
    paused: false,
    spentUsd: 0,
    budgetUsd: 1,
    forward: async () => ({
      status: 401,
      text: JSON.stringify({ error: { message: `bad key ${GROQ}` } }),
    }),
  })
  assert.equal(echoed.status, 401)
  const text = JSON.stringify(echoed.body)
  assert.equal(text.includes(GROQ), false, 'provider key leaked from provider error')
  assert.match(text, /\[redacted\]/)
})

test('broker denies P2, over-budget, wrong host, pause, unknown provider and missing key', async () => {
  let forwarded = 0
  const forward = async () => {
    forwarded += 1
    return { status: 200, text: '{}' }
  }

  const p2 = await runBrokerPost({ body: { ...validBody, dataClass: 'P2' }, keys: { groq: GROQ }, paused: false, spentUsd: 0, budgetUsd: 1, forward })
  assert.equal(p2.status, 403)
  assert.match(p2.body.error, /P2/)

  const overBudget = await runBrokerPost({
    body: validBody,
    keys: { groq: GROQ },
    paused: false,
    spentUsd: 0.995,
    budgetUsd: 1,
    forward,
  })
  assert.equal(overBudget.status, 429)
  assert.equal(overBudget.body.budget_exceeded, true)

  // A sandbox cannot skip the budget by sending a zero or small cost estimate.
  const zeroEstimate = await runBrokerPost({
    body: { ...validBody, estimatedUsd: 0 },
    keys: { groq: GROQ },
    paused: false,
    spentUsd: 0.995,
    budgetUsd: 1,
    forward,
  })
  assert.equal(zeroEstimate.status, 429)
  assert.equal(zeroEstimate.body.budget_exceeded, true)

  const wrongHost = await runBrokerPost({
    body: { ...validBody, url: 'https://evil.example/openai/v1/chat/completions' },
    keys: { groq: GROQ },
    paused: false,
    spentUsd: 0,
    budgetUsd: 1,
    forward,
  })
  assert.equal(wrongHost.status, 403)

  const wrongSubdomain = await runBrokerPost({
    body: { ...validBody, url: 'https://evil.api.groq.com/openai/v1/chat/completions' },
    keys: { groq: GROQ },
    paused: false,
    spentUsd: 0,
    budgetUsd: 1,
    forward,
  })
  assert.equal(wrongSubdomain.status, 403)

  const paused = await runBrokerPost({ body: validBody, keys: { groq: GROQ }, paused: true, spentUsd: 0, budgetUsd: 1, forward })
  assert.equal(paused.status, 503)
  assert.equal(paused.body.paused, true)

  const missingKey = await runBrokerPost({ body: validBody, keys: {}, paused: false, spentUsd: 0, budgetUsd: 1, forward })
  assert.equal(missingKey.status, 503)

  const badInput = await runBrokerPost({ body: { ...validBody, dataClass: 'P9' }, keys: { groq: GROQ }, paused: false, spentUsd: 0, budgetUsd: 1, forward })
  assert.equal(badInput.status, 400)

  const unknownProvider = await runBrokerPost({ body: { ...validBody, provider: 'other' }, keys: { groq: GROQ }, paused: false, spentUsd: 0, budgetUsd: 1, forward })
  assert.equal(unknownProvider.status, 400)

  assert.equal(forwarded, 0, 'denied requests must never reach the provider')
})

test('broker records spend so repeated calls hit the daily budget', async () => {
  let spentUsd = 0
  const recorded = []
  const recordSpend = async (entry) => {
    recorded.push(entry)
    spentUsd += entry.costUsd
  }
  const call = () => runBrokerPost({
    body: { ...validBody, estimatedUsd: 0 },
    keys: { groq: GROQ },
    paused: false,
    spentUsd,
    budgetUsd: 0.015,
    forward: async () => ({ status: 200, text: JSON.stringify({ ok: true }) }),
    recordSpend,
  })

  const first = await call()
  assert.equal(first.status, 200)
  assert.deepEqual(recorded, [{ provider: 'groq', costUsd: 0.01 }], 'spend must use the server-side estimate, not the request body')
  assert.equal(spentUsd, 0.01)

  const second = await call()
  assert.equal(second.status, 429)
  assert.equal(second.body.budget_exceeded, true)
  assert.equal(recorded.length, 1, 'denied calls must not record spend')
})

test('broker does not record spend on denial or provider error, and fails closed if the write fails', async () => {
  let recorded = 0
  const recordSpend = async () => { recorded += 1 }
  const forward = async () => ({ status: 200, text: '{}' })

  const denied = await runBrokerPost({ body: { ...validBody, dataClass: 'P2' }, keys: { groq: GROQ }, paused: false, spentUsd: 0, budgetUsd: 1, forward, recordSpend })
  assert.equal(denied.status, 403)

  const providerError = await runBrokerPost({
    body: validBody,
    keys: { groq: GROQ },
    paused: false,
    spentUsd: 0,
    budgetUsd: 1,
    forward: async () => ({ status: 500, text: '{\"error\":\"down\"}' }),
    recordSpend,
  })
  assert.equal(providerError.status, 500)
  assert.equal(recorded, 0)

  const writeFailed = await runBrokerPost({
    body: validBody,
    keys: { groq: GROQ },
    paused: false,
    spentUsd: 0,
    budgetUsd: 1,
    forward,
    recordSpend: async () => { throw new Error('db down') },
  })
  assert.equal(writeFailed.status, 503)
  assert.match(writeFailed.body.error, /spend/i)
  assert.equal(JSON.stringify(writeFailed.body).includes(GROQ), false)
})

test('broker fails closed on bad budget numbers and provider network failure', async () => {
  const badBudget = await runBrokerPost({
    body: validBody,
    keys: { groq: GROQ },
    paused: false,
    spentUsd: Number.NaN,
    budgetUsd: Number.NaN,
    forward: async () => ({ status: 200, text: '{}' }),
  })
  assert.equal(badBudget.status, 429)

  const networkDown = await runBrokerPost({
    body: validBody,
    keys: { groq: GROQ },
    paused: false,
    spentUsd: 0,
    budgetUsd: 1,
    forward: async () => { throw new Error('connect failed') },
  })
  assert.equal(networkDown.status, 502)
  assert.equal(JSON.stringify(networkDown.body).includes(GROQ), false)
})

test('broker token check fails closed', () => {
  assert.equal(authorizeBrokerToken('token', undefined).status, 503)
  assert.equal(authorizeBrokerToken('token', '').status, 503)
  assert.equal(authorizeBrokerToken('', 'expected').status, 401)
  assert.equal(authorizeBrokerToken('wrong', 'expected').status, 401)
  assert.equal(authorizeBrokerToken('expected', 'expected').ok, true)
})

test('broker route requires its own token, goes through checkProviderBroker, and reads keys server-side', () => {
  const route = fs.readFileSync('src/app/api/buddy/broker/route.ts', 'utf8')
  assert.match(route, /authorizeBrokerToken\(token, process\.env\.BUDDY_BROKER_TOKEN\)/)
  assert.match(route, /runBrokerPost\(\{/)
  assert.match(route, /groq: process\.env\.GROQ_API_KEY/)
  assert.match(route, /google: process\.env\.GOOGLE_AI_API_KEY/)
  assert.match(route, /paused: budget\.paused/)
  assert.match(route, /buddy_settings/)
  assert.match(route, /buddy_task_events/)
  assert.doesNotMatch(route, /from buddy_tasks\b/, 'broker must read the shared events ledger')
  assert.match(route, /recordSpend: \(entry\) => recordBrokerSpend\(budget\.ownerId, entry\)/)
  assert.match(route, /insert into buddy_task_events/)

  const lib = fs.readFileSync('src/lib/credentialBroker.ts', 'utf8')
  assert.match(lib, /checkProviderBroker\(/)
  assert.match(lib, /scrubSecret\(/)
  assert.doesNotMatch(lib, /record\.estimatedUsd/, 'broker must not trust a client cost estimate')
  assert.match(lib, /const estimatedUsd = ESTIMATED_CALL_USD/)
})
