import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { chatErrorMessage } from '../src/lib/chatError.ts'

const app = fs.readFileSync('src/App.tsx', 'utf8')
const route = fs.readFileSync('src/app/api/buddy/chat/route.ts', 'utf8')

test('a paused 503 shows the server paused message without an "Unable to reach" prefix', () => {
  const message = 'Buddy is paused. Turn off the kill switch in settings to resume.'
  const shown = chatErrorMessage(503, { error: message, paused: true })
  assert.equal(shown, message)
  assert.match(shown, /paused/i)
  assert.match(shown, /kill switch/i)
  assert.doesNotMatch(shown, /Unable to reach/)
})

test('a paused 503 with an empty body still shows a clear paused message', () => {
  for (const body of [null, {}, { paused: true }]) {
    const shown = chatErrorMessage(503, body)
    assert.match(shown, /paused/i)
    assert.match(shown, /kill switch/i)
    assert.match(shown, /Settings/)
  }
})

test('a budget 429 shows the server budget message without an "Unable to reach" prefix', () => {
  const message = 'Daily model budget reached. Model calls resume after the daily reset.'
  const shown = chatErrorMessage(429, { error: message, budget_exceeded: true })
  assert.equal(shown, message)
  assert.match(shown, /budget/i)
  assert.doesNotMatch(shown, /Unable to reach/)
})

test('a budget 429 with an empty body still shows a clear budget message', () => {
  for (const body of [null, {}, { budget_exceeded: true }]) {
    const shown = chatErrorMessage(429, body)
    assert.match(shown, /budget/i)
    assert.doesNotMatch(shown, /Unable to reach/)
  }
})

test('other failures keep the "Unable to reach Buddy right now" message', () => {
  assert.equal(chatErrorMessage(502, { error: 'Groq request failed' }), 'Unable to reach Buddy right now. Groq request failed')
  assert.equal(chatErrorMessage(500, null), 'Unable to reach Buddy right now. Buddy could not answer.')
})

test('the route returns the paused and budget flags the UI helper reads', () => {
  assert.match(route, /paused: true/)
  assert.match(route, /budget_exceeded: true/)
  assert.match(route, /status: 503/)
  assert.match(route, /status: 429/)
})

test('the chat screen renders the helper message for a failed reply', () => {
  assert.match(app, /import \{ chatErrorMessage \} from '@\/lib\/chatError'/)
  assert.match(app, /const result = await response\.json\(\)\.catch\(\(\) => null\)/)
  assert.match(app, /if \(!response\.ok\) throw new Error\(chatErrorMessage\(response\.status, result\)\)/)
  assert.match(app, /catch \(error\) \{ setMessages\(\(current\) => \[\.\.\.current, \{ role: 'assistant', content: error instanceof Error \? error\.message :/)
  assert.match(app, /messages\.map\(\(message, index\) => <div className=\{`message \$\{message\.role\}`\} key=\{`\$\{message\.role\}-\$\{index\}`\}><span>\{message\.role === 'user' \? 'you' : 'buddy'\}<\/span><p>\{message\.content\}<\/p><\/div>\)/)
})
