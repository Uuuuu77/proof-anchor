// Deployed smoke test for Buddy P0.
//
// Usage:
//   SMOKE_ACCESS_TOKEN="<owner access token>" npm run smoke -- https://proof-anchor.vercel.app
//
// Fails unless:
//   1. Unauthenticated requests get 401.
//   2. An authenticated test message streams text and creates exactly 2 new
//      message rows (user + assistant) in a new conversation.
//
// The token is read from the environment only. It is never written to disk or
// printed. Use a fresh session token for the owner account and do not commit it.

const args = process.argv.slice(2)
const base = (args.find((arg) => !arg.startsWith('--')) ?? '').replace(/\/+$/, '')
const token = process.env.SMOKE_ACCESS_TOKEN?.trim() ?? ''

function fail(message) {
  console.error(`smoke FAILED: ${message}`)
  process.exit(1)
}

if (!/^https?:\/\//.test(base)) {
  fail('Pass the deployed URL: npm run smoke -- https://proof-anchor.vercel.app')
}
if (!token) {
  fail('SMOKE_ACCESS_TOKEN is required. Never commit the test session.')
}

const authHeaders = { Authorization: `Bearer ${token}` }
const prompt = `Smoke test ${new Date().toISOString()}. Reply with the single word OK.`

function safeBody(text) {
  return String(text ?? '').replace(/\s+/g, ' ').slice(0, 240)
}

function parseSse(text) {
  const events = []
  const blocks = text.replace(/\r\n/g, '\n').split('\n\n')
  for (const block of blocks) {
    if (!block.trim()) continue
    let event = 'message'
    const dataLines = []
    for (const line of block.split('\n')) {
      if (line.startsWith('event:')) event = line.slice(6).trim()
      else if (line.startsWith('data:')) dataLines.push(line.slice(5).trimStart())
    }
    if (!dataLines.length) continue
    try {
      events.push({ event, data: JSON.parse(dataLines.join('\n')) })
    } catch {
      // Ignore a malformed block; the required events below still have to appear.
    }
  }
  return events
}

async function request(path, init = {}) {
  try {
    return await fetch(`${base}${path}`, { cache: 'no-store', ...init })
  } catch {
    fail(`Could not reach ${base}${path}.`)
  }
}

// 1. Unauthenticated requests must get 401.
{
  const response = await request('/api/workspace/conversations')
  if (response.status !== 401) fail(`Unauthenticated conversations returned ${response.status}, expected 401.`)
  const body = await response.json().catch(() => null)
  if (!body || body.code !== 'signed_out') fail('Unauthenticated conversations did not return the signed_out error code.')
}

{
  const response = await request('/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt }),
  })
  if (response.status !== 401) fail(`Unauthenticated chat returned ${response.status}, expected 401.`)
}

// 2. Authenticated test message must stream text and save 2 message rows.
{
  const response = await request('/api/chat', {
    method: 'POST',
    headers: { ...authHeaders, 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt }),
  })
  if (response.status !== 200) {
    const text = await response.text().catch(() => '')
    fail(`Authenticated chat returned ${response.status}: ${safeBody(text)}`)
  }
  if (!(response.headers.get('content-type') ?? '').includes('text/event-stream')) {
    fail('Authenticated chat did not return an event stream.')
  }
  const raw = await response.text()
  const events = parseSse(raw)
  const deltas = events.filter((item) => item.event === 'delta').map((item) => item.data?.text).filter((text) => typeof text === 'string')
  const streamed = deltas.join('')
  if (!streamed.trim()) fail('Chat stream returned no text.')
  const done = events.find((item) => item.event === 'done')
  const streamError = events.find((item) => item.event === 'error')
  if (!done) {
    const detail = streamError ? `${streamError.data?.code ?? 'error'}: ${streamError.data?.error ?? ''} ${streamError.data?.nextStep ?? ''}` : 'no done event'
    fail(`Chat stream ended without a reply (${safeBody(detail)}).`)
  }
  const conversationId = done.data?.conversationId
  const userMessageId = done.data?.userMessageId
  const assistantMessageId = done.data?.assistantMessageId
  if (typeof conversationId !== 'string' || typeof userMessageId !== 'string' || typeof assistantMessageId !== 'string') {
    fail('Chat done event did not include conversation and message ids.')
  }

  const messagesResponse = await request(`/api/workspace/conversations/${conversationId}/messages`, {
    headers: authHeaders,
  })
  if (messagesResponse.status !== 200) {
    fail(`Authenticated message list returned ${messagesResponse.status}.`)
  }
  const rows = await messagesResponse.json().catch(() => null)
  if (!Array.isArray(rows) || rows.length !== 2) {
    fail(`New conversation has ${Array.isArray(rows) ? rows.length : 'invalid'} message rows, expected 2.`)
  }
  const user = rows.find((row) => row.id === userMessageId)
  const assistant = rows.find((row) => row.id === assistantMessageId)
  if (!user || user.role !== 'user' || user.content !== prompt) fail('Saved user message row does not match the prompt.')
  if (!assistant || assistant.role !== 'assistant' || typeof assistant.content !== 'string' || !assistant.content.trim()) {
    fail('Saved assistant message row is missing or empty.')
  }
  console.log(`smoke PASSED: unauthenticated requests got 401; chat streamed ${streamed.length} characters; conversation ${conversationId} saved 2 message rows.`)
}
