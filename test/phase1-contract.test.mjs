import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { execFileSync } from 'node:child_process'

const migration = fs.readFileSync('supabase/migrations/20261222120000_buddy_v7_phase1_foundations.sql', 'utf8')
const edge = fs.readFileSync('supabase/functions/buddy-chat/index.ts', 'utf8')
const chatRoute = fs.readFileSync('src/app/api/buddy/chat/route.ts', 'utf8')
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

test('the gateway calls checkKillSwitch and enforceBudget before any model call', () => {
  assert.match(edge, /import \{[^}]*checkKillSwitch[^}]*enforceBudget[^}]*\} from '\.\/policy\/index\.ts'/)
  const killAt = edge.indexOf('checkKillSwitch(settings)')
  const budgetAt = edge.indexOf('enforceBudget({')
  const callAt = edge.indexOf('await callTextProvider(')
  assert.ok(killAt > 0 && budgetAt > 0 && callAt > 0)
  assert.ok(killAt < callAt, 'kill switch must run before the provider call')
  assert.ok(budgetAt < callAt, 'budget must run before the provider call')
  assert.match(edge, /paused: true/)
  assert.match(edge, /budget_exceeded: true/)
  assert.match(edge, /buddy_buds\?owner_id=eq\./, 'gateway must read the Bud registry')
  assert.match(edge, /buddy_settings\?owner_id=eq\./, 'gateway must read settings')
})

test('the gateway policy copy matches src/lib/policy exactly', () => {
  const source = fs.readdirSync('src/lib/policy').filter((name) => name.endsWith('.ts')).sort()
  const copy = fs.readdirSync('supabase/functions/buddy-chat/policy').filter((name) => name.endsWith('.ts')).sort()
  assert.deepEqual(copy, source)
  for (const name of source) {
    assert.equal(
      fs.readFileSync(`supabase/functions/buddy-chat/policy/${name}`, 'utf8'),
      fs.readFileSync(`src/lib/policy/${name}`, 'utf8'),
      `${name} drifted. Run npm run sync:policy.`,
    )
  }
})

test('the gateway imports only its own files and https modules', () => {
  assert.ok([...edge.matchAll(/from '([^']+)'/g)].length >= 2, 'expected at least two imports')
  for (const spec of edge.matchAll(/from '([^']+)'/g)) {
    assert.ok(spec[1].startsWith('./') || spec[1].startsWith('https://'), `unsafe import: ${spec[1]}`)
  }
})

test('the gateway keeps the session and allowlist checks first', () => {
  const authAt = edge.indexOf('auth/v1/user')
  const killAt = edge.indexOf('checkKillSwitch(settings)')
  assert.ok(authAt > 0 && killAt > 0 && authAt < killAt)
  assert.match(edge, /return json\(\{ error: 'Unauthorized' \}, 401\)/)
})

test('the chat route forwards paused and budget states without hiding them', () => {
  assert.match(chatRoute, /if \(result\.paused === true\) return NextResponse\.json\(\{[^}]*paused: true \}, \{ status: 503 \}\)/)
  assert.match(chatRoute, /if \(result\.budget_exceeded === true\) return NextResponse\.json\(\{[^}]*budget_exceeded: true \}, \{ status: 429 \}\)/)
})

test('the settings route requires an allowlisted user and writes the kill switch event', () => {
  assert.match(settingsRoute, /requireBuddyUser\(request\)/)
  assert.match(settingsRoute, /typeof body\.killSwitch !== 'boolean'/)
  assert.match(settingsRoute, /insert into buddy_task_events/)
  assert.match(settingsRoute, /checkKillSwitch\(\{ kill_switch: row\.kill_switch \}\)/)
})

test('the shell reads the kill switch and the write stays routed for U6', () => {
  assert.match(chip, /fetch\('\/api\/workspace\/settings'/)
  assert.match(chip, /Kill switch/)
  assert.match(chip, /'unknown'/, 'a failed read must show unknown, never off')
  assert.match(settingsRoute, /method === 'PUT'|export async function PUT/)
  assert.match(settingsRoute, /typeof body\.killSwitch !== 'boolean'/)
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
