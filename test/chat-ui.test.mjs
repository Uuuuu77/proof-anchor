import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { chatErrorMessage } from '../src/lib/chatError.ts'

const app = fs.readFileSync('src/App.tsx', 'utf8')

test('a paused 503 shows the server message without an "Unable to reach" prefix', () => {
  const message = 'Buddy is paused. Turn off the kill switch in settings to resume.'
  assert.equal(chatErrorMessage(503, { error: message, paused: true }), message)
})

test('a paused 503 without a server message uses the paused fallback', () => {
  const shown = chatErrorMessage(503, { paused: true })
  assert.match(shown, /paused/i)
  assert.match(shown, /kill switch/i)
})

test('a hosting 503 without the paused flag does not show the paused text', () => {
  for (const body of [null, {}, { error: 'Service Unavailable' }]) {
    assert.doesNotMatch(chatErrorMessage(503, body), /paused|kill switch/i)
  }
})

test('a budget 429 shows the server message without an "Unable to reach" prefix', () => {
  const message = 'Daily model budget reached. Model calls resume after the daily reset.'
  assert.equal(chatErrorMessage(429, { error: message, budget_exceeded: true }), message)
})

test('a budget 429 without a server message uses the budget fallback', () => {
  const shown = chatErrorMessage(429, { budget_exceeded: true })
  assert.match(shown, /budget/i)
})

test('a hosting 429 without the budget flag does not show the budget text', () => {
  for (const body of [null, {}, { error: 'Too Many Requests' }]) {
    assert.doesNotMatch(chatErrorMessage(429, body), /budget/i)
  }
})

test('other failures keep the "Unable to reach Buddy right now" message', () => {
  assert.equal(chatErrorMessage(502, { error: 'Groq request failed' }), 'Unable to reach Buddy right now. Groq request failed')
  assert.equal(chatErrorMessage(500, null), 'Unable to reach Buddy right now. Buddy could not answer.')
})

test('the chat screen shows the helper message for a failed reply', () => {
  assert.match(app, /import \{ chatErrorMessage \} from '@\/lib\/chatError'/)
  assert.match(app, /if \(!response\.ok\) throw new Error\(chatErrorMessage\(response\.status, result\)\)/)
  assert.match(app, /content: error instanceof Error \? error\.message :/)
})
