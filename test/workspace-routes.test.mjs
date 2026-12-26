// Behavior tests for the migrated workspace routes: owner gate, zod input,
// same-origin writes and the user-scoped Supabase calls.
import test from 'node:test'
import assert from 'node:assert/strict'
import { loadRoute, withFetch, jsonResponse } from './helpers/route-harness.mjs'
import { createFakeSupabase, queryCalls } from './helpers/fakeSupabase.mjs'

const OWNER_ID = '11111111-1111-4111-8111-111111111111'
const PROJECT_ID = '22222222-2222-4222-8222-222222222222'
const TRACE_ID = '33333333-3333-4333-8333-333333333333'
const MEMORY_ID = '44444444-4444-4444-8444-444444444444'

const settingsRoute = await loadRoute('src/app/api/workspace/settings/route.ts')
const contentRoute = await loadRoute('src/app/api/workspace/content/route.ts')
const tracesRoute = await loadRoute('src/app/api/workspace/traces/route.ts')
const evalsRoute = await loadRoute('src/app/api/workspace/evals/route.ts')
const learningRoute = await loadRoute('src/app/api/workspace/learning/route.ts')
const nodesRoute = await loadRoute('src/app/api/workspace/nodes/route.ts')
const projectsRoute = await loadRoute('src/app/api/workspace/projects/route.ts')
const skillsRoute = await loadRoute('src/app/api/workspace/skills/route.ts')
const authorizeRoute = await loadRoute('src/app/api/auth/authorize/route.ts')
const githubRoute = await loadRoute('src/app/api/github/status/route.ts')

function setOwner(route, supabase) {
  route.auth.setOwner({ userId: OWNER_ID, email: 'john@example.com', supabase })
}

function jsonRequest(url, method, body, headers = {}) {
  return new Request(url, {
    method,
    headers: { 'Content-Type': 'application/json', host: 'localhost', ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  })
}

// --- authorize + github ---

test('authorize route reports 401 to a signed-out or non-member caller and 200 to the owner', async () => {
  authorizeRoute.reset()
  const signedOut = await authorizeRoute.handler()
  assert.equal(signedOut.status, 401)
  assert.equal((await signedOut.json()).authorized, false)

  authorizeRoute.reset()
  authorizeRoute.auth.setFailure({ status: 403, code: 'not_authorized', error: 'This account is not on the Buddy workspace member list.', nextStep: 'Sign out and sign in with the approved Google account.' })
  const nonMember = await authorizeRoute.handler()
  assert.equal(nonMember.status, 401)
  const nonMemberBody = await nonMember.json()
  assert.equal(nonMemberBody.authorized, false)
  assert.equal(nonMemberBody.code, 'not_authorized')

  authorizeRoute.reset()
  authorizeRoute.auth.setFailure({ status: 503, code: 'database_down', error: 'Buddy cannot reach its database right now.', nextStep: 'Try again in a moment.' })
  const down = await authorizeRoute.handler()
  assert.equal(down.status, 503)
  assert.equal((await down.json()).code, 'database_down')

  authorizeRoute.reset()
  setOwner(authorizeRoute, createFakeSupabase())
  const ok = await authorizeRoute.handler()
  assert.equal(ok.status, 200)
  assert.deepEqual(await ok.json(), { authorized: true })
})

test('github status is owner-gated and returns safe rows or a safe provider error', async () => {
  githubRoute.reset()
  const denied = await githubRoute.handler()
  assert.equal(denied.status, 401)
  setOwner(githubRoute, createFakeSupabase())
  await withFetch(
    (url) => {
      if (url.endsWith('/CoinByte-Web')) return jsonResponse({ message: 'Not Found' }, 404)
      if (url.endsWith('/grounds-to-gather')) throw new Error('socket hang up')
      return jsonResponse({ default_branch: 'main', open_issues_count: 2, updated_at: '2026-12-26T00:00:00Z', html_url: 'https://github.com/Uuuuu77/proof-anchor' })
    },
    async (calls) => {
      const response = await githubRoute.handler()
      assert.equal(response.status, 502)
      assert.equal((await response.json()).code, 'provider_down')
      assert.equal(calls.length, 3)
    },
  )
  await withFetch(
    () => jsonResponse({ default_branch: 'main', open_issues_count: 2, updated_at: '2026-12-26T00:00:00Z', html_url: 'https://github.com/Uuuuu77/proof-anchor' }),
    async () => {
      const response = await githubRoute.handler()
      assert.equal(response.status, 200)
      const body = await response.json()
      assert.equal(body.length, 3)
      assert.equal(body[0].connected, true)
      assert.equal(body[0].detail, 'main · 2 open issues')
    },
  )
})

// --- settings ---

test('settings GET creates the owner row when missing and returns the kill-switch state', async () => {
  settingsRoute.reset()
  const denied = await settingsRoute.handler()
  assert.equal(denied.status, 401)

  settingsRoute.reset()
  let selects = 0
  const fake = createFakeSupabase({
    handlers: {
      'buddy_settings:select': () => {
        selects += 1
        return { data: null, error: null }
      },
      'buddy_settings:insert': (state) => {
        assert.deepEqual(state.payload, { owner_id: OWNER_ID })
        return {
          data: { kill_switch: false, daily_budget_usd: '1.0000', timezone: 'Africa/Nairobi', updated_at: '2026-12-26T00:00:00Z' },
          error: null,
        }
      },
    },
  })
  setOwner(settingsRoute, fake)
  const response = await settingsRoute.handler()
  assert.equal(response.status, 200)
  const body = await response.json()
  assert.equal(selects, 1)
  assert.deepEqual(body, {
    killSwitch: false,
    paused: false,
    dailyBudgetUsd: 1,
    timezone: 'Africa/Nairobi',
    updatedAt: '2026-12-26T00:00:00Z',
  })
})

test('settings PUT checks origin, validates killSwitch, upserts and audits the change', async () => {
  settingsRoute.reset()
  setOwner(settingsRoute, createFakeSupabase())
  const crossSite = await settingsRoute.handlers.PUT(jsonRequest('http://localhost/api/workspace/settings', 'PUT', { killSwitch: true }, { origin: 'https://evil.example' }))
  assert.equal(crossSite.status, 403)
  assert.equal((await crossSite.json()).code, 'bad_origin')

  const invalid = await settingsRoute.handlers.PUT(jsonRequest('http://localhost/api/workspace/settings', 'PUT', { killSwitch: 'yes' }))
  assert.equal(invalid.status, 400)
  assert.equal((await invalid.json()).code, 'bad_request')

  settingsRoute.reset()
  const fake = createFakeSupabase({
    handlers: {
      'buddy_settings:upsert': (state) => ({
        data: { kill_switch: state.payload.kill_switch, daily_budget_usd: '1', timezone: 'Africa/Nairobi', updated_at: state.payload.updated_at },
        error: null,
      }),
      'buddy_task_events:insert': () => ({ data: null, error: null }),
    },
  })
  setOwner(settingsRoute, fake)
  const ok = await settingsRoute.handlers.PUT(jsonRequest('http://localhost/api/workspace/settings', 'PUT', { killSwitch: true }))
  assert.equal(ok.status, 200)
  const body = await ok.json()
  assert.equal(body.killSwitch, true)
  assert.equal(body.paused, true)
  const upsert = queryCalls(fake, 'buddy_settings', 'upsert')[0]
  assert.equal(upsert.payload.owner_id, OWNER_ID)
  assert.equal(upsert.payload.kill_switch, true)
  assert.equal(upsert.upsertOptions.onConflict, 'owner_id')
  const event = queryCalls(fake, 'buddy_task_events', 'insert')[0].payload
  assert.equal(event.owner_id, OWNER_ID)
  assert.equal(event.event_type, 'kill_switch_changed')
  assert.deepEqual(event.payload, { kill_switch: true })
})

// --- content ---

test('content route scopes reads and writes to an owned project', async () => {
  contentRoute.reset()
  const noOwner = await contentRoute.handlers.GET(new Request(`http://localhost/api/workspace/content?projectId=${PROJECT_ID}`))
  assert.equal(noOwner.status, 401)

  contentRoute.reset()
  setOwner(contentRoute, createFakeSupabase())
  const badId = await contentRoute.handlers.GET(new Request('http://localhost/api/workspace/content?projectId=bad'))
  assert.equal(badId.status, 404)

  contentRoute.reset()
  const fake = createFakeSupabase({
    handlers: {
      'buddy_projects:select': () => ({ data: { id: PROJECT_ID }, error: null }),
      'buddy_instructions:select': () => ({ data: { id: 'i1', project_id: PROJECT_ID, content: 'Rules', updated_at: '2026-12-26T00:00:00Z' }, error: null }),
      'buddy_memories:select': () => ({ data: [{ id: MEMORY_ID, project_id: PROJECT_ID, content: 'A fact', created_at: '2026-12-26T00:00:00Z' }], error: null }),
    },
  })
  setOwner(contentRoute, fake)
  const response = await contentRoute.handlers.GET(new Request(`http://localhost/api/workspace/content?projectId=${PROJECT_ID}`))
  assert.equal(response.status, 200)
  const body = await response.json()
  assert.equal(body.instruction.content, 'Rules')
  assert.equal(body.memories.length, 1)
  assert.deepEqual(queryCalls(fake, 'buddy_projects', 'select')[0].filters, [['id', PROJECT_ID], ['owner_id', OWNER_ID]])
  assert.deepEqual(queryCalls(fake, 'buddy_instructions', 'select')[0].filters, [['project_id', PROJECT_ID], ['owner_id', OWNER_ID]])
})

test('content route PUT and POST validate bodies, check ownership and write through RLS', async () => {
  contentRoute.reset()
  const fake = createFakeSupabase({
    handlers: {
      'buddy_projects:select': () => ({ data: { id: PROJECT_ID }, error: null }),
      'buddy_instructions:upsert': (state) => ({ data: { id: 'i1', ...state.payload }, error: null }),
      'buddy_memories:insert': (state) => ({ data: { id: MEMORY_ID, ...state.payload, created_at: '2026-12-26T00:00:00Z' }, error: null }),
    },
  })
  setOwner(contentRoute, fake)

  const crossSite = await contentRoute.handlers.PUT(jsonRequest('http://localhost/api/workspace/content', 'PUT', { projectId: PROJECT_ID, content: 'Rule' }, { origin: 'https://evil.example' }))
  assert.equal(crossSite.status, 403)
  const empty = await contentRoute.handlers.PUT(jsonRequest('http://localhost/api/workspace/content', 'PUT', { projectId: PROJECT_ID, content: '   ' }))
  assert.equal(empty.status, 400)

  const put = await contentRoute.handlers.PUT(jsonRequest('http://localhost/api/workspace/content', 'PUT', { projectId: PROJECT_ID, content: 'Rule' }))
  assert.equal(put.status, 200)
  assert.equal((await put.json()).content, 'Rule')
  const upsert = queryCalls(fake, 'buddy_instructions', 'upsert')[0]
  assert.equal(upsert.payload.owner_id, OWNER_ID)
  assert.equal(upsert.payload.project_id, PROJECT_ID)
  assert.equal(upsert.upsertOptions.onConflict, 'project_id')

  const post = await contentRoute.handlers.POST(jsonRequest('http://localhost/api/workspace/content', 'POST', { projectId: PROJECT_ID, content: 'A fact' }))
  assert.equal(post.status, 201)
  assert.equal((await post.json()).content, 'A fact')
  const insert = queryCalls(fake, 'buddy_memories', 'insert')[0]
  assert.equal(insert.payload.owner_id, OWNER_ID)
  assert.equal(insert.payload.project_id, PROJECT_ID)

  const memoryMissing = await contentRoute.handlers.POST(jsonRequest('http://localhost/api/workspace/content', 'POST', { projectId: PROJECT_ID, content: '' }))
  assert.equal(memoryMissing.status, 400)
})

test('content DELETE requires an id, checks ownership and returns 404 when nothing was removed', async () => {
  contentRoute.reset()
  const fake = createFakeSupabase({
    handlers: {
      'buddy_memories:delete': (state) => {
        assert.deepEqual(state.filters, [['id', MEMORY_ID], ['owner_id', OWNER_ID]])
        return { data: [], error: null }
      },
    },
  })
  setOwner(contentRoute, fake)
  const noId = await contentRoute.handlers.DELETE(new Request('http://localhost/api/workspace/content', { method: 'DELETE', headers: { host: 'localhost' } }))
  assert.equal(noId.status, 400)

  const crossSite = await contentRoute.handlers.DELETE(new Request(`http://localhost/api/workspace/content?id=${MEMORY_ID}`, { method: 'DELETE', headers: { host: 'localhost', origin: 'https://evil.example' } }))
  assert.equal(crossSite.status, 403)

  const missing = await contentRoute.handlers.DELETE(new Request(`http://localhost/api/workspace/content?id=${MEMORY_ID}`, { method: 'DELETE' }))
  assert.equal(missing.status, 404)

  contentRoute.reset()
  const success = createFakeSupabase({
    handlers: { 'buddy_memories:delete': () => ({ data: [{ id: MEMORY_ID }], error: null }) },
  })
  setOwner(contentRoute, success)
  const deleted = await contentRoute.handlers.DELETE(new Request(`http://localhost/api/workspace/content?id=${MEMORY_ID}`, { method: 'DELETE' }))
  assert.equal(deleted.status, 200)
  assert.deepEqual(await deleted.json(), { ok: true })
})

// --- traces and evals ---

test('traces GET sums payloads and includes review state; POST validates and upserts a review', async () => {
  tracesRoute.reset()
  const denied = await tracesRoute.handlers.GET(new Request('http://localhost/api/workspace/traces'))
  assert.equal(denied.status, 401)

  tracesRoute.reset()
  const fake = createFakeSupabase({
    handlers: {
      'buddy_task_events:select': () => ({
        data: [{
          id: TRACE_ID,
          event_type: 'model_error',
          payload: { error: 'groq down' },
          task_id: null,
          created_at: '2026-12-26T00:00:00Z',
          buddy_trace_reviews: [{ id: 'r1', annotation: 'Fix the key', annotated_at: '2026-12-26T00:01:00Z' }],
        }],
        error: null,
      }),
      'buddy_trace_reviews:upsert': (state) => ({ data: { id: 'r1', ...state.payload }, error: null }),
    },
  })
  setOwner(tracesRoute, fake)

  const list = await tracesRoute.handlers.GET(new Request('http://localhost/api/workspace/traces?limit=500'))
  assert.equal(list.status, 200)
  const rows = await list.json()
  assert.equal(rows.length, 1)
  assert.equal(rows[0].summary, 'groq down')
  assert.equal(rows[0].reviewed, true)
  assert.equal(rows[0].annotation, 'Fix the key')
  assert.equal(queryCalls(fake, 'buddy_task_events', 'select')[0].limit, 30)

  const badId = await tracesRoute.handlers.POST(jsonRequest('http://localhost/api/workspace/traces', 'POST', { traceEventId: 'bad', annotation: 'x' }))
  assert.equal(badId.status, 400)

  const missing = await tracesRoute.handlers.POST(jsonRequest('http://localhost/api/workspace/traces', 'POST', { traceEventId: TRACE_ID, annotation: '   ' }))
  assert.equal(missing.status, 400)
  assert.match((await missing.json()).error, /Annotation is required/)

  const notOwned = await tracesRoute.handlers.POST(jsonRequest('http://localhost/api/workspace/traces', 'POST', { traceEventId: TRACE_ID, annotation: 'Fix' }))
  // The fake returns one row from the ownership check, so this upsert succeeds.
  assert.equal(notOwned.status, 201)
  const upsert = queryCalls(fake, 'buddy_trace_reviews', 'upsert')[0]
  assert.equal(upsert.payload.owner_id, OWNER_ID)
  assert.equal(upsert.payload.trace_event_id, TRACE_ID)
  assert.equal(upsert.upsertOptions.onConflict, 'owner_id,trace_event_id')

  tracesRoute.reset()
  const foreign = createFakeSupabase({
    handlers: { 'buddy_task_events:select': () => ({ data: null, error: null }) },
  })
  setOwner(tracesRoute, foreign)
  const notOwned2 = await tracesRoute.handlers.POST(jsonRequest('http://localhost/api/workspace/traces', 'POST', { traceEventId: TRACE_ID, annotation: 'Fix' }))
  assert.equal(notOwned2.status, 404)
})

test('evals route requires an annotation before writing metrics and upserts the report', async () => {
  evalsRoute.reset()
  const fake = createFakeSupabase({
    handlers: {
      'buddy_task_events:select': () => ({ data: { id: TRACE_ID }, error: null }),
      'buddy_trace_reviews:select': () => ({ data: null, error: null }),
      'buddy_eval_reports:select': () => ({ data: [{ id: 'e1', trace_event_id: TRACE_ID, metrics: { accuracy: 1 }, created_at: '2026-12-26T00:00:00Z' }], error: null }),
    },
  })
  setOwner(evalsRoute, fake)

  const missingId = await evalsRoute.handlers.POST(jsonRequest('http://localhost/api/workspace/evals', 'POST', { metrics: {} }))
  assert.equal(missingId.status, 400)
  assert.match((await missingId.json()).error, /traceEventId is required/)

  const unannotated = await evalsRoute.handlers.POST(jsonRequest('http://localhost/api/workspace/evals', 'POST', { traceEventId: TRACE_ID, metrics: { accuracy: 1 } }))
  assert.equal(unannotated.status, 409)
  assert.match((await unannotated.json()).error, /annotated/)

  const list = await evalsRoute.handlers.GET()
  assert.equal(list.status, 200)
  assert.equal((await list.json())[0].traceEventId, TRACE_ID)

  evalsRoute.reset()
  const annotated = createFakeSupabase({
    handlers: {
      'buddy_task_events:select': () => ({ data: { id: TRACE_ID }, error: null }),
      'buddy_trace_reviews:select': () => ({ data: { annotation: 'This answer was grounded.' }, error: null }),
      'buddy_eval_reports:upsert': (state) => ({ data: { id: 'e1', trace_event_id: state.payload.trace_event_id, metrics: state.payload.metrics, created_at: '2026-12-26T00:00:00Z' }, error: null }),
    },
  })
  setOwner(evalsRoute, annotated)
  const saved = await evalsRoute.handlers.POST(jsonRequest('http://localhost/api/workspace/evals', 'POST', { traceEventId: TRACE_ID, metrics: { accuracy: 1 } }))
  assert.equal(saved.status, 201)
  const upsert = queryCalls(annotated, 'buddy_eval_reports', 'upsert')[0]
  assert.equal(upsert.payload.owner_id, OWNER_ID)
  assert.equal(upsert.payload.trace_event_id, TRACE_ID)
  assert.deepEqual(upsert.payload.metrics, { accuracy: 1 })
  assert.equal(upsert.upsertOptions.onConflict, 'owner_id,trace_event_id')
})

// --- learning, nodes, projects, skills ---

test('learning route validates input and returns proposals without touching the database', async () => {
  learningRoute.reset()
  const fake = createFakeSupabase()
  setOwner(learningRoute, fake)
  const crossSite = await learningRoute.handlers.POST(jsonRequest('http://localhost/api/workspace/learning', 'POST', { runs: [] }, { origin: 'https://evil.example' }))
  assert.equal(crossSite.status, 403)
  const invalid = await learningRoute.handlers.POST(jsonRequest('http://localhost/api/workspace/learning', 'POST', { runs: 'nope' }))
  assert.equal(invalid.status, 400)
  const ok = await learningRoute.handlers.POST(jsonRequest('http://localhost/api/workspace/learning', 'POST', {
    updated: '2026-12-23',
    runs: [
      { kind: 'docs fix', outcome: 'merged_clean', riskTier: 'T0' },
      { kind: 'ui fix', outcome: 'merged_with_edits', riskTier: 'T1' },
    ],
  }))
  assert.equal(ok.status, 200)
  const body = await ok.json()
  assert.equal(body.digest.total, 2)
  assert.equal(fake.calls.length, 0)
})

test('nodes route returns status and saves an owner-scoped heartbeat', async () => {
  nodesRoute.reset()
  const denied = await nodesRoute.handlers.GET()
  assert.equal(denied.status, 401)

  nodesRoute.reset()
  const fake = createFakeSupabase({
    handlers: {
      'buddy_nodes:select': () => ({ data: [], error: null }),
      'buddy_nodes:upsert': (state) => ({
        data: { id: 'n1', name: state.payload.name, allowlist: state.payload.allowlist, last_seen_at: state.payload.last_seen_at },
        error: null,
      }),
    },
  })
  setOwner(nodesRoute, fake)
  const list = await nodesRoute.handlers.GET()
  assert.equal(list.status, 200)
  assert.equal((await list.json()).status, 'offline')

  const crossSite = await nodesRoute.handlers.POST(jsonRequest('http://localhost/api/workspace/nodes', 'POST', { name: 'home' }, { origin: 'https://evil.example' }))
  assert.equal(crossSite.status, 403)
  const post = await nodesRoute.handlers.POST(jsonRequest('http://localhost/api/workspace/nodes', 'POST', { name: 'home', allowlist: ['docs', 'code'] }))
  assert.equal(post.status, 200)
  const body = await post.json()
  assert.equal(body.name, 'home')
  assert.deepEqual(body.allowlist, ['docs', 'code'])
  const upsert = queryCalls(fake, 'buddy_nodes', 'upsert')[0]
  assert.equal(upsert.payload.owner_id, OWNER_ID)
  assert.equal(upsert.payload.name, 'home')
  assert.equal(upsert.upsertOptions.onConflict, 'owner_id,name')
})

test('projects route lists and creates validated owner projects', async () => {
  projectsRoute.reset()
  const fake = createFakeSupabase({
    handlers: {
      'buddy_projects:select': () => ({ data: [], error: null }),
      'buddy_projects:insert': (state) => ({ data: { id: PROJECT_ID, ...state.payload, repo: null, created_at: '2026-12-26T00:00:00Z' }, error: null }),
    },
  })
  setOwner(projectsRoute, fake)
  const list = await projectsRoute.handlers.GET()
  assert.equal(list.status, 200)
  assert.deepEqual(await list.json(), [])

  const missing = await projectsRoute.handlers.POST(jsonRequest('http://localhost/api/workspace/projects', 'POST', { name: '   ' }))
  assert.equal(missing.status, 400)
  const ok = await projectsRoute.handlers.POST(jsonRequest('http://localhost/api/workspace/projects', 'POST', { name: 'CoinByte Web', description: 'Site' }))
  assert.equal(ok.status, 201)
  const body = await ok.json()
  assert.equal(body.name, 'CoinByte Web')
  const insert = queryCalls(fake, 'buddy_projects', 'insert')[0]
  assert.equal(insert.payload.owner_id, OWNER_ID)
  assert.match(insert.payload.slug, /^coinbyte-web-[a-z0-9]+$/)
})

test('skills route rejects invalid input, a paused kill switch and no allowed provider', async () => {
  skillsRoute.reset()
  let fake = createFakeSupabase({
    handlers: {
      'buddy_settings:select': () => ({ data: { kill_switch: false, daily_budget_usd: 1, timezone: 'Africa/Nairobi' }, error: null }),
      'buddy_buds:select': () => ({ data: [{ slug: 'coding', model_policy: { providers: ['groq', 'google'] } }], error: null }),
    },
  })
  setOwner(skillsRoute, fake)
  const badSkill = await skillsRoute.handlers.POST(jsonRequest('http://localhost/api/workspace/skills', 'POST', { skill: 'unknown' }))
  assert.equal(badSkill.status, 400)
  const crossSite = await skillsRoute.handlers.POST(jsonRequest('http://localhost/api/workspace/skills', 'POST', { skill: 'daily-brief' }, { origin: 'https://evil.example' }))
  assert.equal(crossSite.status, 403)

  skillsRoute.reset()
  fake = createFakeSupabase({
    handlers: {
      'buddy_settings:select': () => ({ data: { kill_switch: true, daily_budget_usd: 1, timezone: 'Africa/Nairobi' }, error: null }),
      'buddy_buds:select': () => ({ data: [{ slug: 'coding', model_policy: { providers: ['groq', 'google'] } }], error: null }),
    },
  })
  setOwner(skillsRoute, fake)
  const paused = await skillsRoute.handlers.POST(jsonRequest('http://localhost/api/workspace/skills', 'POST', { skill: 'daily-brief' }))
  assert.equal(paused.status, 503)
  assert.equal((await paused.json()).code, 'paused')

  skillsRoute.reset()
  fake = createFakeSupabase({
    handlers: {
      'buddy_settings:select': () => ({ data: { kill_switch: false, daily_budget_usd: 1, timezone: 'Africa/Nairobi' }, error: null }),
      'buddy_buds:select': () => ({ data: [{ slug: 'coding', model_policy: { providers: ['unknown'] } }], error: null }),
    },
  })
  setOwner(skillsRoute, fake)
  await withFetch(async () => { throw new Error('model call must not run') }, async (calls) => {
    const noProvider = await skillsRoute.handlers.POST(jsonRequest('http://localhost/api/workspace/skills', 'POST', { skill: 'daily-brief' }))
    assert.equal(noProvider.status, 403)
    assert.equal((await noProvider.json()).code, 'provider_not_allowed')
    assert.equal(calls.length, 0)
  })

  skillsRoute.reset()
  fake = createFakeSupabase({
    handlers: {
      'buddy_settings:select': () => ({ data: { kill_switch: false, daily_budget_usd: 1, timezone: 'Africa/Nairobi' }, error: null }),
      'buddy_buds:select': () => ({ data: [{ slug: 'coding', model_policy: { providers: ['groq', 'google'] } }], error: null }),
    },
    rpc: {
      buddy_start_chat_turn: () => ({ data: { allowed: false, code: 'budget', reason: 'Daily model budget reached.', spent_usd: 1, budget_usd: 1 }, error: null }),
    },
  })
  setOwner(skillsRoute, fake)
  const budget = await skillsRoute.handlers.POST(jsonRequest('http://localhost/api/workspace/skills', 'POST', { skill: 'daily-brief' }))
  assert.equal(budget.status, 429)
  const budgetBody = await budget.json()
  assert.equal(budgetBody.code, 'budget')
  assert.equal(budgetBody.budget_exceeded, true)
})
