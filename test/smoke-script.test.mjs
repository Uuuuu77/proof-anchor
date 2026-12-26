// Behavior test for scripts/smoke.mjs against a local fake app. It proves the
// script fails unless unauthenticated requests get 401 and an authenticated
// chat creates exactly 2 message rows.
import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)
const TOKEN = 'smoke-test-session-token'

function createApp(serverState) {
  return http.createServer((request, response) => {
    const chunks = []
    request.on('data', (chunk) => chunks.push(chunk))
    request.on('end', () => {
      const body = chunks.length ? Buffer.from(Buffer.concat(chunks)).toString('utf8') : ''
      const url = new URL(request.url, 'http://localhost')
      const isAuth = request.headers.authorization === `Bearer ${TOKEN}`
      const sendJson = (status, value) => {
        response.writeHead(status, { 'Content-Type': 'application/json' })
        response.end(JSON.stringify(value))
      }

      if (request.method === 'GET' && url.pathname === '/api/workspace/conversations') {
        if (!isAuth) return sendJson(serverState.unauthStatus ?? 401, { code: 'signed_out', error: 'You are signed out.', nextStep: 'Sign in with Google again.' })
        return sendJson(200, [])
      }

      if (request.method === 'POST' && url.pathname === '/api/chat') {
        if (!isAuth) return sendJson(serverState.unauthStatus ?? 401, { code: 'signed_out', error: 'You are signed out.', nextStep: 'Sign in with Google again.' })
        const parsed = JSON.parse(body)
        serverState.lastPrompt = parsed.prompt
        response.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8' })
        response.write(`event: start\ndata: ${JSON.stringify({ conversationId: 'conv-1', userMessageId: 'user-1' })}\n\n`)
        response.write(`event: delta\ndata: ${JSON.stringify({ text: 'OK' })}\n\n`)
        response.write(`event: done\ndata: ${JSON.stringify({ conversationId: 'conv-1', userMessageId: 'user-1', assistantMessageId: 'assistant-1', provider: 'groq', model: 'groq/openai/gpt-oss-120b' })}\n\n`)
        return response.end()
      }

      if (request.method === 'GET' && url.pathname === '/api/workspace/conversations/conv-1/messages') {
        if (!isAuth) return sendJson(401, { code: 'signed_out' })
        const rows = [
          { id: 'user-1', role: 'user', content: serverState.lastPrompt },
          { id: 'assistant-1', role: 'assistant', content: 'OK', model_used: 'groq/openai/gpt-oss-120b' },
        ]
        return sendJson(200, serverState.oneRow ? rows.slice(0, 1) : rows)
      }

      sendJson(404, { error: 'Not found.' })
    })
  })
}

async function runSmoke(serverState, env = { SMOKE_ACCESS_TOKEN: TOKEN }) {
  const server = createApp(serverState)
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address()
  try {
    const result = await execFileAsync(process.execPath, ['scripts/smoke.mjs', `http://127.0.0.1:${port}/`], {
      encoding: 'utf8',
      env: { ...process.env, ...env },
    })
    return { code: 0, stdout: result.stdout, stderr: result.stderr }
  } catch (error) {
    return { code: error.code ?? 1, stdout: error.stdout ?? '', stderr: error.stderr ?? '' }
  } finally {
    await new Promise((resolve) => server.close(resolve))
  }
}

test('smoke passes when unauthenticated requests get 401 and chat saves 2 rows, and never prints the token', async () => {
  const state = {}
  const result = await runSmoke(state)
  assert.equal(result.code, 0, result.stderr)
  assert.match(result.stdout, /smoke PASSED/)
  assert.match(result.stdout, /conversation conv-1 saved 2 message rows/)
  assert.match(state.lastPrompt, /^Smoke test /)
  assert.equal(result.stdout.includes(TOKEN), false)
  assert.equal(result.stderr.includes(TOKEN), false)
})

test('smoke fails without a test session and never asks for one on the command line', async () => {
  const env = { ...process.env }
  delete env.SMOKE_ACCESS_TOKEN
  const result = await runSmoke({}, env)
  assert.notEqual(result.code, 0)
  assert.match(result.stderr, /SMOKE_ACCESS_TOKEN is required/)
})

test('smoke fails when an unauthenticated request does not return 401', async () => {
  const result = await runSmoke({ unauthStatus: 200 })
  assert.notEqual(result.code, 0)
  assert.match(result.stderr, /expected 401/)
})

test('smoke fails when the new conversation does not save exactly 2 message rows', async () => {
  const result = await runSmoke({ oneRow: true })
  assert.notEqual(result.code, 0)
  assert.match(result.stderr, /expected 2/)
})
