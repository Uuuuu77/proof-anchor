// Loads a Next route handler (or proxy module) with stubbed `next/server`,
// `@supabase/ssr` and `@/server/auth` modules. Node strips the TypeScript types
// natively; `@/` import specifiers are rewritten to local .ts file URLs so the
// real route code runs without Next, a database, or a network.
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const NEXT_SERVER_STUB = `function serializeCookie(name, value, options = {}) {
  const parts = [\`\${name}=\${value}\`]
  if (options.maxAge !== undefined) parts.push(\`Max-Age=\${Math.floor(options.maxAge)}\`)
  if (options.expires) parts.push(\`Expires=\${new Date(options.expires).toUTCString()}\`)
  if (options.path) parts.push(\`Path=\${options.path}\`)
  if (options.domain) parts.push(\`Domain=\${options.domain}\`)
  if (options.sameSite) parts.push(\`SameSite=\${options.sameSite}\`)
  if (options.secure) parts.push('Secure')
  if (options.httpOnly) parts.push('HttpOnly')
  return parts.join('; ')
}
function withCookies(response) {
  response.cookies = {
    set(name, value, options = {}) {
      response.headers.append('Set-Cookie', serializeCookie(name, value, options))
    },
  }
  return response
}
export class NextRequest extends Request {}
export const NextResponse = {
  json(body, init = {}) {
    const response = new Response(JSON.stringify(body), {
      status: init.status ?? 200,
      headers: { 'Content-Type': 'application/json', ...(init.headers ?? {}) },
    })
    return withCookies(response)
  },
  redirect(url, init = {}) {
    const response = new Response(null, {
      status: init.status ?? 307,
      headers: { Location: String(url), ...(init.headers ?? {}) },
    })
    return withCookies(response)
  },
  next(init = {}) {
    const response = new Response(null, { status: 200 })
    const requestHeaders = init?.request?.headers
    if (requestHeaders) {
      response.headers.set('x-test-request-nonce', String(requestHeaders.get('x-nonce') ?? ''))
      response.headers.set('x-test-request-csp', String(requestHeaders.get('Content-Security-Policy') ?? ''))
    }
    return withCookies(response)
  },
}
`

const AUTH_STUB = `const signedOut = {
  ok: false,
  status: 401,
  code: 'signed_out',
  error: 'You are signed out.',
  nextStep: 'Sign in with Google again.',
}
export const authState = { result: signedOut }
export function setOwner(owner) {
  authState.result = { ok: true, owner }
}
export function setFailure(failure = {}) {
  authState.result = {
    ok: false,
    status: failure.status ?? signedOut.status,
    code: failure.code ?? signedOut.code,
    error: failure.error ?? signedOut.error,
    nextStep: failure.nextStep ?? signedOut.nextStep,
  }
}
export function resetAuth() {
  authState.result = signedOut
}
export async function requireOwner() {
  return authState.result
}
export function isSameOrigin(request) {
  const origin = request.headers.get('origin')
  if (!origin) return true
  const host = request.headers.get('host') ?? request.headers.get('x-forwarded-host')
  if (!host) return false
  try {
    return new URL(origin).host.toLowerCase() === host.toLowerCase()
  } catch {
    return false
  }
}
`

const SSR_STUB = `export const ssrState = {
  calls: [],
  rpcCalls: [],
  exchange: async () => ({ data: { session: { access_token: 'session-token' } }, error: null }),
  getUser: async () => ({ data: { user: null }, error: { message: 'no session' } }),
  rpc: async () => ({ data: null, error: null }),
}
export function resetSsr() {
  ssrState.calls = []
  ssrState.rpcCalls = []
  ssrState.exchange = async () => ({ data: { session: { access_token: 'session-token' } }, error: null })
  ssrState.getUser = async () => ({ data: { user: null }, error: { message: 'no session' } })
  ssrState.rpc = async () => ({ data: null, error: null })
}
export function createServerClient(url, key, options) {
  ssrState.calls.push({ url, key, options })
  return {
    auth: {
      exchangeCodeForSession(code) { return ssrState.exchange(code, options) },
      getUser(...args) { return ssrState.getUser(...args) },
    },
    rpc(...args) { ssrState.rpcCalls.push(args); return ssrState.rpc(...args) },
  }
}
`

function rewriteSource(source, stubs, dir, counter) {
  let out = source
  out = out.replace(/from ['"]next\/server['"]/g, `from '${stubs.nextServer}'`)
  out = out.replace(/from ['"]@supabase\/ssr['"]/g, `from '${stubs.ssr}'`)
  out = out.replace(/from ['"]@\/server\/auth['"]/g, `from '${stubs.auth}'`)
  out = out.replace(/from ['"]@\/([^'"]+)['"]/g, (match, spec) => {
    const base = path.join(process.cwd(), 'src', spec)
    for (const candidate of [`${base}.ts`, `${base}.tsx`, path.join(base, 'index.ts')]) {
      if (!fs.existsSync(candidate)) continue
      const code = fs.readFileSync(candidate, 'utf8')
      if (/from ['"]next\/server['"]/.test(code)) {
        // A real module that imports next/server (for example respond.ts) is
        // copied beside the route so its import can be stubbed too.
        const dep = path.join(dir, `dep-${counter.value}.ts`)
        counter.value += 1
        fs.writeFileSync(dep, code.replace(/from ['"]next\/server['"]/g, `from '${stubs.nextServer}'`))
        return `from '${pathToFileURL(dep).href}'`
      }
      return `from '${pathToFileURL(candidate).href}'`
    }
    return match
  })
  return out
}

export async function loadRoute(routePath) {
  const dir = fs.mkdtempSync(path.join(process.cwd(), '.route-test-'))
  fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ type: 'module' }))
  const stubs = {
    nextServer: pathToFileURL(path.join(dir, 'next-server.mjs')).href,
    auth: pathToFileURL(path.join(dir, 'auth.mjs')).href,
    ssr: pathToFileURL(path.join(dir, 'ssr.mjs')).href,
  }
  fs.writeFileSync(path.join(dir, 'next-server.mjs'), NEXT_SERVER_STUB)
  fs.writeFileSync(path.join(dir, 'auth.mjs'), AUTH_STUB)
  fs.writeFileSync(path.join(dir, 'ssr.mjs'), SSR_STUB)

  const counter = { value: 0 }
  const source = rewriteSource(fs.readFileSync(routePath, 'utf8'), stubs, dir, counter)
  const routeFile = path.join(dir, 'route.ts')
  fs.writeFileSync(routeFile, source)

  let route
  let auth
  let ssr
  try {
    route = await import(pathToFileURL(routeFile).href)
    auth = await import(stubs.auth)
    ssr = await import(stubs.ssr)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }

  return {
    handler: route.GET ?? route.POST,
    handlers: { GET: route.GET, POST: route.POST, PUT: route.PUT, DELETE: route.DELETE },
    module: route,
    auth,
    ssr: ssr.ssrState,
    reset() {
      auth.resetAuth()
      ssr.resetSsr()
    },
  }
}

export function jsonResponse(body, status = 200, headers = {}) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...headers } })
}

export async function withFetch(impl, run) {
  const original = globalThis.fetch
  const calls = []
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), init: init ?? {} })
    return impl(String(url), init ?? {})
  }
  try {
    return await run(calls)
  } finally {
    globalThis.fetch = original
  }
}
