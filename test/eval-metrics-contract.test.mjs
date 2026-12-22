import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

const migration = fs.readFileSync('supabase/migrations/20261222160000_buddy_v7_phase5_eval_reports.sql', 'utf8')
const route = fs.readFileSync('src/app/api/workspace/evals/route.ts', 'utf8')
const logic = fs.readFileSync('src/lib/evalMetrics.ts', 'utf8')

test('migration creates buddy_eval_reports with the annotation guard', () => {
  assert.match(migration, /CREATE TABLE IF NOT EXISTS public\.buddy_eval_reports \(/)
  assert.match(migration, /CREATE OR REPLACE FUNCTION public\.buddy_eval_reports_guard/)
  assert.match(migration, /buddy_trace_can_write_metrics\(NEW\.trace_event_id\)/)
  assert.match(migration, /RAISE EXCEPTION 'trace must be annotated before eval metrics are written'/)
  assert.match(migration, /CREATE TRIGGER buddy_eval_reports_require_annotation/)
})

test('evals route requires an allowlisted user and a prior annotation', () => {
  assert.match(route, /requireBuddyUser\(request\)/)
  assert.match(route, /if \(!user\) return NextResponse\.json\(\{ error: 'Unauthorized' \}, \{ status: 401 \}\)/)
  assert.match(route, /decideEvalWrite\(\{ traceExists, annotation, traceEventId \}\)/)
  assert.match(logic, /Trace must be annotated before eval metrics are written\./)
  assert.match(logic, /traceEventId is required\./)
})