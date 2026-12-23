import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {
  BUDDY_APP_HOST,
  SANDBOX_EGRESS_HOSTS,
  SANDBOX_PROVIDER,
} from '../src/lib/policy/sandbox.ts'
import {
  BROKER_URL,
  buildBrokerRequest,
  buildSandboxStartSpec,
  runSandboxTask,
  sendBrokerRequest,
} from '../src/lib/sandboxRunner.ts'

const BROKER_TOKEN = 'broker_test_token_123'
const GROQ = 'gsk_provider_secret_456'
const GOOGLE = 'AIza_provider_secret_789'

const envSource = {
  PATH: '/usr/bin',
  HOME: '/sandbox',
  BUDDY_BROKER_TOKEN: BROKER_TOKEN,
  GROQ_API_KEY: GROQ,
  GOOGLE_AI_API_KEY: GOOGLE,
  SUPABASE_SERVICE_ROLE_KEY: 'service_secret',
  DATABASE_URL: 'postgres://user:pass@host/db',
  GITHUB_TOKEN: 'ghp_secret',
}

const validRequest = {
  provider: 'groq',
  url: 'https://api.groq.com/openai/v1/chat/completions',
  dataClass: 'P1',
  payload: { model: 'llama-3.3-70b-versatile', messages: [{ role: 'user', content: 'hello' }] },
}

function fakeClient(fetchImpl) {
  const started = []
  let stopped = 0
  return {
    started,
    get stopped() {
      return stopped
    },
    async start(spec) {
      started.push(spec)
      return {
        callBroker: (request) => sendBrokerRequest(request, fetchImpl),
        stop: async () => {
          stopped += 1
        },
      }
    },
  }
}

test('sandbox start spec uses the egress allowlist and allowlisted env with no provider keys', () => {
  const built = buildSandboxStartSpec({ envSource, taskId: 'task-1' })
  assert.equal(built.ok, true)
  const { spec } = built
  assert.equal(spec.provider, SANDBOX_PROVIDER)
  assert.equal(spec.provider, 'vercel-sandbox')
  assert.equal(spec.brokerUrl, BROKER_URL)
  assert.equal(spec.brokerUrl, `https://${BUDDY_APP_HOST}/api/buddy/broker`)
  assert.deepEqual(spec.egress.allowedHosts, SANDBOX_EGRESS_HOSTS)
  assert.equal(spec.egress.allowHttp, false)
  assert.ok(spec.egress.allowedHosts.includes(BUDDY_APP_HOST))
  assert.equal(spec.egress.allowedHosts.includes('example.com'), false)

  assert.equal(spec.env.PATH, '/usr/bin')
  assert.equal(spec.env.BUDDY_TASK_ID, 'task-1')
  assert.equal(spec.env.BUDDY_WORKDIR, '/sandbox/task-1')
  assert.equal(spec.env.BUDDY_BROKER_TOKEN, BROKER_TOKEN)

  const dump = JSON.stringify(spec.env)
  for (const secret of [GROQ, GOOGLE, 'service_secret', 'ghp_secret', 'postgres://']) {
    assert.equal(dump.includes(secret), false, `leaked ${secret} in sandbox env`)
  }
  for (const key of ['GROQ_API_KEY', 'GOOGLE_AI_API_KEY', 'DATABASE_URL', 'GITHUB_TOKEN', 'SUPABASE_SERVICE_ROLE_KEY']) {
    assert.equal(key in spec.env, false, `leaked ${key} in sandbox env`)
  }
})

test('sandbox start spec fails closed without a broker token or with a broker URL outside egress', () => {
  const noToken = buildSandboxStartSpec({ envSource: { PATH: '/usr/bin' }, taskId: 'task-1' })
  assert.equal(noToken.ok, false)
  assert.equal(noToken.status, 503)

  const badBroker = buildSandboxStartSpec({
    envSource,
    taskId: 'task-1',
    brokerUrl: 'https://evil.example/api/buddy/broker',
  })
  assert.equal(badBroker.ok, false)
  assert.equal(badBroker.status, 403)

  const badTask = buildSandboxStartSpec({ envSource, taskId: '' })
  assert.equal(badTask.ok, false)
  assert.equal(badTask.status, 400)
})

test('sandbox task calls the broker from the sandbox with the broker token and no provider key', async () => {
  const calls = []
  const fetchImpl = async (url, init = {}) => {
    calls.push({ url, init })
    return new Response(JSON.stringify({ choices: [{ message: { content: 'ok' } }] }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    })
  }
  const client = fakeClient(fetchImpl)
  const result = await runSandboxTask({
    client,
    envSource,
    taskId: 'task-42',
    request: validRequest,
  })

  assert.equal(result.status, 200)
  assert.equal(result.body.choices[0].message.content, 'ok')
  assert.equal(client.started.length, 1)
  assert.equal(client.stopped, 1)
  assert.equal(client.started[0].brokerUrl, BROKER_URL)
  assert.deepEqual(client.started[0].egress.allowedHosts, SANDBOX_EGRESS_HOSTS)

  assert.equal(calls.length, 1)
  assert.equal(calls[0].url, BROKER_URL)
  assert.equal(calls[0].init.method, 'POST')
  assert.equal(calls[0].init.redirect, 'error')
  assert.equal(calls[0].init.headers['x-buddy-broker-token'], BROKER_TOKEN)
  assert.equal(calls[0].init.headers['Content-Type'], 'application/json')
  const body = JSON.parse(calls[0].init.body)
  assert.equal(body.provider, 'groq')
  assert.equal(body.url, validRequest.url)
  assert.equal(body.dataClass, 'P1')
  assert.equal(body.payload.model, 'llama-3.3-70b-versatile')
  assert.equal('estimatedUsd' in body, false, 'sandbox must not send a cost estimate')

  const sent = JSON.stringify({ headers: calls[0].init.headers, body })
  assert.equal(sent.includes(GROQ), false, 'provider key leaked into the broker request')
  assert.equal(sent.includes(GOOGLE), false, 'provider key leaked into the broker request')
})

test('sandbox task denies P2 and wrong hosts before starting a sandbox', async () => {
  const calls = []
  const client = fakeClient(async (url, init) => {
    calls.push({ url, init })
    return new Response('{}', { status: 200 })
  })

  const p2 = await runSandboxTask({
    client,
    envSource,
    taskId: 'task-p2',
    request: { ...validRequest, dataClass: 'P2' },
  })
  assert.equal(p2.status, 403)
  assert.match(p2.body.error, /P2/)

  const wrongHost = await runSandboxTask({
    client,
    envSource,
    taskId: 'task-host',
    request: { ...validRequest, url: 'https://evil.example/openai/v1/chat/completions' },
  })
  assert.equal(wrongHost.status, 403)

  const badBroker = await runSandboxTask({
    client,
    envSource,
    taskId: 'task-broker',
    brokerUrl: 'https://evil.example/api/buddy/broker',
    request: validRequest,
  })
  assert.equal(badBroker.status, 403)

  assert.equal(client.started.length, 0, 'denied requests must not start a sandbox')
  assert.equal(calls.length, 0, 'denied requests must not reach the broker')
  assert.equal(client.stopped, 0)
})

test('sandbox task passes broker budget errors through and stops the sandbox', async () => {
  const fetchImpl = async () =>
    new Response(JSON.stringify({ error: 'Daily model budget reached.', budget_exceeded: true }), {
      status: 429,
      headers: { 'Content-Type': 'application/json' },
    })
  const client = fakeClient(fetchImpl)
  const result = await runSandboxTask({
    client,
    envSource,
    taskId: 'task-budget',
    request: validRequest,
  })
  assert.equal(result.status, 429)
  assert.equal(result.body.budget_exceeded, true)
  assert.equal(client.started.length, 1)
  assert.equal(client.stopped, 1)
})

test('sandbox task fails closed when the broker is unreachable and still stops the sandbox', async () => {
  const client = fakeClient(async () => {
    throw new Error('connect failed')
  })
  const result = await runSandboxTask({
    client,
    envSource: { PATH: '/usr/bin' },
    taskId: 'task-no-token',
    request: validRequest,
  })
  assert.equal(result.status, 503)
  assert.equal(client.started.length, 0)

  const networkDown = await runSandboxTask({
    client,
    envSource,
    taskId: 'task-down',
    request: validRequest,
  })
  assert.equal(networkDown.status, 502)
  assert.equal(JSON.stringify(networkDown.body).includes(BROKER_TOKEN), false)
  assert.equal(client.started.length, 1)
  assert.equal(client.stopped, 1)
})

test('sandbox runner source uses the egress allowlist, env allowlist and broker route', () => {
  const source = fs.readFileSync('src/lib/sandboxRunner.ts', 'utf8')
  assert.match(source, /SANDBOX_EGRESS_HOSTS/)
  assert.match(source, /buildSandboxEnv\(/)
  assert.match(source, /checkProviderBroker\(/)
  assert.match(source, /BUDDY_APP_HOST/)
  assert.match(source, /x-buddy-broker-token/)
  assert.doesNotMatch(source, /GROQ_API_KEY|GOOGLE_AI_API_KEY/, 'runner must not handle provider keys')
  const built = buildBrokerRequest({ brokerUrl: BROKER_URL, brokerToken: BROKER_TOKEN, request: validRequest })
  assert.equal(built.ok, true)
})
