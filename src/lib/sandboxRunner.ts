import { checkEgress } from './policy/egress.ts'
import {
  BUDDY_APP_HOST,
  SANDBOX_EGRESS_HOSTS,
  SANDBOX_PROVIDER,
  buildSandboxEnv,
  checkProviderBroker,
} from './policy/sandbox.ts'

// Phase 6 Vercel Sandbox runner adapter. It builds each sandbox with the
// allowlisted environment and egress hosts, and sends model calls to the
// credential broker. The sandbox never holds a provider key.

export const BROKER_PATH = '/api/buddy/broker'
export const BROKER_URL = `https://${BUDDY_APP_HOST}${BROKER_PATH}`

const MAX_PAYLOAD_BYTES = 256_000

export type SandboxStartSpec = {
  provider: typeof SANDBOX_PROVIDER
  env: Record<string, string>
  egress: { allowedHosts: string[]; allowHttp: false }
  brokerUrl: string
  taskId: string
  workdir: string
}

export type SandboxStartSpecResult =
  | { ok: true; spec: SandboxStartSpec }
  | { ok: false; status: number; error: string }

export function buildSandboxStartSpec(input: {
  envSource: Record<string, string | undefined>
  taskId: unknown
  workdir?: unknown
  brokerUrl?: string
}): SandboxStartSpecResult {
  const taskId = typeof input.taskId === 'string' ? input.taskId.trim() : ''
  if (!taskId) return { ok: false, status: 400, error: 'Task id is required.' }

  const source = input.envSource ?? {}
  const brokerToken = typeof source.BUDDY_BROKER_TOKEN === 'string' ? source.BUDDY_BROKER_TOKEN.trim() : ''
  if (!brokerToken) return { ok: false, status: 503, error: 'Broker token is not configured for the sandbox.' }

  const brokerUrl = input.brokerUrl ?? BROKER_URL
  const brokerEgress = checkEgress({ url: brokerUrl, allowedHosts: SANDBOX_EGRESS_HOSTS })
  if (!brokerEgress.allowed) {
    return { ok: false, status: 403, error: brokerEgress.reason ?? 'Broker URL is not on the sandbox egress allowlist.' }
  }

  const workdir = typeof input.workdir === 'string' && input.workdir.trim() ? input.workdir.trim() : `/sandbox/${taskId}`
  const env = buildSandboxEnv({ ...source, BUDDY_TASK_ID: taskId, BUDDY_WORKDIR: workdir, BUDDY_BROKER_TOKEN: brokerToken })
  return {
    ok: true,
    spec: {
      provider: SANDBOX_PROVIDER,
      env,
      // Vercel Sandbox network policy: allow only these hosts over https. All
      // other hosts, private addresses and plain http stay blocked.
      egress: { allowedHosts: [...SANDBOX_EGRESS_HOSTS], allowHttp: false },
      brokerUrl,
      taskId,
      workdir,
    },
  }
}

export type BrokerHttpRequest = {
  url: string
  method: 'POST'
  headers: Record<string, string>
  body: string
  redirect: 'error'
}

export type BrokerRequestResult =
  | { ok: true; request: BrokerHttpRequest }
  | { ok: false; status: number; body: Record<string, unknown> }

// Build the broker request that the sandbox sends. The provider key is never
// part of it, and estimatedUsd is never sent: the broker sets the cost.
export function buildBrokerRequest(input: {
  brokerUrl: string
  brokerToken: unknown
  request: unknown
}): BrokerRequestResult {
  const token = typeof input.brokerToken === 'string' ? input.brokerToken.trim() : ''
  if (!token) return { ok: false, status: 503, body: { error: 'Broker token is not configured for the sandbox.' } }

  const brokerEgress = checkEgress({ url: input.brokerUrl, allowedHosts: SANDBOX_EGRESS_HOSTS })
  if (!brokerEgress.allowed) {
    return { ok: false, status: 403, body: { error: brokerEgress.reason ?? 'Broker URL is not on the sandbox egress allowlist.' } }
  }

  if (!input.request || typeof input.request !== 'object' || Array.isArray(input.request)) {
    return { ok: false, status: 400, body: { error: 'Request must be an object.' } }
  }
  const record = input.request as Record<string, unknown>
  const provider = typeof record.provider === 'string' ? record.provider.trim().toLowerCase() : ''
  if (provider !== 'groq' && provider !== 'google') {
    return { ok: false, status: 400, body: { error: 'Unknown provider.' } }
  }
  if (typeof record.url !== 'string' || !record.url.trim()) {
    return { ok: false, status: 400, body: { error: 'Provider URL is required.' } }
  }
  const dataClass = record.dataClass === undefined ? 'P1' : record.dataClass
  if (dataClass !== 'P0' && dataClass !== 'P1' && dataClass !== 'P2') {
    return { ok: false, status: 400, body: { error: 'Unknown data class.' } }
  }
  if (!record.payload || typeof record.payload !== 'object' || Array.isArray(record.payload)) {
    return { ok: false, status: 400, body: { error: 'payload must be an object.' } }
  }
  const payload = record.payload as Record<string, unknown>
  if (Buffer.byteLength(JSON.stringify(payload)) > MAX_PAYLOAD_BYTES) {
    return { ok: false, status: 413, body: { error: 'payload is too large.' } }
  }

  // Reuse the broker policy checks for provider, exact provider host and data
  // class. Budget is enforced by the broker route, which reads spend from the database.
  const decision = checkProviderBroker({
    provider,
    url: record.url,
    dataClass,
    spentUsd: 0,
    budgetUsd: 1,
  })
  if (!decision.allowed) {
    return { ok: false, status: 403, body: { error: decision.reason ?? 'Provider request is not allowed.' } }
  }

  return {
    ok: true,
    request: {
      url: input.brokerUrl,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-buddy-broker-token': token,
      },
      body: JSON.stringify({ provider, url: record.url.trim(), dataClass, payload }),
      redirect: 'error',
    },
  }
}

export type SandboxBrokerResult = {
  status: number
  body: Record<string, unknown>
}

// Send a prepared broker request. Used inside the sandbox and by offline tests.
export async function sendBrokerRequest(
  request: BrokerHttpRequest,
  fetchImpl: typeof fetch = fetch,
): Promise<SandboxBrokerResult> {
  let response: Response
  try {
    response = await fetchImpl(request.url, {
      method: request.method,
      headers: request.headers,
      body: request.body,
      redirect: request.redirect,
      cache: 'no-store',
    })
  } catch {
    return { status: 502, body: { error: 'Broker request failed.' } }
  }

  let text = ''
  try {
    text = await response.text()
  } catch {
    text = ''
  }
  let parsed: unknown = null
  try {
    parsed = JSON.parse(text)
  } catch {
    parsed = null
  }
  const body = parsed && typeof parsed === 'object' && !Array.isArray(parsed)
    ? (parsed as Record<string, unknown>)
    : { text }
  const status = Number.isInteger(response.status) && response.status >= 100 && response.status <= 599
    ? response.status
    : 502
  return { status, body }
}

export type RunnerSandbox = {
  callBroker(request: BrokerHttpRequest): Promise<SandboxBrokerResult>
  stop(): Promise<void>
}

// Port for the @vercel/sandbox client. The live client starts a Vercel Sandbox
// with spec.env and spec.egress, then runs the broker request inside it.
export type RunnerClient = {
  start(spec: SandboxStartSpec): Promise<RunnerSandbox>
}

// Start a sandbox with the egress allowlist and allowlisted env, send one
// broker request, and stop the sandbox. Denied requests never start a sandbox.
export async function runSandboxTask(input: {
  client: RunnerClient
  envSource: Record<string, string | undefined>
  taskId: unknown
  workdir?: unknown
  brokerUrl?: string
  request: unknown
}): Promise<SandboxBrokerResult> {
  const builtSpec = buildSandboxStartSpec({
    envSource: input.envSource,
    taskId: input.taskId,
    workdir: input.workdir,
    brokerUrl: input.brokerUrl,
  })
  if (!builtSpec.ok) return { status: builtSpec.status, body: { error: builtSpec.error } }

  const builtRequest = buildBrokerRequest({
    brokerUrl: builtSpec.spec.brokerUrl,
    brokerToken: builtSpec.spec.env.BUDDY_BROKER_TOKEN,
    request: input.request,
  })
  if (!builtRequest.ok) return { status: builtRequest.status, body: builtRequest.body }

  let sandbox: RunnerSandbox
  try {
    sandbox = await input.client.start(builtSpec.spec)
  } catch {
    return { status: 502, body: { error: 'Sandbox could not start.' } }
  }
  try {
    return await sandbox.callBroker(builtRequest.request)
  } catch {
    return { status: 502, body: { error: 'Broker request failed.' } }
  } finally {
    try {
      await sandbox.stop()
    } catch {
      // Stop failures must not hide the task result.
    }
  }
}
