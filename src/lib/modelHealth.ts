export type ModelHealthProvider = 'groq' | 'google'
export type ModelHealthOverall = 'ok' | 'failed' | 'stale' | 'unknown'

export type ModelHealthRow = {
  provider: string
  model: string
  status: string
  error: string | null
  latency_ms: number | string | null
  checked_at: string | Date
}

export type ProbeProviderResult = {
  provider: ModelHealthProvider
  model: string
  status: 'pass' | 'fail'
  error: string | null
  latencyMs: number | null
}

export type ModelHealthProviderState = {
  provider: ModelHealthProvider
  model: string
  status: 'pass' | 'fail'
  error: string | null
  latencyMs: number | null
  checkedAt: string
}

export type ModelHealthState = {
  status: ModelHealthOverall
  checkedAt: string | null
  providers: ModelHealthProviderState[]
  checkError?: string
}

export const MODEL_HEALTH_INTERVAL_MS = 24 * 60 * 60 * 1000
const PROVIDERS: ModelHealthProvider[] = ['groq', 'google']
const MAX_ERROR_LENGTH = 300
const MAX_MODEL_LENGTH = 200

function checkedTime(value: string | Date | null | undefined) {
  if (value instanceof Date) return value.getTime()
  if (typeof value !== 'string') return Number.NaN
  return Date.parse(value)
}

function latestByProvider(rows: ModelHealthRow[]) {
  const latest = new Map<ModelHealthProvider, { row: ModelHealthRow; time: number }>()
  for (const row of Array.isArray(rows) ? rows : []) {
    if (!row || (row.provider !== 'groq' && row.provider !== 'google')) continue
    if (row.status !== 'pass' && row.status !== 'fail') continue
    const time = checkedTime(row.checked_at)
    if (!Number.isFinite(time)) continue
    const current = latest.get(row.provider)
    if (!current || time > current.time) latest.set(row.provider, { row, time })
  }
  return latest
}

// Validate the Edge Function response before it is saved. Both providers must be present.
export function parseProbeResults(value: unknown): ProbeProviderResult[] | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const raw = (value as { providers?: unknown }).providers
  if (!Array.isArray(raw) || raw.length !== 2) return null
  const results: ProbeProviderResult[] = []
  for (const item of raw) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return null
    const entry = item as Record<string, unknown>
    const provider = entry.provider
    if (provider !== 'groq' && provider !== 'google') return null
    if (results.some((result) => result.provider === provider)) return null
    const model = typeof entry.model === 'string' ? entry.model.replace(/\s+/g, ' ').trim() : ''
    if (!model || model.length > MAX_MODEL_LENGTH) return null
    const status = entry.status
    if (status !== 'pass' && status !== 'fail') return null
    let error: string | null = null
    if (entry.error !== null && entry.error !== undefined) {
      if (typeof entry.error !== 'string') return null
      error = entry.error.replace(/\s+/g, ' ').trim().slice(0, MAX_ERROR_LENGTH) || null
    }
    let latencyMs: number | null = null
    if (entry.latencyMs !== null && entry.latencyMs !== undefined) {
      if (typeof entry.latencyMs !== 'number' || !Number.isFinite(entry.latencyMs) || entry.latencyMs < 0) return null
      latencyMs = Math.round(entry.latencyMs)
    }
    results.push({ provider, model, status, error, latencyMs })
  }
  if (!PROVIDERS.every((provider) => results.some((result) => result.provider === provider))) return null
  return results
}

// Run a new check when either provider is missing or the newest check is at least 24 hours old.
export function healthCheckDue(rows: ModelHealthRow[], now: number): boolean {
  const latest = latestByProvider(rows)
  return PROVIDERS.some((provider) => {
    const entry = latest.get(provider)
    if (!entry) return true
    return now - entry.time >= MODEL_HEALTH_INTERVAL_MS
  })
}

export function buildModelHealthState(rows: ModelHealthRow[], now: number, checkError?: string | null): ModelHealthState {
  const latest = latestByProvider(rows)
  const providers: ModelHealthProviderState[] = []
  for (const provider of PROVIDERS) {
    const entry = latest.get(provider)
    if (!entry) continue
    const latency = entry.row.latency_ms === null || entry.row.latency_ms === undefined ? null : Number(entry.row.latency_ms)
    providers.push({
      provider,
      model: entry.row.model,
      status: entry.row.status as 'pass' | 'fail',
      error: typeof entry.row.error === 'string' && entry.row.error ? entry.row.error : null,
      latencyMs: latency !== null && Number.isFinite(latency) && latency >= 0 ? Math.round(latency) : null,
      checkedAt: new Date(entry.time).toISOString(),
    })
  }

  const newest = providers.reduce((max, provider) => Math.max(max, Date.parse(provider.checkedAt)), 0)
  const failed = providers.some((provider) => provider.status === 'fail')
  let status: ModelHealthOverall
  if (failed) status = 'failed'
  else if (providers.length < PROVIDERS.length) status = 'unknown'
  else if (newest > 0 && now - newest >= MODEL_HEALTH_INTERVAL_MS) status = 'stale'
  else status = 'ok'

  const state: ModelHealthState = {
    status,
    checkedAt: newest > 0 ? new Date(newest).toISOString() : null,
    providers,
  }
  if (checkError) state.checkError = checkError
  return state
}
