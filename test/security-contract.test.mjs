import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

const auth = fs.readFileSync('src/lib/server/auth.ts', 'utf8')
const buddyChatRoute = fs.readFileSync('src/app/api/buddy/chat/route.ts', 'utf8')
const workspaceSkillsRoute = fs.readFileSync('src/app/api/workspace/skills/route.ts', 'utf8')
const migration = fs.readFileSync('supabase/migrations/20260924150000_secure_buddy_workspace.sql', 'utf8')
const edge = fs.readFileSync('supabase/functions/buddy-chat/index.ts', 'utf8')
const authGate = fs.readFileSync('src/components/AuthGate.tsx', 'utf8')
const proxy = fs.readFileSync('src/proxy.ts', 'utf8')
const browserClient = fs.readFileSync('src/integrations/supabase/client.ts', 'utf8')
const app = fs.readFileSync('src/components/shell/AppShell.tsx', 'utf8')

test('allowlist comparison is normalized and fails closed', () => {
  assert.match(auth, /email\.trim\(\)\.toLowerCase\(\) === allowedEmail\.trim\(\)\.toLowerCase\(\)/)
  assert.match(auth, /Boolean\(allowedEmail\)/)
  assert.match(auth, /SUPABASE_SERVICE_ROLE_KEY/)
})

test('every Buddy data table has membership plus owner RLS enforcement', () => {
  assert.match(migration, /FOREACH table_name IN ARRAY ARRAY\['buddy_projects','buddy_instructions','buddy_memories','buddy_conversations','buddy_messages','buddy_actions'\]/)
  assert.match(migration, /ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY/)
  assert.match(migration, /is_buddy_workspace_member\(\) AND owner_id = auth\.uid\(\)/)
})

test('the workspace members table is locked to the security definer helper', () => {
  // The members table holds the allowlist itself, so the app role gets no policy and no grants.
  // Only public.is_buddy_workspace_member() (security definer) reads it, keyed by auth.uid().
  assert.match(migration, /ALTER TABLE public\.buddy_workspace_members ENABLE ROW LEVEL SECURITY/)
  assert.match(migration, /REVOKE ALL ON public\.buddy_workspace_members FROM anon, authenticated/)
  assert.match(migration, /SELECT EXISTS \(SELECT 1 FROM public\.buddy_workspace_members WHERE user_id = auth\.uid\(\)\)/)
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

test('OAuth sign-in exposes only the approved providers and redirects to the callback', () => {
  assert.match(authGate, /signInWithOAuth/)
  assert.match(authGate, /provider,\s*options: \{ redirectTo: `\$\{window\.location\.origin\}\/auth\/callback` \}/)
  assert.match(authGate, /signInWith\('google'\)/)
  assert.match(authGate, /signInWith\('github'\)/)
  assert.doesNotMatch(authGate, /signInWithPassword|signUp\(/)
})

test('protected pages require an allowlisted server-validated cookie session', () => {
  assert.match(browserClient, /createBrowserClient/)
  assert.match(proxy, /createServerClient/)
  assert.match(proxy, /supabase\.auth\.getUser\(\)/)
  assert.match(proxy, /user\.email\.trim\(\)\.toLowerCase\(\) !== allowedEmail/)
  assert.match(proxy, /redirectToSignIn/)
  assert.match(proxy, /'\/sign-in'/)
  assert.match(proxy, /matcher:/)
})

test('the authenticated workspace exposes a sign-out control', () => {
  assert.match(app, /const \{ signOut \} = useAuth\(\)/)
  assert.match(app, /onClick=\{\(\) => void signOut\(\)\}/)
})
