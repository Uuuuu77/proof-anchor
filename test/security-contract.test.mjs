import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

const auth = fs.readFileSync('src/lib/server/auth.ts', 'utf8')
const buddyChatRoute = fs.readFileSync('src/app/api/buddy/chat/route.ts', 'utf8')
const workspaceSkillsRoute = fs.readFileSync('src/app/api/workspace/skills/route.ts', 'utf8')
const migration = fs.readFileSync('supabase/migrations/20260924150000_secure_buddy_workspace.sql', 'utf8')
const edge = fs.readFileSync('supabase/functions/buddy-chat/index.ts', 'utf8')

test('allowlist comparison is normalized and fails closed', () => {
  assert.match(auth, /email\.trim\(\)\.toLowerCase\(\) === allowedEmail\.trim\(\)\.toLowerCase\(\)/)
  assert.match(auth, /Boolean\(allowedEmail\)/)
  assert.match(auth, /SUPABASE_SERVICE_ROLE_KEY/)
})

test('every Buddy data table has membership plus owner RLS enforcement', () => {
  assert.match(migration, /FOREACH table_name IN ARRAY ARRAY\['buddy_projects','buddy_instructions','buddy_memories','buddy_conversations','buddy_messages','buddy_actions'\]/)
  assert.match(migration, /ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY/)
  assert.match(migration, /is_buddy_workspace_member\(\) AND owner_id = auth\.uid\(\)/)
  assert.match(migration, /is_buddy_workspace_member\(\) AND user_id = auth\.uid\(\)/)
})

test('the edge model gateway validates a real allowed session before provider calls', () => {
  assert.match(edge, /auth\/v1\/user/)
  assert.match(edge, /BUDDY_ALLOWED_EMAIL/)
  assert.match(edge, /return json\(\{ error: 'Unauthorized' \}, 401\)/)
  assert.doesNotMatch(edge, /FIRECRAWL_API_KEY/)
})

test('Buddy gateways forward the normalized verified token exactly once', () => {
  assert.match(auth, /type AuthorizedUser = \{ id: string; email: string; accessToken: string \}/)
  assert.match(auth, /accessToken: token/)

  for (const route of [buddyChatRoute, workspaceSkillsRoute]) {
    assert.match(route, /Authorization: `Bearer \$\{user\.accessToken\}`/)
    assert.doesNotMatch(route, /Bearer \$\{request\.headers\.get\('authorization'\)\}/)
  }
})
