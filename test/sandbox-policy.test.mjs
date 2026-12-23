import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { checkEgress } from '../src/lib/policy/egress.ts'
import {
  BUDDY_APP_HOST,
  SANDBOX_EGRESS_HOSTS,
  SANDBOX_PROVIDER,
  buildSandboxEnv,
  checkProviderBroker,
  planControlPlanePush,
  routePrompt,
} from '../src/lib/policy/sandbox.ts'

test('sandbox egress allowlist blocks an arbitrary domain', () => {
  for (const host of ['example.com', 'evil.example', 'pastebin.com', 'webhook.site']) {
    const decision = checkEgress({ url: `https://${host}/x`, allowedHosts: SANDBOX_EGRESS_HOSTS })
    assert.equal(decision.allowed, false, host)
  }
  assert.equal(checkEgress({ url: 'https://github.com/Uuuuu77/proof-anchor', allowedHosts: SANDBOX_EGRESS_HOSTS }).allowed, true)
  assert.equal(checkEgress({ url: 'https://registry.npmjs.org/next', allowedHosts: SANDBOX_EGRESS_HOSTS }).allowed, true)
  assert.equal(checkEgress({ url: 'https://api.groq.com/openai/v1/chat/completions', allowedHosts: SANDBOX_EGRESS_HOSTS }).allowed, true)
  assert.equal(checkEgress({ url: 'https://169.254.169.254/latest/meta-data', allowedHosts: SANDBOX_EGRESS_HOSTS }).allowed, false)
})

test('sandbox egress allowlist includes the app host for the credential broker', () => {
  assert.equal(BUDDY_APP_HOST, 'proof-anchor.vercel.app')
  assert.ok(SANDBOX_EGRESS_HOSTS.includes(BUDDY_APP_HOST))
  assert.equal(
    checkEgress({ url: `https://${BUDDY_APP_HOST}/api/buddy/broker`, allowedHosts: SANDBOX_EGRESS_HOSTS }).allowed,
    true,
  )
  assert.equal(
    checkEgress({ url: 'https://proof-anchor.vercel.app.evil.example/api/buddy/broker', allowedHosts: SANDBOX_EGRESS_HOSTS }).allowed,
    false,
  )
})

test('sandbox environment dump has no provider key or database secret', () => {
  const env = buildSandboxEnv({
    PATH: '/usr/bin',
    HOME: '/sandbox',
    BUDDY_TASK_ID: 'task-1',
    BUDDY_WORKDIR: '/sandbox/repo',
    BUDDY_BROKER_TOKEN: 'broker_token',
    GROQ_API_KEY: 'gsk_test_secret',
    GOOGLE_AI_API_KEY: 'AIza_test_secret',
    SUPABASE_SERVICE_ROLE_KEY: 'service_secret',
    DATABASE_URL: 'postgres://user:pass@host/db',
    GITHUB_TOKEN: 'ghp_secret',
    OPENAI_API_KEY: 'sk-secret',
  })
  const dump = JSON.stringify(env)
  for (const secret of ['gsk_test_secret', 'AIza_test_secret', 'service_secret', 'ghp_secret', 'sk-secret', 'postgres://']) {
    assert.equal(dump.includes(secret), false, `leaked ${secret}`)
  }
  for (const key of ['GROQ_API_KEY', 'GOOGLE_AI_API_KEY', 'DATABASE_URL', 'GITHUB_TOKEN', 'OPENAI_API_KEY']) {
    assert.equal(key in env, false, `leaked ${key}`)
  }
  assert.equal(env.PATH, '/usr/bin')
  assert.equal(env.BUDDY_TASK_ID, 'task-1')
  assert.equal(env.BUDDY_BROKER_TOKEN, 'broker_token')
})

test('credential broker injects the key header and enforces budget and data class', () => {
  const groq = checkProviderBroker({
    provider: 'groq',
    url: 'https://api.groq.com/openai/v1/chat/completions',
    dataClass: 'P1',
    spentUsd: 0.1,
    budgetUsd: 1,
    estimatedUsd: 0.01,
  })
  assert.equal(groq.allowed, true)
  assert.equal(groq.injectHeader, 'Authorization')
  assert.equal('apiKey' in groq, false)

  const google = checkProviderBroker({
    provider: 'google',
    url: 'https://generativelanguage.googleapis.com/v1beta/models',
    dataClass: 'P0',
    spentUsd: 0,
    budgetUsd: 1,
  })
  assert.equal(google.injectHeader, 'x-goog-api-key')

  assert.equal(checkProviderBroker({ provider: 'groq', url: 'https://api.groq.com/x', spentUsd: 0.99, budgetUsd: 1, estimatedUsd: 0.2 }).allowed, false)
  assert.equal(checkProviderBroker({ provider: 'groq', url: 'https://api.groq.com/x', dataClass: 'P2', spentUsd: 0, budgetUsd: 1 }).allowed, false)
  assert.equal(checkProviderBroker({ provider: 'groq', url: 'https://evil.example/x', spentUsd: 0, budgetUsd: 1 }).allowed, false)
  assert.equal(checkProviderBroker({ provider: 'groq', url: 'https://evil.api.groq.com/x', spentUsd: 0, budgetUsd: 1 }).allowed, false)
  assert.equal(checkProviderBroker({ provider: 'unknown', url: 'https://api.groq.com/x', spentUsd: 0, budgetUsd: 1 }).allowed, false)
})

test('P2 prompts never route to a cloud model', () => {
  const cloud = routePrompt({ dataClass: 'P2', location: 'cloud' })
  assert.equal(cloud.allowed, false)
  assert.equal(cloud.route, 'blocked')
  assert.match(cloud.reason, /P2/)
  assert.equal(routePrompt({ dataClass: 'P2', location: 'local' }).allowed, true)
  assert.equal(routePrompt({ dataClass: 'P1', location: 'cloud' }).allowed, true)
  assert.equal(routePrompt({ dataClass: 'P2', location: 'somewhere' }).allowed, false)
  assert.equal(routePrompt({ dataClass: 'P9', location: 'local' }).allowed, false)
})

test('push and PR steps run only in the control plane after policy passes', () => {
  assert.equal(planControlPlanePush({ changedPaths: ['src/App.tsx'], policyPassed: true }).allowed, true)
  assert.equal(planControlPlanePush({ changedPaths: ['src/App.tsx'], policyPassed: false }).allowed, false)
  assert.equal(planControlPlanePush({ changedPaths: ['src/App.tsx'] }).allowed, false)
  assert.equal(planControlPlanePush({ changedPaths: [], policyPassed: true }).allowed, false)
})

test('sandbox runner picks Vercel Sandbox with the documented egress allowlist', () => {
  assert.equal(SANDBOX_PROVIDER, 'vercel-sandbox')
  assert.ok(SANDBOX_EGRESS_HOSTS.includes('github.com'))
  assert.ok(SANDBOX_EGRESS_HOSTS.includes('registry.npmjs.org'))
  assert.ok(SANDBOX_EGRESS_HOSTS.includes('api.groq.com'))
  assert.ok(SANDBOX_EGRESS_HOSTS.includes(BUDDY_APP_HOST))
  const doc = fs.readFileSync('docs/phase6-isolation-privacy.md', 'utf8')
  assert.match(doc, /Vercel Sandbox/)
  assert.match(doc, /E2B/)
  assert.match(doc, /Daytona/)
})
