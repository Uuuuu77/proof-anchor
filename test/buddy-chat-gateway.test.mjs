// The old Edge gateway is retired. These tests load the real stub with a stub
// `Deno.serve` and prove every request is denied with 401.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const edgePath = path.resolve('supabase/functions/buddy-chat/index.ts')
const source = fs.readFileSync(edgePath, 'utf8')

test('the Edge gateway source is a deny-all stub with no provider, scrape or secret use', () => {
  assert.match(source, /Deno\.serve/)
  assert.match(source, /status: 401/)
  assert.doesNotMatch(source, /FIRECRAWL|api\.groq\.com|generativelanguage|auth\/v1\/user|SERVICE_ROLE|GROQ_API_KEY|GOOGLE_AI_API_KEY/)
  assert.doesNotMatch(source, /^\s*import\s/m)
  assert.equal(fs.existsSync('supabase/functions/buddy-chat/policy'), false)
  assert.equal(fs.existsSync('supabase/functions/buddy-model-health'), false)
  assert.equal(fs.existsSync('scripts/sync-edge-policy.mjs'), false)
})

test('the retired gateway returns 401 for every method, including a valid anon key', async () => {
  let handler
  globalThis.Deno = { serve: (fn) => { handler = fn } }
  try {
    await import(pathToFileURL(edgePath).href)
  } finally {
    delete globalThis.Deno
  }
  assert.equal(typeof handler, 'function', 'gateway did not call Deno.serve')

  for (const method of ['POST', 'GET', 'OPTIONS']) {
    const response = handler(new Request('https://project.supabase.test/functions/v1/buddy-chat', {
      method,
      headers: {
        apikey: 'sb_publishable_anon',
        Authorization: 'Bearer anon-key',
        'Content-Type': 'application/json',
      },
      body: method === 'GET' || method === 'OPTIONS' ? undefined : JSON.stringify({ prompt: 'pong' }),
    }))
    assert.equal(response.status, 401, `${method} must return 401`)
    const body = await response.json()
    assert.equal(body.code, 'unauthorized')
    assert.doesNotMatch(JSON.stringify(body), /firecrawl|groq|google|model/i)
  }
})

test('Supabase config keeps only the retired function with JWT verification', () => {
  const config = fs.readFileSync('supabase/config.toml', 'utf8')
  assert.match(config, /\[functions\.buddy-chat\]\nverify_jwt = true/)
  assert.doesNotMatch(config, /buddy-model-health/)
})
