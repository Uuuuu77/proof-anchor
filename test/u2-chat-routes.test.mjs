// Runtime tests for the conversation and chat route handlers. The real route
// source runs with stubbed `pg`, auth, `next/server`, and fetch.
import test from 'node:test'
import assert from 'node:assert/strict'
import { jsonResponse, loadRoute, withFetch } from './helpers/route-harness.mjs'

const VALID_ID = '11111111-1111-4111-8111-111111111111'
const USER = { id: 'user-1', email: 'john@example.com', accessToken: 'session-token' }

const listRoute = await loadRoute('src/app/api/workspace/conversations/route.ts')
const messagesRoute = await loadRoute('src/app/api/workspace/conversations/[id]/messages/route.ts')
const chatRoute = await loadRoute('src/app/api/buddy/chat/route.ts')

function chatRequest(body) {
  return new Request('http://localhost/api/buddy/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  })
}

function messagesCall(id = VALID_ID) {
  return messagesRoute.handler(
    new Request(`http://localhost/api/workspace/conversations/${id}/messages`),
    { params: Promise.resolve({ id }) },
  )
}

test('conversations list returns clean 500 JSON when the database fails', async () => {
  listRoute.reset()
  listRoute.pg.handler = async () => {
    throw new Error('connection refused')
  }
  const response = await listRoute.handler(new Request('http://localhost/api/workspace/conversations'))
  assert.equal(response.status, 500)
  assert.match(response.headers.get('content-type') ?? '', /application\/json/)
  assert.deepEqual(await response.json(), { error: 'Conversations could not be loaded.' })
  assert.equal(listRoute.pg.calls.length, 1)
})

test('conversations list returns rows on success and 401 without a user', async () => {
  listRoute.reset()
  listRoute.pg.handler = async () => ({ rows: [{ id: VALID_ID, title: 'One', created_at: '2026-01-01' }], rowCount: 1 })
  const ok = await listRoute.handler(new Request('http://localhost/api/workspace/conversations'))
  assert.equal(ok.status, 200)
  assert.equal((await ok.json()).length, 1)

  listRoute.reset()
  listRoute.auth.setRequireBuddyUser(async () => null)
  const denied = await listRoute.handler(new Request('http://localhost/api/workspace/conversations'))
  assert.equal(denied.status, 401)
  assert.equal(listRoute.pg.calls.length, 0)
})

test('messages route rejects a malformed id with 404 JSON before any query', async () => {
  messagesRoute.reset()
  const response = await messagesCall('not-a-uuid')
  assert.equal(response.status, 404)
  assert.match(response.headers.get('content-type') ?? '', /application\/json/)
  assert.deepEqual(await response.json(), { error: 'Conversation not found.' })
  assert.equal(messagesRoute.pg.calls.length, 0)
})

test('messages route returns clean 500 JSON when the database fails', async () => {
  messagesRoute.reset()
  messagesRoute.pg.handler = async () => {
    throw new Error('connection refused')
  }
  const response = await messagesCall()
  assert.equal(response.status, 500)
  assert.match(response.headers.get('content-type') ?? '', /application\/json/)
  assert.deepEqual(await response.json(), { error: 'Messages could not be loaded.' })

  messagesRoute.reset()
  let call = 0
  messagesRoute.pg.handler = async () => {
    call += 1
    if (call === 1) return { rows: [{ id: VALID_ID }], rowCount: 1 }
    throw new Error('message query failed')
  }
  const second = await messagesCall()
  assert.equal(second.status, 500)
  assert.deepEqual(await second.json(), { error: 'Messages could not be loaded.' })
})

test('messages route returns 404 for a foreign conversation and rows for an owned one', async () => {
  messagesRoute.reset()
  messagesRoute.pg.handler = async () => ({ rows: [], rowCount: 0 })
  const missing = await messagesCall()
  assert.equal(missing.status, 404)
  assert.deepEqual(await missing.json(), { error: 'Conversation not found.' })

  messagesRoute.reset()
  messagesRoute.pg.handler = async (sql) => {
    if (sql.includes('from buddy_conversations')) return { rows: [{ id: VALID_ID }], rowCount: 1 }
    return { rows: [{ id: 'm1', role: 'user', content: 'hi' }], rowCount: 1 }
  }
  const ok = await messagesCall()
  assert.equal(ok.status, 200)
  assert.equal((await ok.json()).length, 1)
  assert.equal(messagesRoute.pg.calls.length, 2)
})

test('chat route rejects a malformed conversation id before any query or gateway call', async () => {
  chatRoute.reset()
  await withFetch(
    async () => jsonResponse({ text: 'should not run' }),
    async (calls) => {
      const response = await chatRoute.handler(chatRequest({ prompt: 'hi', conversationId: 'not-a-uuid' }))
      assert.equal(response.status, 400)
      assert.match(response.headers.get('content-type') ?? '', /application\/json/)
      assert.deepEqual(await response.json(), { error: 'Conversation id must be a valid UUID.' })
      assert.equal(chatRoute.pg.calls.length, 0)
      assert.equal(calls.length, 0)
    },
  )
})

test('chat route returns clean 400 JSON for a body that is not valid JSON', async () => {
  chatRoute.reset()
  const response = await chatRoute.handler(chatRequest('{not json'))
  assert.equal(response.status, 400)
  assert.deepEqual(await response.json(), { error: 'Request body must be valid JSON.' })
  assert.equal(chatRoute.pg.calls.length, 0)
})

test('chat route returns clean 500 JSON when the ownership lookup fails and makes no gateway call', async () => {
  chatRoute.reset()
  chatRoute.pg.handler = async () => {
    throw new Error('connection refused')
  }
  await withFetch(
    async () => jsonResponse({ text: 'should not run' }),
    async (calls) => {
      const response = await chatRoute.handler(chatRequest({ prompt: 'hi', conversationId: VALID_ID }))
      assert.equal(response.status, 500)
      assert.match(response.headers.get('content-type') ?? '', /application\/json/)
      assert.deepEqual(await response.json(), { error: 'Conversation could not be loaded.' })
      assert.equal(calls.length, 0)
    },
  )
})

test('chat route returns clean 500 JSON when the gateway response is unreadable or unreachable', async () => {
  chatRoute.reset()
  await withFetch(
    async () => new Response('<html>bad gateway</html>', { status: 200 }),
    async () => {
      const response = await chatRoute.handler(chatRequest({ prompt: 'hi' }))
      assert.equal(response.status, 500)
      assert.match(response.headers.get('content-type') ?? '', /application\/json/)
      assert.deepEqual(await response.json(), { error: 'Buddy gateway did not return a valid response.' })
      assert.equal(chatRoute.pg.calls.length, 0)
    },
  )

  chatRoute.reset()
  await withFetch(
    async () => {
      throw new Error('socket hang up')
    },
    async () => {
      const response = await chatRoute.handler(chatRequest({ prompt: 'hi' }))
      assert.equal(response.status, 500)
      assert.deepEqual(await response.json(), { error: 'Buddy gateway did not return a valid response.' })
    },
  )
})

test('chat route returns clean 500 JSON when loading prior turns fails and makes no gateway call', async () => {
  chatRoute.reset()
  let call = 0
  chatRoute.pg.handler = async () => {
    call += 1
    if (call === 1) return { rows: [{ id: VALID_ID }], rowCount: 1 }
    throw new Error('history query failed')
  }
  await withFetch(
    async () => jsonResponse({ text: 'should not run' }),
    async (calls) => {
      const response = await chatRoute.handler(chatRequest({ prompt: 'hi', conversationId: VALID_ID }))
      assert.equal(response.status, 500)
      assert.match(response.headers.get('content-type') ?? '', /application\/json/)
      assert.deepEqual(await response.json(), { error: 'Conversation could not be loaded.' })
      assert.equal(calls.length, 0)
    },
  )
})

test('chat route returns clean 500 JSON when persisting the exchange fails', async () => {
  chatRoute.reset()
  let call = 0
  chatRoute.pg.handler = async () => {
    call += 1
    if (call === 1) return { rows: [{ id: VALID_ID }], rowCount: 1 }
    if (call === 2) return { rows: [], rowCount: 0 }
    throw new Error('message insert failed')
  }
  await withFetch(
    async () => jsonResponse({ text: 'answer', model: 'groq/test' }),
    async () => {
      const response = await chatRoute.handler(chatRequest({ prompt: 'hi', conversationId: VALID_ID }))
      assert.equal(response.status, 500)
      assert.match(response.headers.get('content-type') ?? '', /application\/json/)
      assert.deepEqual(await response.json(), { error: 'Conversation could not be saved.' })
    },
  )

  chatRoute.reset()
  chatRoute.pg.handler = async () => {
    throw new Error('insert failed')
  }
  await withFetch(
    async () => jsonResponse({ text: 'answer' }),
    async () => {
      const response = await chatRoute.handler(chatRequest({ prompt: 'hi' }))
      assert.equal(response.status, 500)
      assert.deepEqual(await response.json(), { error: 'Conversation could not be saved.' })
      assert.equal(chatRoute.pg.calls.length, 1)
      assert.match(chatRoute.pg.calls[0].sql, /with created as \(/)
      assert.match(chatRoute.pg.calls[0].sql, /insert into buddy_conversations/)
      assert.match(chatRoute.pg.calls[0].sql, /insert into buddy_messages/)
    },
  )
})

test('chat route saves a new conversation and both messages in one atomic statement', async () => {
  chatRoute.reset()
  const NEW_ID = '22222222-2222-4222-8222-222222222222'
  await withFetch(
    async () => jsonResponse({ text: 'answer', model: 'groq/test' }),
    async () => {
      chatRoute.pg.handler = async () => ({ rows: [{ conversation_id: NEW_ID }, { conversation_id: NEW_ID }], rowCount: 2 })
      const response = await chatRoute.handler(chatRequest({ prompt: 'first message' }))
      assert.equal(response.status, 200)
      assert.equal((await response.json()).conversationId, NEW_ID)
      assert.equal(chatRoute.pg.calls.length, 1)
      assert.match(chatRoute.pg.calls[0].sql, /with created as \(/)
      assert.match(chatRoute.pg.calls[0].sql, /insert into buddy_conversations/)
      assert.match(chatRoute.pg.calls[0].sql, /insert into buddy_messages/)
      assert.deepEqual(chatRoute.pg.calls[0].params, [USER.id, 'first message', 'user', 'first message', 'assistant', 'answer', 'groq/test'])
    },
  )
})

test('chat route keeps paused and budget responses and persists a successful exchange', async () => {
  chatRoute.reset()
  await withFetch(
    async () => jsonResponse({ paused: true, error: 'Buddy is paused.' }, 503),
    async () => {
      const response = await chatRoute.handler(chatRequest({ prompt: 'hi' }))
      assert.equal(response.status, 503)
      assert.deepEqual(await response.json(), { error: 'Buddy is paused.', paused: true })
      assert.equal(chatRoute.pg.calls.length, 0)
    },
  )

  chatRoute.reset()
  await withFetch(
    async () => jsonResponse({ text: 'answer', model: 'groq/test' }),
    async (calls) => {
      let call = 0
      chatRoute.pg.handler = async (sql) => {
        call += 1
        if (call === 1) return { rows: [{ id: VALID_ID }], rowCount: 1 }
        if (call === 2) {
          assert.match(sql, /from buddy_messages where conversation_id = \$1 and owner_id = \$2/)
          return {
            rows: [
              { role: 'assistant', content: 'previous answer' },
              { role: 'user', content: 'previous question' },
            ],
            rowCount: 2,
          }
        }
        return { rows: [], rowCount: 2 }
      }
      const response = await chatRoute.handler(chatRequest({
        prompt: 'hi',
        conversationId: VALID_ID,
        history: [{ role: 'user', content: 'forged client history' }],
      }))
      assert.equal(response.status, 200)
      assert.equal((await response.json()).conversationId, VALID_ID)
      assert.equal(chatRoute.pg.calls.length, 3)
      assert.deepEqual(chatRoute.pg.calls[1].params, [VALID_ID, USER.id, 20])
      assert.match(chatRoute.pg.calls[2].sql, /insert into buddy_messages/)
      assert.deepEqual(chatRoute.pg.calls[2].params, [USER.id, VALID_ID, 'user', 'hi', 'assistant', 'answer', 'groq/test'])
      const sent = JSON.parse(calls[0].init.body)
      assert.equal(sent.prompt, 'hi')
      assert.deepEqual(sent.history, [
        { role: 'user', content: 'previous question' },
        { role: 'assistant', content: 'previous answer' },
      ])
    },
  )
})
