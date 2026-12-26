// Runtime behavior tests for the conversation, message and chat route
// handlers. The real route source runs with a stubbed owner gate, a fake
// Supabase client and stubbed provider fetch.
import test from 'node:test'
import assert from 'node:assert/strict'
import { loadRoute, withFetch, jsonResponse } from './helpers/route-harness.mjs'
import { createFakeSupabase, queryCalls, rpcCalls } from './helpers/fakeSupabase.mjs'

const OWNER_ID = '11111111-1111-4111-8111-111111111111'
const CONV_ID = '22222222-2222-4222-8222-222222222222'
const USER_MSG_ID = '33333333-3333-4333-8333-333333333333'
const RES_ID = '44444444-4444-4444-8444-444444444444'
const ASSIST_ID = '55555555-5555-4555-8555-555555555555'
const PREV_USER_ID = '66666666-6666-4666-8666-666666666666'
const PREV_ASSIST_ID = '77777777-7777-4777-8777-777777777777'

process.env.GROQ_API_KEY = 'groq-test-key'
process.env.GOOGLE_AI_API_KEY = 'google-test-key'
delete process.env.GROQ_MODEL
delete process.env.GOOGLE_MODEL


const listRoute = await loadRoute('src/app/api/workspace/conversations/route.ts')
const messagesRoute = await loadRoute('src/app/api/workspace/conversations/[id]/messages/route.ts')
const chatRoute = await loadRoute('src/app/api/chat/route.ts')

const encoder = new TextEncoder()

function setOwner(route, supabase) {
  route.auth.setOwner({ userId: OWNER_ID, email: 'john@example.com', supabase })
}

function chatRequest(body, { headers = {}, signal } = {}) {
  return new Request('http://localhost/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', host: 'localhost', ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
    signal,
  })
}

function parseSse(text) {
  return text.replace(/\r\n/g, '\n').split('\n\n').filter((block) => block.trim()).map((block) => {
    let event = 'message'
    const dataLines = []
    for (const line of block.split('\n')) {
      if (line.startsWith('event:')) event = line.slice(6).trim()
      else if (line.startsWith('data:')) dataLines.push(line.slice(5).trimStart())
    }
    return { event, data: dataLines.length ? JSON.parse(dataLines.join('\n')) : null }
  })
}

function sseResponse(frames) {
  const body = new ReadableStream({
    start(controller) {
      for (const frame of frames) controller.enqueue(encoder.encode(frame))
      controller.close()
    },
  })
  return new Response(body, { status: 200, headers: { 'Content-Type': 'text/event-stream' } })
}

function groqStream(chunks, usage) {
  const frames = chunks.map((text) => `data: ${JSON.stringify({ choices: [{ delta: { content: text } }] })}\n\n`)
  if (usage) frames.push(`data: ${JSON.stringify({ choices: [{ delta: {} }], usage })}\n\n`)
  frames.push('data: [DONE]\n\n')
  return sseResponse(frames)
}

function googleStream(chunks, usage) {
  const frames = chunks.map((text) => `data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] })}\n\n`)
  if (usage) frames.push(`data: ${JSON.stringify({ candidates: [{ content: { parts: [] } }], usageMetadata: usage })}\n\n`)
  return sseResponse(frames)
}

const GROQ_USAGE = { prompt_tokens: 1000, completion_tokens: 1000 }
const GOOGLE_USAGE = { promptTokenCount: 1000, candidatesTokenCount: 1000, thoughtsTokenCount: 500 }

function defaultMessages(lastContent = 'hi') {
  return [
    { id: PREV_USER_ID, role: 'user', content: 'Earlier question' },
    { id: PREV_ASSIST_ID, role: 'assistant', content: 'Earlier answer' },
    { id: USER_MSG_ID, role: 'user', content: lastContent },
  ]
}

function makeOwner({
  settings = { kill_switch: false, daily_budget_usd: 1, timezone: 'Africa/Nairobi' },
  buds = [{ slug: 'coding', model_policy: { providers: ['groq', 'google'] } }],
  messages = defaultMessages(),
  settingsError = null,
  budsError = null,
  messagesError = null,
  start,
  finish,
  fail,
  eventInsert,
} = {}) {
  const handlers = {
    'buddy_settings:select': () => settingsError ? { data: null, error: settingsError } : { data: settings, error: null },
    'buddy_buds:select': () => budsError ? { data: null, error: budsError } : { data: buds, error: null },
    'buddy_messages:select': () => messagesError ? { data: null, error: messagesError } : { data: messages, error: null },
    'buddy_task_events:insert': (state) => eventInsert ? eventInsert(state) : { data: null, error: null },
  }
  const rpc = {
    buddy_start_chat_turn: start ?? (() => ({
      data: {
        allowed: true,
        conversation_id: CONV_ID,
        user_message_id: USER_MSG_ID,
        reservation_id: RES_ID,
        spent_usd: 0.1,
        budget_usd: 1,
      },
      error: null,
    })),
    buddy_finish_chat_turn: finish ?? (() => ({
      data: { ok: true, assistant_message_id: ASSIST_ID, cost_usd: 0.0011 },
      error: null,
    })),
    buddy_fail_chat_turn: fail ?? (() => ({ data: { ok: true }, error: null })),
  }
  return createFakeSupabase({ handlers, rpc })
}

// --- Conversation list ---

test('conversations list rejects an owner-gate failure and returns rows for the owner', async () => {
  listRoute.reset()
  const denied = await listRoute.handler(new Request('http://localhost/api/workspace/conversations'))
  assert.equal(denied.status, 401)
  assert.equal((await denied.json()).code, 'signed_out')

  listRoute.reset()
  const fake = createFakeSupabase({
    handlers: {
      'buddy_conversations:select': () => ({
        data: [{ id: CONV_ID, title: 'One', created_at: '2026-01-01' }],
        error: null,
      }),
    },
  })
  setOwner(listRoute, fake)
  const ok = await listRoute.handler(new Request('http://localhost/api/workspace/conversations'))
  assert.equal(ok.status, 200)
  assert.equal((await ok.json()).length, 1)
  const query = queryCalls(fake, 'buddy_conversations', 'select')[0]
  assert.deepEqual(query.filters, [['owner_id', OWNER_ID]])
  assert.deepEqual(query.orders[0], ['created_at', { ascending: false }])
})

test('conversations list returns a safe database_down error when the query fails', async () => {
  listRoute.reset()
  const fake = createFakeSupabase({
    handlers: { default: () => ({ data: null, error: { message: 'connection refused' } }) },
  })
  setOwner(listRoute, fake)
  const response = await listRoute.handler(new Request('http://localhost/api/workspace/conversations'))
  assert.equal(response.status, 503)
  const body = await response.json()
  assert.equal(body.code, 'database_down')
  assert.equal(body.error, 'Conversations could not be loaded.')
  assert.match(body.nextStep, /Try again/)
})

// --- Messages ---

function messagesRequest(id = CONV_ID) {
  return new Request(`http://localhost/api/workspace/conversations/${id}/messages`)
}

function callMessages(id = CONV_ID) {
  return messagesRoute.handler(messagesRequest(id), { params: Promise.resolve({ id }) })
}

test('messages route rejects a malformed id with 404 before any query', async () => {
  messagesRoute.reset()
  const fake = createFakeSupabase()
  setOwner(messagesRoute, fake)
  const response = await callMessages('not-a-uuid')
  assert.equal(response.status, 404)
  const body = await response.json()
  assert.equal(body.code, 'not_found')
  assert.equal(fake.calls.length, 0)
})

test('messages route returns 404 for a missing or foreign conversation and rows for an owned one', async () => {
  messagesRoute.reset()
  const empty = createFakeSupabase({
    handlers: { 'buddy_conversations:select': () => ({ data: null, error: null }) },
  })
  setOwner(messagesRoute, empty)
  const missing = await callMessages()
  assert.equal(missing.status, 404)
  assert.equal((await missing.json()).code, 'not_found')

  messagesRoute.reset()
  const owned = createFakeSupabase({
    handlers: {
      'buddy_conversations:select': () => ({ data: { id: CONV_ID }, error: null }),
      'buddy_messages:select': () => ({
        data: [{ id: USER_MSG_ID, role: 'user', content: 'hi' }],
        error: null,
      }),
    },
  })
  setOwner(messagesRoute, owned)
  const ok = await callMessages()
  assert.equal(ok.status, 200)
  assert.equal((await ok.json()).length, 1)
  const conversationQuery = queryCalls(owned, 'buddy_conversations', 'select')[0]
  assert.deepEqual(conversationQuery.filters, [['id', CONV_ID], ['owner_id', OWNER_ID]])
  assert.equal(conversationQuery.single, 'maybe')
  const messageQuery = queryCalls(owned, 'buddy_messages', 'select')[0]
  assert.deepEqual(messageQuery.filters, [['conversation_id', CONV_ID], ['owner_id', OWNER_ID]])
  assert.deepEqual(messageQuery.orders[0], ['created_at', { ascending: true }])
})

test('messages route returns a safe database_down error when the query fails', async () => {
  messagesRoute.reset()
  const fake = createFakeSupabase({
    handlers: { default: () => ({ data: null, error: { message: 'connection refused' } }) },
  })
  setOwner(messagesRoute, fake)
  const response = await callMessages()
  assert.equal(response.status, 503)
  const body = await response.json()
  assert.equal(body.code, 'database_down')
  assert.equal(body.error, 'Messages could not be loaded.')
})

// --- Chat validation and gates ---

test('chat route returns 401 JSON for a signed-out caller and 503 for a database failure', async () => {
  chatRoute.reset()
  const denied = await chatRoute.handler(chatRequest({ prompt: 'hi' }))
  assert.equal(denied.status, 401)
  assert.equal((await denied.json()).code, 'signed_out')

  chatRoute.reset()
  chatRoute.auth.setFailure({ status: 503, code: 'database_down', error: 'Buddy cannot reach its database right now.', nextStep: 'Try again in a moment.' })
  const down = await chatRoute.handler(chatRequest({ prompt: 'hi' }))
  assert.equal(down.status, 503)
  assert.equal((await down.json()).code, 'database_down')
})

test('chat route rejects a cross-site origin and invalid bodies before any query', async () => {
  chatRoute.reset()
  const fake = makeOwner()
  setOwner(chatRoute, fake)

  const origin = await chatRoute.handler(chatRequest({ prompt: 'hi' }, { headers: { origin: 'https://evil.example' } }))
  assert.equal(origin.status, 403)
  assert.equal((await origin.json()).code, 'bad_origin')

  const invalidJson = await chatRoute.handler(chatRequest('{not json'))
  assert.equal(invalidJson.status, 400)
  assert.equal((await invalidJson.json()).code, 'bad_request')

  const missingPrompt = await chatRoute.handler(chatRequest({}))
  assert.equal(missingPrompt.status, 400)
  assert.match((await missingPrompt.json()).error, /Prompt is required/)

  const badId = await chatRoute.handler(chatRequest({ prompt: 'hi', conversationId: 'not-a-uuid' }))
  assert.equal(badId.status, 400)
  assert.match((await badId.json()).error, /conversationId/)

  const missingRetryConversation = await chatRoute.handler(chatRequest({ retryOf: USER_MSG_ID }))
  assert.equal(missingRetryConversation.status, 400)
  assert.match((await missingRetryConversation.json()).error, /Conversation id is required for a retry/)

  const promptWithRetry = await chatRoute.handler(chatRequest({ conversationId: CONV_ID, retryOf: USER_MSG_ID, prompt: 'hi' }))
  assert.equal(promptWithRetry.status, 400)

  const tooLarge = await chatRoute.handler(chatRequest({ prompt: 'x'.repeat(33 * 1024) }))
  assert.equal(tooLarge.status, 413)
  assert.equal((await tooLarge.json()).code, 'too_large')

  assert.equal(fake.calls.length, 0)
})

test('chat route fails closed for a kill switch or missing settings without a model call', async () => {
  chatRoute.reset()
  let fake = makeOwner({ settings: { kill_switch: true, daily_budget_usd: 1, timezone: 'Africa/Nairobi' } })
  setOwner(chatRoute, fake)
  await withFetch(async () => { throw new Error('model call must not run') }, async (calls) => {
    const response = await chatRoute.handler(chatRequest({ prompt: 'hi' }))
    assert.equal(response.status, 503)
    const body = await response.json()
    assert.equal(body.code, 'paused')
    assert.equal(body.paused, true)
    assert.match(body.error, /paused/i)
    assert.match(body.nextStep, /kill switch/i)
    assert.equal(calls.length, 0)
    assert.equal(rpcCalls(fake, 'buddy_start_chat_turn').length, 0)
  })

  chatRoute.reset()
  fake = makeOwner({ settings: null })
  setOwner(chatRoute, fake)
  const missing = await chatRoute.handler(chatRequest({ prompt: 'hi' }))
  assert.equal(missing.status, 503)
  const body = await missing.json()
  assert.equal(body.code, 'paused')
  assert.equal(body.paused, true)
  assert.equal(rpcCalls(fake, 'buddy_start_chat_turn').length, 0)
})

test('chat route returns database_down when settings or the Bud registry cannot load', async () => {
  for (const options of [
    { settingsError: { message: 'connection refused' } },
    { budsError: { message: 'connection refused' } },
  ]) {
    chatRoute.reset()
    const fake = makeOwner(options)
    setOwner(chatRoute, fake)
    const response = await chatRoute.handler(chatRequest({ prompt: 'hi' }))
    assert.equal(response.status, 503)
    const body = await response.json()
    assert.equal(body.code, 'database_down')
    assert.match(body.error, /could not be loaded/)
    assert.equal(rpcCalls(fake, 'buddy_start_chat_turn').length, 0)
  }
})

test('chat route rejects a provider outside the Bud allowlist', async () => {
  chatRoute.reset()
  const fake = makeOwner({ buds: [{ slug: 'coding', model_policy: { providers: ['google'] } }] })
  setOwner(chatRoute, fake)
  const response = await chatRoute.handler(chatRequest({ prompt: 'hi', provider: 'groq' }))
  assert.equal(response.status, 403)
  assert.equal((await response.json()).code, 'provider_not_allowed')
  assert.equal(rpcCalls(fake, 'buddy_start_chat_turn').length, 0)
})

test('chat route maps start RPC denials and failures to safe JSON errors without a model call', async () => {
  const cases = [
    [{ data: { allowed: false, code: 'budget', reason: 'Daily model budget reached.', spent_usd: 1, budget_usd: 1 }, error: null }, 429, 'budget', (body) => { assert.equal(body.budget_exceeded, true); assert.equal(body.spentUsd, 1) }],
    [{ data: { allowed: false, code: 'rate_limited', reason: 'Too many messages.' }, error: null }, 429, 'rate_limited', null],
    [{ data: { allowed: false, code: 'paused', reason: 'Buddy is paused.' }, error: null }, 503, 'paused', (body) => assert.equal(body.paused, true)],
    [{ data: { allowed: false, code: 'not_found', reason: 'Conversation not found.' }, error: null }, 404, 'not_found', null],
    [{ data: { allowed: false, code: 'conflict', reason: 'A reply is already in progress.' }, error: null }, 409, 'conflict', null],
    [{ data: null, error: { message: 'connection refused' } }, 503, 'database_down', null],
    [{ data: 'not-an-object', error: null }, 503, 'database_down', null],
  ]
  for (const [result, status, code, extra] of cases) {
    chatRoute.reset()
    const fake = makeOwner({ start: () => result })
    setOwner(chatRoute, fake)
    await withFetch(async () => { throw new Error('model call must not run') }, async (calls) => {
      const response = await chatRoute.handler(chatRequest({ prompt: 'hi' }))
      assert.equal(response.status, status)
      assert.match(response.headers.get('content-type') ?? '', /application\/json/)
      const body = await response.json()
      assert.equal(body.code, code)
      assert.ok(body.error)
      assert.ok(body.nextStep)
      if (extra) extra(body)
      assert.equal(calls.length, 0)
    })
  }
})

test('chat route releases the hold and returns 409 when context cannot be built', async () => {
  chatRoute.reset()
  const fake = makeOwner({
    messages: [
      { id: PREV_USER_ID, role: 'user', content: 'Earlier' },
      { id: PREV_ASSIST_ID, role: 'assistant', content: 'Answer' },
    ],
  })
  setOwner(chatRoute, fake)
  await withFetch(async () => { throw new Error('model call must not run') }, async (calls) => {
    const response = await chatRoute.handler(chatRequest({ prompt: 'hi' }))
    assert.equal(response.status, 409)
    const body = await response.json()
    assert.equal(body.code, 'conflict')
    assert.equal(body.error, 'Only the newest message can be answered.')
    assert.equal(calls.length, 0)
    const fail = rpcCalls(fake, 'buddy_fail_chat_turn')
    assert.equal(fail.length, 1)
    assert.deepEqual(fail[0].args, { p_reservation_id: RES_ID })
  })
})

// --- Streaming success, fallback, retry, failure ---

test('chat route streams Groq text, saves both sides through RPCs and logs real usage cost', async () => {
  chatRoute.reset()
  const fake = makeOwner({
    messages: defaultMessages('hi'),
  })
  setOwner(chatRoute, fake)
  await withFetch(
    (url) => {
      assert.equal(url, 'https://api.groq.com/openai/v1/chat/completions')
      return groqStream(['Hello', ' world'], GROQ_USAGE)
    },
    async (calls) => {
      const response = await chatRoute.handler(chatRequest({ prompt: 'hi' }))
      assert.equal(response.status, 200)
      assert.match(response.headers.get('content-type') ?? '', /text\/event-stream/)
      const events = parseSse(await response.text())
      const names = events.map((event) => event.event)
      assert.equal(names[0], 'start')
      assert.equal(names[names.length - 1], 'done')
      assert.equal(events.filter((event) => event.event === 'delta').map((event) => event.data.text).join(''), 'Hello world')
      assert.ok(!names.includes('error'))

      const startEvent = events.find((event) => event.event === 'start').data
      assert.equal(startEvent.conversationId, CONV_ID)
      assert.equal(startEvent.userMessageId, USER_MSG_ID)
      const done = events.find((event) => event.event === 'done').data
      assert.equal(done.assistantMessageId, ASSIST_ID)
      assert.equal(done.provider, 'groq')
      assert.equal(done.model, 'groq/openai/gpt-oss-120b')
      assert.equal(done.costUsd, 0.0011)
      assert.equal(done.estimated, false)
      assert.equal(done.stopped, false)
      assert.equal(done.fallbackFrom, null)

      const start = rpcCalls(fake, 'buddy_start_chat_turn')[0].args
      assert.deepEqual(start, {
        p_conversation_id: null,
        p_prompt: 'hi',
        p_title: 'hi',
        p_estimate_usd: 0.001,
        p_retry_of: null,
      })
      const finish = rpcCalls(fake, 'buddy_finish_chat_turn')[0].args
      assert.equal(finish.p_reservation_id, RES_ID)
      assert.equal(finish.p_conversation_id, CONV_ID)
      assert.equal(finish.p_reply, 'Hello world')
      assert.equal(finish.p_requested_provider, 'groq')
      assert.equal(finish.p_provider, 'groq')
      assert.equal(finish.p_model, 'groq/openai/gpt-oss-120b')
      assert.equal(finish.p_input_tokens, 1000)
      assert.equal(finish.p_output_tokens, 1000)
      assert.equal(finish.p_cost_usd, 0.0011)
      assert.equal(finish.p_cost_estimated, false)
      assert.equal(finish.p_fallback_from, null)
      assert.equal(finish.p_stopped, false)
      assert.equal(rpcCalls(fake, 'buddy_fail_chat_turn').length, 0)

      assert.equal(calls.length, 1)
      const providerBody = JSON.parse(calls[0].init.body)
      assert.equal(providerBody.model, 'openai/gpt-oss-120b')
      assert.equal(providerBody.stream, true)
      assert.equal(providerBody.stream_options.include_usage, true)
      assert.equal(calls[0].init.headers.Authorization, 'Bearer groq-test-key')
      assert.deepEqual(providerBody.messages.at(-1), { role: 'user', content: 'hi' })
      assert.equal(queryCalls(fake, 'buddy_task_events', 'insert').length, 0)
    },
  )
})

test('chat route uses the saved conversation id for follow-ups and keeps only the newest 20 turns in context', async () => {
  chatRoute.reset()
  const many = [
    ...Array.from({ length: 25 }, (_, index) => ({
      id: `00000000-0000-4000-8000-${String(index + 100).padStart(12, '0')}`,
      role: index % 2 === 0 ? 'user' : 'assistant',
      content: `turn ${index}`,
    })),
    { id: USER_MSG_ID, role: 'user', content: 'newest question' },
  ]
  const fake = makeOwner({ messages: many })
  setOwner(chatRoute, fake)
  await withFetch(
    () => groqStream(['answer'], GROQ_USAGE),
    async (calls) => {
      const response = await chatRoute.handler(chatRequest({ prompt: 'newest question', conversationId: CONV_ID }))
      assert.equal(response.status, 200)
      await response.text()
      const start = rpcCalls(fake, 'buddy_start_chat_turn')[0].args
      assert.equal(start.p_conversation_id, CONV_ID)
      const sent = JSON.parse(calls[0].init.body)
      assert.ok(sent.messages.length <= 20)
      assert.deepEqual(sent.messages.at(-1), { role: 'user', content: 'newest question' })
      assert.equal(sent.messages.some((message) => message.content === 'turn 0'), false)
    },
  )
})

test('chat route retries the newest user message without sending a second prompt', async () => {
  chatRoute.reset()
  const fake = makeOwner({ messages: defaultMessages('Earlier question') })
  setOwner(chatRoute, fake)
  await withFetch(
    () => groqStream(['Retried'], GROQ_USAGE),
    async (calls) => {
      const response = await chatRoute.handler(chatRequest({ conversationId: CONV_ID, retryOf: USER_MSG_ID }))
      assert.equal(response.status, 200)
      const events = parseSse(await response.text())
      assert.equal(events.find((event) => event.event === 'done').data.provider, 'groq')
      const start = rpcCalls(fake, 'buddy_start_chat_turn')[0].args
      assert.equal(start.p_conversation_id, CONV_ID)
      assert.equal(start.p_prompt, null)
      assert.equal(start.p_retry_of, USER_MSG_ID)
      const providerBody = JSON.parse(calls[0].init.body)
      assert.equal(providerBody.messages.at(-1).content, 'Earlier question')
      assert.ok(!providerBody.messages.some((message) => message.content === null))
    },
  )
})

test('a failed Groq call falls back to Google and logs a prompt-free model_error', async () => {
  chatRoute.reset()
  const secretPrompt = 'SECRET_PROMPT_123'
  const fake = makeOwner({ messages: defaultMessages(secretPrompt) })
  setOwner(chatRoute, fake)
  await withFetch(
    (url) => {
      if (url.includes('api.groq.com')) return jsonResponse({ error: { message: 'groq is down' } }, 500)
      if (url.includes('generativelanguage.googleapis.com')) return googleStream(['Hello from ', 'Google'], GOOGLE_USAGE)
      throw new Error(`unexpected fetch ${url}`)
    },
    async (calls) => {
      const response = await chatRoute.handler(chatRequest({ prompt: secretPrompt }))
      assert.equal(response.status, 200)
      const events = parseSse(await response.text())
      assert.equal(events.filter((event) => event.event === 'delta').map((event) => event.data.text).join(''), 'Hello from Google')
      const done = events.find((event) => event.event === 'done').data
      assert.equal(done.provider, 'google')
      assert.equal(done.fallbackFrom, 'groq')
      assert.equal(done.model, 'google/gemini-3.8-flash')
      assert.equal(done.costUsd, 0.0064)
      assert.equal(done.estimated, false)

      assert.equal(calls.length, 2)
      assert.equal(calls[0].url, 'https://api.groq.com/openai/v1/chat/completions')
      assert.match(calls[1].url, /\/models\/gemini-3\.8-flash:streamGenerateContent\?alt=sse/)
      assert.equal(calls[1].init.headers['x-goog-api-key'], 'google-test-key')
      assert.equal(calls[1].url.includes('google-test-key'), false)

      const finish = rpcCalls(fake, 'buddy_finish_chat_turn')[0].args
      assert.equal(finish.p_requested_provider, 'groq')
      assert.equal(finish.p_provider, 'google')
      assert.equal(finish.p_fallback_from, 'groq')
      assert.equal(finish.p_cost_usd, 0.0064)

      const logged = queryCalls(fake, 'buddy_task_events', 'insert')
      assert.equal(logged.length, 1)
      assert.equal(logged[0].payload.event_type, 'model_error')
      assert.equal(logged[0].payload.owner_id, OWNER_ID)
      assert.equal(logged[0].payload.payload.provider, 'groq')
      assert.equal(logged[0].payload.payload.code, 'http')
      assert.equal(JSON.stringify(logged[0].payload).includes(secretPrompt), false)
      assert.equal('prompt' in logged[0].payload.payload, false)
    },
  )
})

test('both providers failing emits provider_down with a retry id, releases the hold and logs no prompt', async () => {
  chatRoute.reset()
  const secretPrompt = 'SECRET_PROMPT_456'
  const fake = makeOwner({ messages: defaultMessages(secretPrompt) })
  setOwner(chatRoute, fake)
  await withFetch(
    () => jsonResponse({ error: { message: 'provider down' } }, 500),
    async (calls) => {
      const response = await chatRoute.handler(chatRequest({ prompt: secretPrompt }))
      assert.equal(response.status, 200)
      const events = parseSse(await response.text())
      assert.ok(!events.some((event) => event.event === 'done'))
      const errorEvent = events.find((event) => event.event === 'error').data
      assert.equal(errorEvent.code, 'provider_down')
      assert.equal(errorEvent.error, 'Both model providers failed.')
      assert.match(errorEvent.nextStep, /Retry/)
      assert.equal(errorEvent.conversationId, CONV_ID)
      assert.equal(errorEvent.userMessageId, USER_MSG_ID)
      assert.equal(errorEvent.retryOf, USER_MSG_ID)
      assert.equal(calls.length, 2)

      const fail = rpcCalls(fake, 'buddy_fail_chat_turn')
      assert.equal(fail.length, 1)
      assert.deepEqual(fail[0].args, { p_reservation_id: RES_ID })
      assert.equal(rpcCalls(fake, 'buddy_finish_chat_turn').length, 0)

      const logged = queryCalls(fake, 'buddy_task_events', 'insert')
      assert.equal(logged.length, 2)
      assert.deepEqual(logged.map((call) => call.payload.payload.provider), ['groq', 'google'])
      for (const call of logged) {
        assert.equal(JSON.stringify(call.payload).includes(secretPrompt), false)
        assert.equal('prompt' in call.payload.payload, false)
      }
    },
  )
})

test('a failed finish RPC releases the hold and emits database_down', async () => {
  chatRoute.reset()
  const fake = makeOwner({
    finish: () => ({ data: null, error: { message: 'insert failed' } }),
  })
  setOwner(chatRoute, fake)
  await withFetch(
    () => groqStream(['partial'], GROQ_USAGE),
    async () => {
      const response = await chatRoute.handler(chatRequest({ prompt: 'hi' }))
      const events = parseSse(await response.text())
      assert.ok(!events.some((event) => event.event === 'done'))
      const errorEvent = events.find((event) => event.event === 'error').data
      assert.equal(errorEvent.code, 'database_down')
      assert.match(errorEvent.error, /could not save/i)
      assert.equal(rpcCalls(fake, 'buddy_fail_chat_turn').length, 1)
    },
  )
})

test('a mid-stream provider failure saves the partial reply and does not fall back', async () => {
  chatRoute.reset()
  const fake = makeOwner({ messages: defaultMessages('hi') })
  setOwner(chatRoute, fake)
  const chunk = `data: ${JSON.stringify({ choices: [{ delta: { content: 'Partial ' } }] })}\n\n`
  await withFetch(
    (url) => {
      if (!url.includes('api.groq.com')) throw new Error('must not fall back after text was streamed')
      let sent = false
      const body = new ReadableStream({
        pull(controller) {
          if (!sent) {
            sent = true
            controller.enqueue(encoder.encode(chunk))
            return
          }
          controller.error(new Error('connection reset'))
        },
      })
      return new Response(body, { status: 200, headers: { 'Content-Type': 'text/event-stream' } })
    },
    async (calls) => {
      const response = await chatRoute.handler(chatRequest({ prompt: 'hi' }))
      const events = parseSse(await response.text())
      assert.equal(calls.length, 1)
      assert.ok(!events.some((event) => event.event === 'done'))
      const errorEvent = events.find((event) => event.event === 'error').data
      assert.equal(errorEvent.code, 'provider_interrupted')
      assert.match(errorEvent.error, /Groq stopped/)
      assert.match(errorEvent.nextStep, /partial reply was saved/)
      const finish = rpcCalls(fake, 'buddy_finish_chat_turn')[0].args
      assert.equal(finish.p_reply, 'Partial ')
      assert.equal(finish.p_stopped, true)
      assert.equal(rpcCalls(fake, 'buddy_fail_chat_turn').length, 0)
      assert.equal(queryCalls(fake, 'buddy_task_events', 'insert').length, 1)
    },
  )
})

test('Stop aborts the provider stream, saves the partial reply and sends done with stopped', async () => {
  chatRoute.reset()
  const fake = makeOwner({ messages: defaultMessages('hi') })
  setOwner(chatRoute, fake)
  const abortController = new AbortController()
  const chunk = `data: ${JSON.stringify({ choices: [{ delta: { content: 'Stopped partial' } }] })}\n\n`
  await withFetch(
    (_url, init) => {
      const body = new ReadableStream({
        start(controller) {
          controller.enqueue(encoder.encode(chunk))
          init.signal.addEventListener('abort', () => {
            try { controller.error(new DOMException('Aborted', 'AbortError')) } catch { /* already closed */ }
          })
        },
      })
      return new Response(body, { status: 200, headers: { 'Content-Type': 'text/event-stream' } })
    },
    async () => {
      const response = await chatRoute.handler(chatRequest({ prompt: 'hi' }, { signal: abortController.signal }))
      const reader = response.body.getReader()
      const decoder = new TextDecoder()
      let raw = ''
      let aborted = false
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        raw += decoder.decode(value, { stream: true })
        if (!aborted && raw.includes('event: delta')) {
          aborted = true
          abortController.abort()
        }
      }
      raw += decoder.decode()
      assert.equal(aborted, true)
      const events = parseSse(raw)
      const doneEvent = events.find((event) => event.event === 'done')
      assert.ok(doneEvent, `expected a done event, got ${raw}`)
      assert.equal(doneEvent.data.stopped, true)
      assert.equal(doneEvent.data.assistantMessageId, ASSIST_ID)
      const finish = rpcCalls(fake, 'buddy_finish_chat_turn')
      assert.equal(finish.length, 1)
      assert.equal(finish[0].args.p_stopped, true)
      assert.equal(finish[0].args.p_reply, 'Stopped partial')
      assert.equal(rpcCalls(fake, 'buddy_fail_chat_turn').length, 0)
    },
  )
})
