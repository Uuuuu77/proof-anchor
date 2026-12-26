// P0 sign-in behavior: the server callback exchanges the code once, the proxy
// enforces membership and sends a CSP nonce, and requireOwner requires both a
// valid session and workbook membership.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { loadRoute } from './helpers/route-harness.mjs'

process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://project.supabase.test'
process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_test'
delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY


// --- Auth callback route ---

const callbackRoute = await loadRoute('src/app/auth/callback/route.ts')
const callback = callbackRoute.handlers.GET

test('callback without a code redirects to sign-in and does not create a client', async () => {
  callbackRoute.reset()
  const response = await callback(new Request('http://localhost/auth/callback'))
  assert.equal(response.status, 307)
  assert.equal(response.headers.get('location'), 'http://localhost/sign-in?error=callback')
  assert.equal(callbackRoute.ssr.calls.length, 0)
})

test('callback exchanges the code once, sets the session cookie and redirects to the safe next path', async () => {
  callbackRoute.reset()
  const exchanged = []
  callbackRoute.ssr.exchange = async (code, options) => {
    exchanged.push(code)
    options.cookies.setAll([
      { name: 'sb-access-token', value: 'access-1', options: { path: '/', maxAge: 3600, sameSite: 'lax' } },
      { name: 'sb-refresh-token', value: 'refresh-1', options: { path: '/', maxAge: 3600, sameSite: 'lax' } },
    ])
    return { data: { session: { access_token: 'access-1' } }, error: null }
  }
  const response = await callback(new Request('http://localhost/auth/callback?code=code-123&next=/settings'))
  assert.deepEqual(exchanged, ['code-123'])
  assert.equal(callbackRoute.ssr.calls.length, 1)
  assert.equal(callbackRoute.ssr.calls[0].url, 'https://project.supabase.test')
  assert.equal(callbackRoute.ssr.calls[0].key, 'sb_publishable_test')
  assert.equal(response.status, 307)
  assert.equal(response.headers.get('location'), 'http://localhost/settings')
  const cookies = response.headers.getSetCookie?.() ?? [response.headers.get('set-cookie')]
  const joined = cookies.join('\n')
  assert.match(joined, /sb-access-token=access-1/)
  assert.match(joined, /sb-refresh-token=refresh-1/)
  assert.match(joined, /Path=\//)
  assert.match(joined, /Max-Age=3600/)
})

const OFF_SITE_NEXT = [
  '//evil.example',
  '//evil.example/chat',
  '///evil.example',
  'https://evil.example',
  'https:/evil.example',
  'javascript:alert(1)',
  '/\\evil.example',
  '/\\/evil.example',
  '\\evil.example',
  '\\/evil.example',
  '/\t/evil.example',
  '/\n/evil.example',
  ' /settings',
  '/ /evil.example',
  '//user@evil.example',
]

test('safeNext returns /chat for every off-site or malformed candidate', () => {
  const { safeNext } = callbackRoute.module
  for (const next of OFF_SITE_NEXT) {
    assert.equal(safeNext(next, 'http://localhost'), '/chat', `expected /chat for ${JSON.stringify(next)}`)
  }
  assert.equal(safeNext(null, 'http://localhost'), '/chat')
  assert.equal(safeNext('', 'http://localhost'), '/chat')
})

test('safeNext keeps a normalised on-site path with query and hash', () => {
  const { safeNext } = callbackRoute.module
  assert.equal(safeNext('/settings', 'http://localhost'), '/settings')
  assert.equal(safeNext('/chat?tab=1#top', 'http://localhost'), '/chat?tab=1#top')
  assert.equal(safeNext('/a/b', 'https://proof-anchor.vercel.app'), '/a/b')
})

test('callback never redirects off-site from a backslash or an absolute host', async () => {
  callbackRoute.reset()
  for (const next of OFF_SITE_NEXT) {
    const response = await callback(new Request(`http://localhost/auth/callback?code=code-1&next=${encodeURIComponent(next)}`))
    assert.equal(response.status, 307)
    assert.equal(response.headers.get('location'), 'http://localhost/chat', `expected /chat for ${JSON.stringify(next)}`)
  }
})

test('callback keeps a valid on-site next path', async () => {
  callbackRoute.reset()
  const response = await callback(new Request('http://localhost/auth/callback?code=code-1&next=%2Fchat%3Ftab%3D1'))
  assert.equal(response.status, 307)
  assert.equal(response.headers.get('location'), 'http://localhost/chat?tab=1')
})

test('callback exchange failure redirects to sign-in with an error and no session cookie', async () => {
  callbackRoute.reset()
  callbackRoute.ssr.exchange = async () => ({ data: { session: null }, error: { message: 'invalid grant' } })
  const response = await callback(new Request('http://localhost/auth/callback?code=bad-code'))
  assert.equal(response.status, 307)
  assert.equal(response.headers.get('location'), 'http://localhost/sign-in?error=callback')
  assert.equal(response.headers.get('set-cookie'), null)
})

test('callback without Supabase config redirects to a config error', async () => {
  callbackRoute.reset()
  const savedUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  delete process.env.NEXT_PUBLIC_SUPABASE_URL
  try {
    const response = await callback(new Request('http://localhost/auth/callback?code=code-123'))
    assert.equal(response.status, 307)
    assert.equal(response.headers.get('location'), 'http://localhost/sign-in?error=config')
    assert.equal(callbackRoute.ssr.calls.length, 0)
  } finally {
    process.env.NEXT_PUBLIC_SUPABASE_URL = savedUrl
  }
})

// --- Proxy ---

const proxyModule = await loadRoute('src/proxy.ts')
const proxy = proxyModule.module.proxy

function proxyRequest(pathname, headers = {}) {
  const url = new URL(`https://proof-anchor.vercel.app${pathname}`)
  const request = new Request(url, { headers: { host: 'proof-anchor.vercel.app', ...headers } })
  Object.defineProperty(request, 'nextUrl', {
    value: { pathname: url.pathname, origin: url.origin, clone: () => new URL(url.href) },
    configurable: true,
  })
  request.cookies = { getAll: () => [], set: () => {} }
  return request
}

test('proxy sends a per-request CSP nonce on public pages without asking Supabase', async () => {
  proxyModule.reset()
  proxyModule.ssr.getUser = async () => { throw new Error('public path must not check the session') }
  const first = await proxy(proxyRequest('/sign-in'))
  const second = await proxy(proxyRequest('/sign-in'))
  assert.equal(first.status, 200)
  assert.equal(second.status, 200)
  const csp = first.headers.get('content-security-policy')
  assert.ok(csp)
  const nonce = /'nonce-([^']+)'/.exec(csp)?.[1]
  assert.ok(nonce)
  assert.match(csp, /'strict-dynamic'/)
  assert.match(csp, /object-src 'none'/)
  assert.match(csp, /frame-ancestors 'none'/)
  assert.match(csp, /upgrade-insecure-requests/)
  assert.equal(first.headers.get('x-test-request-nonce'), nonce)
  assert.equal(first.headers.get('x-test-request-csp'), csp)
  const secondNonce = /'nonce-([^']+)'/.exec(second.headers.get('content-security-policy') ?? '')?.[1]
  assert.notEqual(nonce, secondNonce)
  assert.equal(proxyModule.ssr.calls.length, 0)
})

test('proxy redirects unauthenticated visitors to /sign-in', async () => {
  proxyModule.reset()
  proxyModule.ssr.getUser = async () => ({ data: { user: null }, error: { message: 'no session' } })
  const response = await proxy(proxyRequest('/chat'))
  assert.equal(response.status, 307)
  assert.equal(new URL(response.headers.get('location')).pathname, '/sign-in')
  assert.equal(proxyModule.ssr.rpcCalls.length, 0)
})

test('proxy redirects a valid session whose user is not a workspace member', async () => {
  proxyModule.reset()
  proxyModule.ssr.getUser = async () => ({ data: { user: { id: 'other-user' } }, error: null })
  proxyModule.ssr.rpc = async () => ({ data: false, error: null })
  const response = await proxy(proxyRequest('/chat'))
  assert.equal(response.status, 307)
  assert.equal(new URL(response.headers.get('location')).pathname, '/sign-in')
  assert.equal(proxyModule.ssr.rpcCalls.length, 1)
  assert.equal(proxyModule.ssr.rpcCalls[0][0], 'is_buddy_workspace_member')
})

test('proxy allows a member and keeps the CSP header', async () => {
  proxyModule.reset()
  proxyModule.ssr.getUser = async () => ({ data: { user: { id: 'owner-user' } }, error: null })
  proxyModule.ssr.rpc = async () => ({ data: true, error: null })
  const response = await proxy(proxyRequest('/chat'))
  assert.equal(response.status, 200)
  assert.match(response.headers.get('content-security-policy') ?? '', /'nonce-/)
  assert.equal(proxyModule.ssr.rpcCalls[0][0], 'is_buddy_workspace_member')
  assert.equal(proxyModule.ssr.calls[0].url, 'https://project.supabase.test')
  assert.equal(proxyModule.ssr.calls[0].key, 'sb_publishable_test')
})

test('proxy redirects when the membership check errors', async () => {
  proxyModule.reset()
  proxyModule.ssr.getUser = async () => ({ data: { user: { id: 'owner-user' } }, error: null })
  proxyModule.ssr.rpc = async () => ({ data: null, error: { message: 'connection refused' } })
  const response = await proxy(proxyRequest('/today'))
  assert.equal(response.status, 307)
  assert.equal(new URL(response.headers.get('location')).pathname, '/sign-in')
})

// --- requireOwner module behavior with a stubbed db module ---

const tempDir = fs.mkdtempSync(path.join(process.cwd(), '.auth-test-'))
const dbStubPath = path.join(tempDir, 'db-stub.mjs')
const dbStub = `export const dbState = {
  cookieUser: { id: 'owner-user', email: 'john@example.com' },
  cookieError: null,
  bearerUser: { id: 'bearer-user', email: 'john@example.com' },
  bearerError: null,
  token: null,
  member: true,
  memberError: null,
  clients: [],
}
export function resetDb() {
  dbState.cookieUser = { id: 'owner-user', email: 'john@example.com' }
  dbState.cookieError = null
  dbState.bearerUser = { id: 'bearer-user', email: 'john@example.com' }
  dbState.bearerError = null
  dbState.token = null
  dbState.member = true
  dbState.memberError = null
  dbState.clients = []
}
function makeClient(kind) {
  dbState.clients.push(kind)
  return {
    auth: {
      getUser: async () => {
        if (kind === 'cookie') {
          return dbState.cookieError
            ? { data: { user: null }, error: dbState.cookieError }
            : { data: { user: dbState.cookieUser }, error: null }
        }
        return dbState.bearerError
          ? { data: { user: null }, error: dbState.bearerError }
          : { data: { user: dbState.bearerUser }, error: null }
      },
    },
    rpc: async (name) => {
      dbState.clients.push(\`\${kind}:rpc:\${name}\`)
      return { data: dbState.member, error: dbState.memberError }
    },
  }
}
export async function createUserSupabase() { return makeClient('cookie') }
export async function createUserSupabaseFromToken(token) { dbState.clients.push(\`bearer-token:\${token}\`); return makeClient('bearer') }
export async function getBearerToken() { return dbState.token }
`
fs.writeFileSync(dbStubPath, dbStub)
let authSource = fs.readFileSync('src/server/auth/index.ts', 'utf8')
authSource = authSource.replace(/from ['"]\.\.\/db\/index\.ts['"]/g, `from '${pathToFileURL(dbStubPath).href}'`)
const authPath = path.join(tempDir, 'auth.ts')
fs.writeFileSync(authPath, authSource)
fs.writeFileSync(path.join(tempDir, 'package.json'), JSON.stringify({ type: 'module' }))
let authModule
let dbModule
try {
  authModule = await import(pathToFileURL(authPath).href)
  dbModule = await import(pathToFileURL(dbStubPath).href)
} finally {
  fs.rmSync(tempDir, { recursive: true, force: true })
}
const { requireOwner, isSameOrigin } = authModule
const dbState = dbModule.dbState

test('requireOwner accepts a cookie session that is a workspace member', async () => {
  dbModule.resetDb()
  const result = await requireOwner()
  assert.equal(result.ok, true)
  assert.equal(result.owner.userId, 'owner-user')
  assert.equal(result.owner.email, 'john@example.com')
  assert.ok(dbState.clients.includes('cookie:rpc:is_buddy_workspace_member'))
})

test('requireOwner refuses a valid session that is not a workspace member', async () => {
  dbModule.resetDb()
  dbState.member = false
  const result = await requireOwner()
  assert.equal(result.ok, false)
  assert.equal(result.status, 403)
  assert.equal(result.code, 'not_authorized')
  assert.match(result.nextStep, /approved Google account/)
})

test('requireOwner accepts a bearer session with no cookie when the token belongs to a member', async () => {
  dbModule.resetDb()
  dbState.cookieError = { message: 'no session' }
  dbState.token = 'session-token-1'
  const result = await requireOwner()
  assert.equal(result.ok, true)
  assert.equal(result.owner.userId, 'bearer-user')
  assert.ok(dbState.clients.includes('bearer-token:session-token-1'))
  assert.ok(dbState.clients.includes('bearer:rpc:is_buddy_workspace_member'))
})

test('requireOwner returns signed_out with no session or an invalid bearer token', async () => {
  dbModule.resetDb()
  dbState.cookieError = { message: 'no session' }
  const result = await requireOwner()
  assert.equal(result.ok, false)
  assert.equal(result.status, 401)
  assert.equal(result.code, 'signed_out')

  dbModule.resetDb()
  dbState.cookieError = { message: 'no session' }
  dbState.token = 'bad-token'
  dbState.bearerError = { message: 'invalid jwt' }
  const bad = await requireOwner()
  assert.equal(bad.ok, false)
  assert.equal(bad.status, 401)
})

test('requireOwner returns database_down when the membership check errors', async () => {
  dbModule.resetDb()
  dbState.memberError = { message: 'connection refused' }
  const result = await requireOwner()
  assert.equal(result.ok, false)
  assert.equal(result.status, 503)
  assert.equal(result.code, 'database_down')
})

test('isSameOrigin allows missing Origin and matching hosts, and rejects others', () => {
  assert.equal(isSameOrigin(new Request('http://localhost/x', { method: 'POST' })), true)
  assert.equal(isSameOrigin(new Request('http://localhost/x', { method: 'POST', headers: { origin: 'https://app.example', host: 'app.example' } })), true)
  assert.equal(isSameOrigin(new Request('http://localhost/x', { method: 'POST', headers: { origin: 'https://evil.example', host: 'app.example' } })), false)
  assert.equal(isSameOrigin(new Request('http://localhost/x', { method: 'POST', headers: { origin: 'not a url', host: 'app.example' } })), false)
})
