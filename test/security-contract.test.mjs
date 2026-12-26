import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

const auth = fs.readFileSync('src/server/auth/index.ts', 'utf8')
const db = fs.readFileSync('src/server/db/index.ts', 'utf8')
const v9Migration = fs.readFileSync('supabase/migrations/20261226130000_buddy_v9_p0_runtime.sql', 'utf8')
const secureMigration = fs.readFileSync('supabase/migrations/20260924150000_secure_buddy_workspace.sql', 'utf8')
const authGate = fs.readFileSync('src/components/AuthGate.tsx', 'utf8')
const proxy = fs.readFileSync('src/proxy.ts', 'utf8')
const nextConfig = fs.readFileSync('next.config.ts', 'utf8')
const browserClient = fs.readFileSync('src/integrations/supabase/client.ts', 'utf8')
const callbackRoute = fs.readFileSync('src/app/auth/callback/route.ts', 'utf8')
const app = fs.readFileSync('src/components/shell/AppShell.tsx', 'utf8')
const rootLayout = fs.readFileSync('src/app/layout.tsx', 'utf8')
const themeProvider = fs.readFileSync('src/components/theme/ThemeProvider.tsx', 'utf8')

function walk(dir) {
  const out = []
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) out.push(...walk(full))
    else out.push(full)
  }
  return out
}

const routeFiles = walk('src/app/api').filter((file) => file.endsWith('route.ts')).sort()
const appPages = walk('src/app/(app)').filter((file) => file.endsWith('page.tsx') || file.endsWith('layout.tsx')).sort()

test('a test enumerates every API route and fails if it does not call requireOwner()', () => {
  assert.ok(routeFiles.length >= 14, `expected at least 14 API routes, found ${routeFiles.length}`)
  for (const file of routeFiles) {
    const source = fs.readFileSync(file, 'utf8')
    assert.match(source, /requireOwner\(\)/, `${file} must call requireOwner()`)
    assert.doesNotMatch(source, /requireBuddyUser|buddy_access_token|\bfrom ['"]pg['"]|SUPABASE_SERVICE_ROLE_KEY/, `${file} uses a removed auth or database path`)
  }
})

test('every protected page and the app layout calls requireOwner()', () => {
  assert.ok(appPages.length >= 8)
  for (const file of appPages) {
    assert.match(fs.readFileSync(file, 'utf8'), /requireOwner\(\)/, `${file} must call requireOwner()`)
  }
})

test('requireOwner requires a session and membership; the email allowlist is gone', () => {
  assert.match(auth, /\.rpc\('is_buddy_workspace_member'\)/)
  assert.match(auth, /data !== true/)
  assert.match(auth, /code: 'not_authorized'/)
  assert.doesNotMatch(auth, /BUDDY_ALLOWED_EMAIL|allowedEmail/)
  assert.doesNotMatch(db, /SERVICE_ROLE|from ['"]pg['"]/)
  const srcFiles = walk('src').filter((file) => /\.(ts|tsx)$/.test(file))
  for (const file of srcFiles) {
    const text = fs.readFileSync(file, 'utf8')
    assert.doesNotMatch(text, /buddy_access_token|requireBuddyUser|BUDDY_ALLOWED_EMAIL/, `${file} still references a removed auth path`)
  }
})

test('the old OAuth callback page is gone; the server route exchanges the code once', () => {
  assert.equal(fs.existsSync('src/app/auth/callback/page.tsx'), false)
  assert.equal(fs.existsSync('src/app/auth/callback/route.ts'), true)
  assert.match(callbackRoute, /exchangeCodeForSession\(code\)/)
  assert.equal((callbackRoute.match(/exchangeCodeForSession/g) ?? []).length, 1)
  assert.match(browserClient, /detectSessionInUrl: false/)
})

test('proxy enforces membership, a per-request CSP nonce and HSTS', () => {
  assert.match(proxy, /createServerClient/)
  assert.match(proxy, /supabase\.auth\.getUser\(\)/)
  assert.match(proxy, /rpc\('is_buddy_workspace_member'\)/)
  assert.match(proxy, /member !== true/)
  assert.match(proxy, /redirectToSignIn/)
  assert.doesNotMatch(proxy, /allowedEmail|BUDDY_ALLOWED_EMAIL/)
  assert.match(proxy, /crypto\.randomUUID\(\)/)
  assert.match(proxy, /nonce-\$\{nonce\}/)
  assert.match(proxy, /strict-dynamic/)
  assert.match(proxy, /set\('Content-Security-Policy', csp\)/)
  assert.match(nextConfig, /Strict-Transport-Security/)
  assert.doesNotMatch(nextConfig, /Content-Security-Policy-Report-Only/)
})

test('the inline theme script gets the same nonce as the CSP header', () => {
  // next-themes writes an inline script before paint. Without a nonce the
  // policy blocks it and the first paint uses the wrong theme.
  assert.match(rootLayout, /headers\(\)/)
  assert.match(rootLayout, /get\('x-nonce'\)/)
  assert.match(rootLayout, /<ThemeProvider nonce=\{nonce\}>/)
  assert.match(themeProvider, /nonce=\{nonce\}/)
  assert.match(themeProvider, /nonce\?: string/)
})

test('the new migration is additive, uses RLS and exposes only SECURITY INVOKER RPCs', () => {
  assert.doesNotMatch(v9Migration, /DROP TABLE|DROP FUNCTION|DROP SCHEMA|TRUNCATE|DELETE FROM|DROP COLUMN/i)
  assert.match(v9Migration, /CREATE TABLE IF NOT EXISTS public\.buddy_budget_reservations/)
  assert.match(v9Migration, /ALTER TABLE public\.buddy_budget_reservations ENABLE ROW LEVEL SECURITY/)
  assert.match(v9Migration, /CREATE POLICY buddy_budget_reservations_member/)
  assert.match(v9Migration, /is_buddy_workspace_member\(\) AND owner_id = auth\.uid\(\)/)
  assert.match(v9Migration, /CREATE POLICY buddy_model_health_insert/)
  assert.match(secureMigration, /FOREACH table_name IN ARRAY ARRAY\['buddy_projects','buddy_instructions','buddy_memories','buddy_conversations','buddy_messages','buddy_actions'\]/)
  assert.match(secureMigration, /REVOKE ALL ON public\.buddy_workspace_members FROM anon, authenticated/)
  assert.doesNotMatch(v9Migration, /SECURITY DEFINER/)
  for (const name of ['buddy_start_chat_turn', 'buddy_finish_chat_turn', 'buddy_fail_chat_turn']) {
    assert.match(v9Migration, new RegExp(`FUNCTION public\\.${name}`))
  }
  assert.match(v9Migration, /REVOKE ALL ON FUNCTION public\.buddy_finish_chat_turn[^\n]*FROM PUBLIC/)
  assert.match(v9Migration, /GRANT EXECUTE ON FUNCTION public\.buddy_finish_chat_turn[^\n]*TO authenticated/)
})

test('state-changing routes check the origin', () => {
  for (const file of routeFiles) {
    const source = fs.readFileSync(file, 'utf8')
    if (/export async function (POST|PUT|DELETE)/.test(source)) {
      assert.match(source, /isSameOrigin\(request\)/, `${file} must check the request origin`)
    }
  }
})

test('OAuth sign-in exposes only the approved providers and redirects to the callback', () => {
  assert.match(authGate, /signInWithOAuth/)
  assert.match(authGate, /provider,\s*options: \{ redirectTo: `\$\{window\.location\.origin\}\/auth\/callback` \}/)
  assert.match(authGate, /signInWith\('google'\)/)
  assert.match(authGate, /signInWith\('github'\)/)
  assert.doesNotMatch(authGate, /signInWithPassword|signUp\(/)
})

test('the authenticated workspace exposes a sign-out control', () => {
  assert.match(app, /const \{ signOut \} = useAuth\(\)/)
  assert.match(app, /onClick=\{\(\) => void signOut\(\)\}/)
})
