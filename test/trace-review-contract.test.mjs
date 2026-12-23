import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

const migration = fs.readFileSync('supabase/migrations/20261222150000_buddy_v7_phase5_trace_review.sql', 'utf8')
const route = fs.readFileSync('src/app/api/workspace/traces/route.ts', 'utf8')
// U1 moved the trace review surface out of the interim UI. The API stays in
// place and the surface returns with the Work rebuild in U3.
const page = fs.readFileSync('src/app/(app)/work/page.tsx', 'utf8')

test('migration creates buddy_trace_reviews with RLS and ownership', () => {
  assert.match(migration, /CREATE TABLE IF NOT EXISTS public\.buddy_trace_reviews \(/)
  assert.match(migration, /owner_id UUID NOT NULL REFERENCES auth\.users\(id\) ON DELETE CASCADE/)
  assert.match(migration, /trace_event_id UUID NOT NULL REFERENCES public\.buddy_task_events\(id\) ON DELETE CASCADE/)
  assert.match(migration, /UNIQUE \(owner_id, trace_event_id\)/)
  assert.match(migration, /ALTER TABLE public\.buddy_trace_reviews ENABLE ROW LEVEL SECURITY/)
  assert.match(migration, /CREATE POLICY buddy_trace_reviews_owner ON public\.buddy_trace_reviews/)
  assert.match(migration, /is_buddy_workspace_member\(\) AND owner_id = auth\.uid\(\)/)
  assert.match(migration, /CREATE OR REPLACE FUNCTION public\.buddy_trace_can_write_metrics/)
  assert.match(migration, /length\(trim\(annotation\)\) > 0/)
})

test('traces route includes a payload summary', () => {
  assert.match(route, /summary: traceSummary\(row\.payload\)/)
  assert.match(route, /import \{ traceSummary \} from '@\/lib\/traceReview'/)
})

test('traces route requires an allowlisted user and validates input', () => {
  assert.match(route, /requireBuddyUser\(request\)/)
  assert.match(route, /if \(!user\) return NextResponse\.json\(\{ error: 'Unauthorized' \}, \{ status: 401 \}\)/)
  assert.match(route, /traceEventId is required\./)
  assert.match(route, /Annotation is required\./)
  assert.match(route, /select 1 from buddy_task_events where id = \$1 and owner_id = \$2/)
  assert.match(route, /on conflict \(owner_id, trace_event_id\)/)
})

test('the trace review API stays available while the surface waits for U3', () => {
  assert.match(route, /export async function GET/)
  assert.match(route, /export async function POST/)
  assert.equal(fs.existsSync('src/lib/traceReview.ts'), true)
  assert.doesNotMatch(page, /\/api\/workspace\/traces/, 'U1 must not show a trace screen it cannot fill')
})