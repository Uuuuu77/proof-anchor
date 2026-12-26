import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { execFileSync } from 'node:child_process'

const migration = fs.readFileSync('supabase/migrations/20261222120000_buddy_v7_phase1_foundations.sql', 'utf8')
const v9Migration = fs.readFileSync('supabase/migrations/20261226130000_buddy_v9_p0_runtime.sql', 'utf8')
const edge = fs.readFileSync('supabase/functions/buddy-chat/index.ts', 'utf8')
const chatRoute = fs.readFileSync('src/app/api/chat/route.ts', 'utf8')
const settingsRoute = fs.readFileSync('src/app/api/workspace/settings/route.ts', 'utf8')
const chip = fs.readFileSync('src/components/shell/KillSwitchChip.tsx', 'utf8')
const bud = fs.readFileSync('buds/coding/BUD.md', 'utf8')

test('migration creates every Section 6 table and enables RLS on each', () => {
  const tables = ['buddy_buds', 'buddy_repos', 'buddy_tasks', 'buddy_task_events', 'buddy_artifacts', 'buddy_comments', 'buddy_approvals', 'buddy_trust', 'buddy_signals', 'buddy_settings']
  for (const table of tables) {
    assert.match(migration, new RegExp(`CREATE TABLE IF NOT EXISTS public\\.${table} \\(`), `missing table ${table}`)
  }
  assert.match(migration, /FOREACH table_name IN ARRAY ARRAY\['buddy_settings','buddy_buds','buddy_repos','buddy_tasks','buddy_artifacts','buddy_comments','buddy_approvals','buddy_signals'\] LOOP\n    EXECUTE format\('ALTER TABLE public\.%I ENABLE ROW LEVEL SECURITY', table_name\)/)
  assert.match(migration, /ALTER TABLE public\.buddy_task_events ENABLE ROW LEVEL SECURITY/)
  assert.match(migration, /ALTER TABLE public\.buddy_trust ENABLE ROW LEVEL SECURITY/)
  for (const policy of ['buddy_task_events_select', 'buddy_task_events_insert', 'buddy_trust_select']) {
    assert.match(migration, new RegExp(`CREATE POLICY ${policy} ON public\\.`))
  }
  assert.match(migration, /is_buddy_workspace_member\(\) AND owner_id = auth\.uid\(\)/g, 'owner policy missing')
})

test('buddy_task_events is append-only for the app role and for triggers', () => {
  assert.match(migration, /REVOKE UPDATE, DELETE, TRUNCATE ON public\.buddy_task_events FROM anon, authenticated/)
  assert.match(migration, /CREATE TRIGGER buddy_task_events_append_only BEFORE UPDATE OR DELETE ON public\.buddy_task_events/)
  assert.match(migration, /RAISE EXCEPTION 'buddy_task_events is append-only'/)
  assert.doesNotMatch(migration, /CREATE POLICY[^\n]*ON public\.buddy_task_events FOR (UPDATE|DELETE|ALL)/)
})

test('buddy_trust is read-only for the app role and caps risky actions at L2', () => {
  assert.match(migration, /REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public\.buddy_trust FROM anon, authenticated/)
  assert.match(migration, /CHECK \(NOT \(action_class IN \('merge','spend_money','send_message'\) AND level > 2\)\)/)
})

test('memories gain provenance columns with a source check', () => {
  for (const column of ['source', 'trust', 'expires_at', 'written_by', 'reviewed_at']) {
    assert.match(migration, new RegExp(`ADD COLUMN IF NOT EXISTS ${column} `), `missing column ${column}`)
  }
  assert.match(migration, /CHECK \(source IN \('john_stated','repo_observed','web','tool_output','agent_inferred'\)\)/)
})

test('P0 budget, rate limit and kill switch live in the atomic start-turn RPC', () => {
  assert.match(v9Migration, /CREATE OR REPLACE FUNCTION public\.buddy_start_chat_turn/)
  assert.match(v9Migration, /FROM public\.buddy_settings[\s\S]*FOR UPDATE/)
  assert.match(v9Migration, /kill_switch IS DISTINCT FROM false/)
  assert.match(v9Migration, /interval '1 minute'[\s\S]*v_recent >= 20/)
  assert.match(v9Migration, /RETURN jsonb_build_object\('allowed', false, 'code', 'rate_limited'/)
  assert.match(v9Migration, /SUM\(amount_usd\) FROM public\.buddy_budget_reservations/)
  assert.match(v9Migration, /RETURN jsonb_build_object\('allowed', false, 'code', 'budget'/)
  assert.match(v9Migration, /INSERT INTO public\.buddy_messages \(owner_id, conversation_id, role, content\)/)
  assert.match(v9Migration, /CREATE OR REPLACE FUNCTION public\.buddy_finish_chat_turn/)
  assert.match(v9Migration, /INSERT INTO public\.buddy_messages \(owner_id, conversation_id, role, content, model_used\)/)
  assert.match(v9Migration, /INSERT INTO public\.buddy_task_events \(owner_id, event_type, payload, cost_usd\)/)
  assert.match(v9Migration, /CREATE OR REPLACE FUNCTION public\.buddy_fail_chat_turn/)
  assert.match(v9Migration, /SECURITY INVOKER/)
  assert.match(v9Migration, /GRANT EXECUTE ON FUNCTION public\.buddy_start_chat_turn[^\n]*TO authenticated/)
})

test('one backend: the Edge gateway is a deny-all stub with no policy copy', () => {
  assert.match(edge, /Deno\.serve/)
  assert.match(edge, /status: 401/)
  assert.doesNotMatch(edge, /FIRECRAWL|api\.groq\.com|generativelanguage|auth\/v1\/user|SERVICE_ROLE|from '/)
  assert.equal(fs.existsSync('supabase/functions/buddy-chat/policy'), false)
  assert.equal(fs.existsSync('scripts/sync-edge-policy.mjs'), false)
  assert.equal(fs.existsSync('supabase/functions/buddy-model-health'), false)
  const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'))
  assert.equal('sync:policy' in pkg.scripts, false)
})

test('chat route checks the owner and kill switch before starting a turn', () => {
  const ownerAt = chatRoute.indexOf('requireOwner()')
  const parseAt = chatRoute.indexOf('parseJson(request, ChatBodySchema)')
  const policyAt = chatRoute.indexOf('loadChatPolicy(owner.supabase, owner.userId)')
  const killAt = chatRoute.indexOf('checkKillSwitch(policy.settings)')
  const rpcAt = chatRoute.indexOf("rpc('buddy_start_chat_turn'")
  assert.ok(ownerAt > 0 && parseAt > 0 && policyAt > 0 && killAt > 0 && rpcAt > 0)
  assert.ok(ownerAt < parseAt, 'owner check must run before body parsing')
  assert.ok(parseAt < policyAt && policyAt < killAt && killAt < rpcAt, 'policy checks must run before the start RPC')
  assert.match(chatRoute, /paused: true/)
  assert.match(chatRoute, /budget_exceeded: true/)
  assert.match(chatRoute, /rpc\('buddy_finish_chat_turn'/)
  assert.match(chatRoute, /rpc\('buddy_fail_chat_turn'/)
  assert.match(chatRoute, /text\/event-stream/)
})

test('the settings route requires the owner, validates the body and audits the change', () => {
  assert.match(settingsRoute, /requireOwner\(\)/)
  assert.match(settingsRoute, /SettingsSchema = z\.object\(\{ killSwitch: z\.boolean\(\) \}\)/)
  assert.match(settingsRoute, /isSameOrigin\(request\)/)
  assert.match(settingsRoute, /parseJson\(request, SettingsSchema\)/)
  assert.match(settingsRoute, /from\('buddy_task_events'\)\.insert/)
  assert.match(settingsRoute, /checkKillSwitch\(\{ kill_switch: row\.kill_switch \}\)/)
})

test('the shell reads the kill switch and the write stays routed for U6', () => {
  assert.match(chip, /fetch\('\/api\/workspace\/settings'/)
  assert.match(chip, /Kill switch/)
  assert.match(chip, /'unknown'/, 'a failed read must show unknown, never off')
  assert.match(settingsRoute, /export async function PUT/)
  assert.match(settingsRoute, /SettingsSchema = z\.object\(\{ killSwitch: z\.boolean\(\) \}\)/)
})

test('the coding Bud file declares every frontmatter field', () => {
  for (const field of ['slug', 'charter', 'tools', 'permission_profile', 'model_policy', 'runner', 'memory_namespace', 'data_classes', 'rule_of_two']) {
    assert.match(bud, new RegExp(`^${field}: `, 'm'), `missing ${field}`)
  }
})

test('seed script validates the Bud files in dry-run mode without a database', () => {
  const output = execFileSync(process.execPath, ['scripts/seed-buds.mjs', '--dry-run'], { encoding: 'utf8' })
  assert.match(output, /ok buds\/coding\/BUD\.md \(coding\)/)
  assert.match(output, /Dry run: 1 Bud file\(s\) valid/)
})
