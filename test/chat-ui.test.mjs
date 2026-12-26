import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { chatErrorMessage } from '../src/lib/chatError.ts'

assert.equal(fs.existsSync('src/App.tsx'), false)

test('a paused 503 with the server message shows it without a duplicate next step', () => {
  const message = 'Buddy is paused. Turn off the kill switch in settings to resume.'
  assert.equal(chatErrorMessage(503, { error: message, paused: true }), message)
})

test('a paused 503 without a server message shows the paused fallback and next step', () => {
  const shown = chatErrorMessage(503, { paused: true })
  assert.match(shown, /paused/i)
  assert.match(shown, /kill switch/i)
})

test('a hosting 503 without the paused flag does not show paused text', () => {
  for (const body of [null, {}, { error: 'Service Unavailable' }]) {
    assert.doesNotMatch(chatErrorMessage(503, body), /paused|kill switch/i)
  }
})

test('a budget 429 shows the server message plus the next step', () => {
  const message = 'Daily model budget reached. Model calls resume after the daily reset.'
  const shown = chatErrorMessage(429, { error: message, budget_exceeded: true })
  assert.ok(shown.startsWith(message))
  assert.match(shown, /daily reset/i)
})

test('a budget 429 without a server message shows the budget fallback', () => {
  const shown = chatErrorMessage(429, { budget_exceeded: true })
  assert.match(shown, /budget/i)
  assert.match(shown, /daily reset/i)
})

test('a hosting 429 without the budget flag does not show budget text', () => {
  for (const body of [null, {}, { error: 'Too Many Requests' }]) {
    assert.doesNotMatch(chatErrorMessage(429, body), /budget/i)
  }
})

test('signed out shows the error and the next step', () => {
  assert.equal(
    chatErrorMessage(401, { code: 'signed_out', error: 'You are signed out.', nextStep: 'Sign in with Google again.' }),
    'You are signed out. Sign in with Google again.',
  )
  assert.match(chatErrorMessage(401, null), /signed out/i)
})

test('provider down shows the server error and the next step without an Unable to reach prefix', () => {
  const shown = chatErrorMessage(0, {
    code: 'provider_down',
    error: 'Both model providers failed.',
    nextStep: 'Try again in a few minutes, or press Retry.',
  })
  assert.equal(shown, 'Both model providers failed. Try again in a few minutes, or press Retry.')
  assert.doesNotMatch(shown, /Unable to reach/i)
})

test('database down shows the server error and the next step', () => {
  const shown = chatErrorMessage(503, {
    code: 'database_down',
    error: 'Buddy cannot reach its database right now.',
    nextStep: 'Try again in a moment.',
  })
  assert.equal(shown, 'Buddy cannot reach its database right now. Try again in a moment.')
})

test('other failures still show real text and a next step', () => {
  const shown = chatErrorMessage(502, { error: 'Groq request failed.' })
  assert.match(shown, /Groq request failed\./)
  assert.match(shown, /Try again/)
  const fallback = chatErrorMessage(500, null)
  assert.match(fallback, /right now/i)
  assert.match(fallback, /Try again/)
})

test('network failures say Buddy could not be reached and what to do', () => {
  assert.equal(chatErrorMessage(0, { code: 'network' }), 'Buddy could not be reached. Check your connection and try again.')
})

test('the shell only shows destinations that work and has no disabled placeholder action', () => {
  const destinations = fs.readFileSync('src/components/shell/destinations.ts', 'utf8')
  assert.match(destinations, /href: '\/chat'/)
  assert.doesNotMatch(destinations, /href: '\/(today|work|code|library|settings)'/)
  const shell = fs.readFileSync('src/components/shell/AppShell.tsx', 'utf8')
  assert.doesNotMatch(shell, /href="\/(today|work|code|library|settings)"/)
  const switcher = fs.readFileSync('src/components/shell/ProjectSwitcher.tsx', 'utf8')
  assert.doesNotMatch(switcher, /disabled|Coming in U5/)
})
