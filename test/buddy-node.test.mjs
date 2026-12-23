import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { NODE_OFFLINE_AFTER_MS, nodeStatus, queueDecision } from '../src/lib/buddyNode.ts'

test('node status is online only while heartbeats are fresh', () => {
  const now = Date.parse('2026-12-23T12:00:00Z')
  assert.equal(nodeStatus({ lastSeenAt: new Date(now - 10_000).toISOString(), now }), 'online')
  assert.equal(nodeStatus({ lastSeenAt: new Date(now - NODE_OFFLINE_AFTER_MS - 1).toISOString(), now }), 'offline')
  assert.equal(nodeStatus({ lastSeenAt: null, now }), 'offline')
  assert.equal(nodeStatus({ lastSeenAt: 'not a date', now }), 'offline')
  assert.equal(nodeStatus({ lastSeenAt: now + 60_000, now }), 'offline')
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

test('phase 6 migration, node route and UI expose node status with RLS and auth', () => {
  const migration = fs.readFileSync('supabase/migrations/20261223090000_buddy_v7_phase6_node_status.sql', 'utf8')
  assert.match(migration, /CREATE TABLE IF NOT EXISTS public\.buddy_nodes \(/)
  assert.match(migration, /is_buddy_workspace_member\(\) AND owner_id = auth\.uid\(\)/)
  assert.match(migration, /'queued'/)

  const route = fs.readFileSync('src/app/api/workspace/nodes/route.ts', 'utf8')
  assert.match(route, /requireBuddyUser\(request\)/)
  assert.match(route, /nodeStatus\(\{ lastSeenAt: row\.last_seen_at, now \}\)/)

  const app = fs.readFileSync('src/App.tsx', 'utf8')
  assert.match(app, /Buddy Node/)
  assert.match(app, /\/api\/workspace\/nodes/)
})
