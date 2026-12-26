// Loads a Next route handler with stubbed `next/server`, `pg` and
// `@/lib/server/auth` modules. Node strips the TypeScript types natively; the
// import specifiers are rewritten to local stub files so the real handler code
// runs without Next, a database, or a network.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const NEXT_SERVER_STUB = `export class NextRequest {}
export const NextResponse = {
  json(body, init = {}) {
    return new Response(JSON.stringify(body), {
      status: init.status ?? 200,
      headers: { 'Content-Type': 'application/json' },
    })
  },
}
`

const PG_STUB = `export const pgState = {
  calls: [],
  handler: async () => ({ rows: [], rowCount: 0 }),
}
export class Pool {
  constructor() {}
  query(sql, params) {
    pgState.calls.push({ sql, params })
    return pgState.handler(sql, params)
  }
}
`

const AUTH_STUB = `export const DEFAULT_USER = { id: 'user-1', email: 'john@example.com', accessToken: 'session-token' }
let current = async () => DEFAULT_USER
export function requireBuddyUser() {
  return current()
}
export function setRequireBuddyUser(fn) {
  current = fn
}
`

export async function loadRoute(routePath) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'buddy-route-'))
  fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ type: 'module' }))

  const stubs = {
    nextServer: path.join(dir, 'next-server.mjs'),
    pg: path.join(dir, 'pg.mjs'),
    auth: path.join(dir, 'auth.mjs'),
  }
  fs.writeFileSync(stubs.nextServer, NEXT_SERVER_STUB)
  fs.writeFileSync(stubs.pg, PG_STUB)
  fs.writeFileSync(stubs.auth, AUTH_STUB)

  let source = fs.readFileSync(routePath, 'utf8')
  const rewrites = [
    [/from ['"]next\/server['"]/, `from '${pathToFileURL(stubs.nextServer).href}'`],
    [/from ['"]pg['"]/, `from '${pathToFileURL(stubs.pg).href}'`],
    [/from ['"]@\/lib\/server\/auth['"]/, `from '${pathToFileURL(stubs.auth).href}'`],
    [/from ['"]@\/lib\/modelHealth(?:\.ts)?['"]/, `from '${pathToFileURL(path.resolve('src/lib/modelHealth.ts')).href}'`],
  ]
  for (const [pattern, replacement] of rewrites) {
    if (source.match(pattern)) source = source.replace(pattern, replacement)
  }

  const routeFile = path.join(dir, 'route.ts')
  fs.writeFileSync(routeFile, source)

  let route
  let pg
  let auth
  try {
    route = await import(pathToFileURL(routeFile).href)
    pg = await import(pathToFileURL(stubs.pg).href)
    auth = await import(pathToFileURL(stubs.auth).href)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }

  return {
    handler: route.GET ?? route.POST,
    handlers: { GET: route.GET, POST: route.POST, PUT: route.PUT, DELETE: route.DELETE },
    pg: pg.pgState,
    auth,
    reset() {
      pg.pgState.calls = []
      pg.pgState.handler = async () => ({ rows: [], rowCount: 0 })
      auth.setRequireBuddyUser(async () => auth.DEFAULT_USER)
    },
  }
}

export function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

export async function withFetch(impl, run) {
  const original = globalThis.fetch
  const calls = []
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), init })
    return impl(String(url), init ?? {})
  }
  try {
    return await run(calls)
  } finally {
    globalThis.fetch = original
  }
}
