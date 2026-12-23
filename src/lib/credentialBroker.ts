import { timingSafeEqual } from 'node:crypto'
import { checkProviderBroker } from './policy/sandbox.ts'

// Phase 6 credential broker. The sandbox calls this proxy instead of a model
// provider. The proxy checks policy, injects the provider key server-side, and
// scrubs the key from the response so it never reaches the sandbox.

const MAX_PAYLOAD_BYTES = 256_000
const ESTIMATED_CALL_USD = 0.01
const DATA_CLASSES = ['P0', 'P1', 'P2']

export type BrokerForwardInput = {
  url: string
  headers: Record<string, string>
  body: string
}

export type BrokerForwardResult = {
  status: number
  text: string
}

export type BrokerForward = (input: BrokerForwardInput) => Promise<BrokerForwardResult>

export type BrokerSpendEntry = {
  provider: string
  costUsd: number
}

export type BrokerPostResult = {
  status: number
  body: Record<string, unknown>
}

export function authorizeBrokerToken(
  provided: unknown,
  expected: unknown,
): { ok: true } | { ok: false; status: 401 | 503; error: string } {
  const secret = typeof expected === 'string' ? expected.trim() : ''
  if (!secret) return { ok: false, status: 503, error: 'Broker token is not configured.' }
  const value = typeof provided === 'string' ? provided.trim() : ''
  if (!value) return { ok: false, status: 401, error: 'Unauthorized' }
  const given = Buffer.from(value)
  const wanted = Buffer.from(secret)
  if (given.length !== wanted.length || !timingSafeEqual(given, wanted)) {
    return { ok: false, status: 401, error: 'Unauthorized' }
  }
  return { ok: true }
}

function scrubSecret(text: string, secret: string): string {
  if (!secret) return text
  return text.split(secret).join('[redacted]')
}

// Database-free handler for POST /api/buddy/broker. The route supplies the
// server-side keys, the owner budget and a forward function; tests supply fakes.
export async function runBrokerPost(input: {
  body: unknown
  keys: { groq?: string; google?: string }
  paused: boolean
  spentUsd: number
  budgetUsd: number
  forward: BrokerForward
  recordSpend?: (entry: BrokerSpendEntry) => Promise<void>
}): Promise<BrokerPostResult> {
  if (input.paused !== false) {
    return { status: 503, body: { error: 'Buddy is paused.', paused: true } }
  }
  if (!input.body || typeof input.body !== 'object' || Array.isArray(input.body)) {
    return { status: 400, body: { error: 'Request body must be an object.' } }
  }
  const record = input.body as Record<string, unknown>
  const provider = typeof record.provider === 'string' ? record.provider.trim().toLowerCase() : ''
  if (provider !== 'groq' && provider !== 'google') {
    return { status: 400, body: { error: 'Unknown provider.' } }
  }
  if (typeof record.url !== 'string' || !record.url.trim()) {
    return { status: 400, body: { error: 'Provider URL is required.' } }
  }
  const dataClass = record.dataClass === undefined ? 'P1' : record.dataClass
  if (typeof dataClass !== 'string' || !DATA_CLASSES.includes(dataClass)) {
    return { status: 400, body: { error: 'Unknown data class.' } }
  }
  const estimatedUsd = record.estimatedUsd === undefined ? ESTIMATED_CALL_USD : record.estimatedUsd
  if (typeof estimatedUsd !== 'number' || !Number.isFinite(estimatedUsd) || estimatedUsd < 0) {
    return { status: 400, body: { error: 'estimatedUsd must be a non-negative number.' } }
  }
  if (!record.payload || typeof record.payload !== 'object' || Array.isArray(record.payload)) {
    return { status: 400, body: { error: 'payload must be an object.' } }
  }
  const payloadText = JSON.stringify(record.payload)
  if (Buffer.byteLength(payloadText) > MAX_PAYLOAD_BYTES) {
    return { status: 413, body: { error: 'payload is too large.' } }
  }

  const decision = checkProviderBroker({
    provider,
    url: record.url,
    dataClass,
    spentUsd: input.spentUsd,
    budgetUsd: input.budgetUsd,
    estimatedUsd,
  })
  if (!decision.allowed) {
    const budgetExceeded = /budget/i.test(decision.reason ?? '')
    return {
      status: budgetExceeded ? 429 : 403,
      body: {
        error: decision.reason ?? 'Provider request is not allowed.',
        ...(budgetExceeded ? { budget_exceeded: true } : {}),
      },
    }
  }

  const key = provider === 'groq' ? input.keys.groq : input.keys.google
  if (typeof key !== 'string' || !key.trim()) {
    return { status: 503, body: { error: 'Provider key is not configured on the broker.' } }
  }
  const secret = key.trim()
  const header = decision.injectHeader ?? (provider === 'groq' ? 'Authorization' : 'x-goog-api-key')
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    [header]: provider === 'groq' ? `Bearer ${secret}` : secret,
  }

  let upstream: BrokerForwardResult
  try {
    upstream = await input.forward({ url: record.url.trim(), headers, body: payloadText })
  } catch {
    return { status: 502, body: { error: 'Provider request failed.' } }
  }

  const status = Number.isInteger(upstream?.status) && upstream.status >= 100 && upstream.status <= 599
    ? upstream.status
    : 502

  // Record spend after a successful provider call so the daily budget limits
  // repeated calls. A failed write fails closed so budget cannot be bypassed.
  if (status >= 200 && status < 300 && input.recordSpend) {
    try {
      await input.recordSpend({ provider, costUsd: estimatedUsd })
    } catch {
      return { status: 503, body: { error: 'Spend could not be recorded.' } }
    }
  }

  const safeText = scrubSecret(String(upstream?.text ?? ''), secret)
  let parsed: unknown = null
  try {
    parsed = JSON.parse(safeText)
  } catch {
    parsed = null
  }
  const responseBody = parsed && typeof parsed === 'object' && !Array.isArray(parsed)
    ? (parsed as Record<string, unknown>)
    : { text: safeText }
  return { status, body: responseBody }
}
