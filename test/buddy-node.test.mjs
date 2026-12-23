import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {
  NODE_OFFLINE_AFTER_MS,
  buildNodesPayload,
  nodeStatus,
  parseNodeHeartbeat,
  queueDecision,
  runNodesGet,
  runNodesPost,
} from '../src/lib/buddyNode.ts'

const NOW = Date.parse('2026-12-23T12:00:00Z')

test('node status is online only while heartbeats are fresh', () => {
  assert.equal(nodeStatus({ lastSeenAt: new Date(NOW - 10_000).toISOString(), now: NOW }), 'online')
  assert.equal(nodeStatus({ lastSeenAt: new Date(NOW - NODE_OFFLINE_AFTER_MS - 1).toISOString(), now: NOW }), 'offline')
  assert.equal(nodeStatus({ lastSeenAt: null, now: NOW }), 'offline')
  assert.equal(nodeStatus({ lastSeenAt: 'not a date', now: NOW }), 'offline')
  assert.equal(nodeStatus({ lastSeenAt: NOW + 60_000, now: NOW }), 'offline')
})

test('an offline node leaves tasks queued with a clear status', () => {
  const offline = queueDecision({ nodeStatus: 'offline', allowlist: ['docs', 'code'], taskKind: 'docs' })
  assert.equal(offline.status, 'queued')
  assert.match(offline.reason, /offline/i)
  assert.match(offline.reason, /queued/i)

  const blocked = queueDecision({ nodeStatus: 'online', allowlist: ['docs'], taskKind: 'finance' })
  assert.equal(blocked.status, 'queued')
  assert.match(blocked.reason, /allowlist/i)

  assert.deepEqual(queueDecision({ nodeStatus: 'online', allowlist: ['docs'], taskKind: 'docs' }), { status: 'running' })
  assert.equal(queueDecision({ nodeStatus: 'online', allowlist: 'docs', taskKind: 'docs' }).status, 'queued')
  assert.equal(queueDecision({ nodeStatus: 'online', allowlist: ['docs'], taskKind: '' }).status, 'queued')
})

test('buildNodesPayload reports online when any node has a fresh heartbeat', () => {
  const rows = [
    { id: 'n1', name: 'home', allowlist: ['docs', ' code ', 7], last_seen_at: new Date(NOW - 5_000).toISOString() },
    { id: 'n2', name: 'laptop', allowlist: [], last_seen_at: new Date(NOW - 600_000).toISOString() },
  ]
  const payload = buildNodesPayload(rows, NOW)
  assert.equal(payload.status, 'online')
  assert.equal(payload.nodes.length, 2)
  assert.equal(payload.nodes[0].status, 'online')
  assert.deepEqual(payload.nodes[0].allowlist, ['docs', 'code'])
  assert.equal(payload.nodes[1].status, 'offline')

  assert.equal(buildNodesPayload([], NOW).status, 'offline')
  assert.equal(buildNodesPayload([null, 'bad', { last_seen_at: null }], NOW).status, 'offline')
  assert.deepEqual(buildNodesPayload(null, NOW), { status: 'offline', nodes: [] })
})

test('runNodesGet returns 200 online/offline and 503 offline when the query fails', async () => {
  const loadRows = async () => [{ id: 'n1', name: 'home', allowlist: ['docs'], last_seen_at: new Date(NOW - 1_000).toISOString() }]
  const online = await runNodesGet({ load: loadRows, now: NOW })
  assert.equal(online.status, 200)
  assert.equal(online.body.status, 'online')
  assert.equal(online.body.nodes[0].name, 'home')

  const stale = await runNodesGet({ load: async () => [], now: NOW })
  assert.equal(stale.status, 200)
  assert.equal(stale.body.status, 'offline')

  // Missing buddy_nodes table (or any query error) reports offline, not a 500.
  const missingTable = await runNodesGet({ load: async () => { throw new Error('relation "buddy_nodes" does not exist') }, now: NOW })
  assert.equal(missingTable.status, 503)
  assert.deepEqual(missingTable.body, { status: 'offline', nodes: [] })
})

test('parseNodeHeartbeat defaults the name and keeps only clean allowlist entries', () => {
  assert.deepEqual(parseNodeHeartbeat(null), { name: 'home', allowlist: [] })
  assert.deepEqual(parseNodeHeartbeat({ name: '  ', allowlist: 'docs' }), { name: 'home', allowlist: [] })
  assert.deepEqual(parseNodeHeartbeat({ name: ' home box ', allowlist: [' docs ', '', 3, 'code'] }), { name: 'home box', allowlist: ['docs', 'code'] })
  assert.equal(parseNodeHeartbeat({ name: 'x'.repeat(200) }).name.length, 80)
})

test('runNodesPost saves a heartbeat and returns 500 offline-safe on a failed save', async () => {
  let saved = null
  const ok = await runNodesPost({
    body: { name: 'home', allowlist: ['docs'] },
    now: NOW,
    persist: async (heartbeat) => {
      saved = heartbeat
      return { id: 'n1', name: heartbeat.name, allowlist: heartbeat.allowlist, last_seen_at: new Date(NOW).toISOString() }
    },
  })
  assert.deepEqual(saved, { name: 'home', allowlist: ['docs'] })
  assert.equal(ok.status, 200)
  assert.equal(ok.body.status, 'online')
  assert.equal(ok.body.name, 'home')

  const missingTable = await runNodesPost({
    body: null,
    now: NOW,
    persist: async () => { throw new Error('relation "buddy_nodes" does not exist') },
  })
  assert.equal(missingTable.status, 500)
  assert.match(missingTable.body.error, /could not be saved/)

  const empty = await runNodesPost({ body: null, now: NOW, persist: async () => null })
  assert.equal(empty.status, 500)
})

test('phase 6 migration, node route and UI expose node status with RLS and auth', () => {
  const migration = fs.readFileSync('supabase/migrations/20261223090000_buddy_v7_phase6_node_status.sql', 'utf8')
  assert.match(migration, /CREATE TABLE IF NOT EXISTS public\.buddy_nodes \(/)
  assert.match(migration, /is_buddy_workspace_member\(\) AND owner_id = auth\.uid\(\)/)
  assert.match(migration, /'queued'/)

  const route = fs.readFileSync('src/app/api/workspace/nodes/route.ts', 'utf8')
  assert.match(route, /requireBuddyUser\(request\)/)
  assert.match(route, /runNodesGet\(\{/)
  assert.match(route, /runNodesPost\(\{/)

  const chip = fs.readFileSync('src/components/shell/NodeChip.tsx', 'utf8')
  assert.match(chip, /Buddy Node/)
  assert.match(chip, /\/api\/workspace\/nodes/)
  assert.match(chip, /setStatus\(response\.ok && body && body\.status === 'online' \? 'online' : 'offline'\)/)
  assert.match(chip, /setStatus\('unknown'\)/)
})
