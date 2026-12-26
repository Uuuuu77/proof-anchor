import { serve } from 'https://deno.land/std@0.224.0/http/server.ts'
import { calculateTokenCostUsd, checkKillSwitch, enforceBudget } from './policy/index.ts'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

type Provider = 'groq' | 'google'
const PROVIDERS: Provider[] = ['groq', 'google']
const MAX_PROMPT_LENGTH = 12000
const MAX_HISTORY_MESSAGES = 20
const MAX_HISTORY_CHARS = 24000
const ESTIMATED_CALL_USD = 0.001
// Current production model IDs. Provider keys can override them without a code change.
const DEFAULT_GROQ_MODEL = 'openai/gpt-oss-120b'
const DEFAULT_GOOGLE_MODEL = 'gemini-3.8-flash'
// List prices in USD per million tokens, checked 2026-12-26. Edge secrets can override them.
const DEFAULT_PRICES: Record<Provider, { inputUsdPerMillion: number; outputUsdPerMillion: number }> = {
  groq: { inputUsdPerMillion: 0.33, outputUsdPerMillion: 0.71 },
  google: { inputUsdPerMillion: 0.75, outputUsdPerMillion: 3.75 },
}

type HistoryTurn = { role: 'user' | 'assistant'; content: string }
type TokenUsage = { inputTokens: number; outputTokens: number }
type UsageData = {
  usage?: { prompt_tokens?: unknown; completion_tokens?: unknown }
  usageMetadata?: { promptTokenCount?: unknown; candidatesTokenCount?: unknown; thoughtsTokenCount?: unknown }
}

// Keep the most recent valid turns, oldest first, within the message and size caps.
function cleanHistory(value: unknown): HistoryTurn[] {
  if (!Array.isArray(value)) return []
  const turns: HistoryTurn[] = []
  let chars = 0
  for (let index = value.length - 1; index >= 0 && turns.length < MAX_HISTORY_MESSAGES; index -= 1) {
    const item = value[index]
    if (!item || typeof item !== 'object') continue
    const role = (item as Record<string, unknown>).role
    const content = (item as Record<string, unknown>).content
    if ((role !== 'user' && role !== 'assistant') || typeof content !== 'string') continue
    const text = content.trim()
    if (!text) continue
    if (chars + text.length > MAX_HISTORY_CHARS) break
    turns.push({ role, content: text })
    chars += text.length
  }
  return turns.reverse()
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
}

function serviceKey() {
  return Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
}

function restUrl(path: string) {
  return `${Deno.env.get('SUPABASE_URL') ?? ''}/rest/v1/${path}`
}

async function restGet<T>(path: string): Promise<T | null> {
  try {
    const response = await fetch(restUrl(path), {
      headers: { apikey: serviceKey(), Authorization: `Bearer ${serviceKey()}`, Accept: 'application/json' },
      cache: 'no-store',
    })
    if (!response.ok) return null
    return await response.json() as T
  } catch {
    return null
  }
}

async function restInsert(table: string, row: Record<string, unknown>): Promise<void> {
  try {
    await fetch(restUrl(table), {
      method: 'POST',
      headers: { apikey: serviceKey(), Authorization: `Bearer ${serviceKey()}`, 'Content-Type': 'application/json', Prefer: 'return=minimal' },
      body: JSON.stringify(row),
    })
  } catch {
    // Audit writes are best effort here. They must never leak provider details or block the reply.
  }
}

type SettingsRow = { kill_switch: boolean; daily_budget_usd: number | string; timezone: string | null }
type BudRow = { slug: string; model_policy: { providers?: string[] } | null }

async function loadSettings(ownerId: string): Promise<SettingsRow | null> {
  const rows = await restGet<SettingsRow[]>(`buddy_settings?owner_id=eq.${encodeURIComponent(ownerId)}&select=kill_switch,daily_budget_usd,timezone&limit=1`)
  return rows && rows.length > 0 ? rows[0] : null
}

async function allowedProviders(ownerId: string): Promise<Provider[]> {
  const rows = await restGet<BudRow[]>(`buddy_buds?owner_id=eq.${encodeURIComponent(ownerId)}&enabled=eq.true&select=slug,model_policy`)
  if (!rows) return PROVIDERS
  const coding = rows.find((row) => row.slug === 'coding')
  const listed = coding?.model_policy?.providers
  if (!Array.isArray(listed) || listed.length === 0) return PROVIDERS
  return PROVIDERS.filter((provider) => listed.includes(provider))
}

function zonedParts(date: Date, timeZone: string): Record<string, string> {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  })
  const parts: Record<string, string> = {}
  for (const part of formatter.formatToParts(date)) parts[part.type] = part.value
  return parts
}

function startOfDayIso(timeZone: string, now = new Date()): string {
  let zone = timeZone || 'Africa/Nairobi'
  try {
    new Intl.DateTimeFormat('en-CA', { timeZone: zone }).format(now)
  } catch {
    zone = 'Africa/Nairobi'
  }
  const parts = zonedParts(now, zone)
  const base = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day))
  let guess = base
  for (let i = 0; i < 2; i += 1) {
    const local = zonedParts(new Date(guess), zone)
    const asUtc = Date.UTC(Number(local.year), Number(local.month) - 1, Number(local.day), Number(local.hour) % 24, Number(local.minute), Number(local.second))
    guess = base - (asUtc - guess)
  }
  return new Date(guess).toISOString()
}

// Spent today is task spend plus chat model calls. Chat events have no task_id,
// so each dollar is counted once. Unreadable spend returns NaN so the gate fails closed.
async function spentToday(ownerId: string, timeZone: string): Promise<number> {
  const start = startOfDayIso(timeZone)
  const owner = encodeURIComponent(ownerId)
  const since = encodeURIComponent(start)
  const [tasks, chatEvents] = await Promise.all([
    restGet<{ cost_usd: number | string }[]>(`buddy_tasks?owner_id=eq.${owner}&created_at=gte.${since}&select=cost_usd`),
    restGet<{ cost_usd: number | string }[]>(`buddy_task_events?owner_id=eq.${owner}&created_at=gte.${since}&event_type=eq.model_call&task_id=is.null&select=cost_usd`),
  ])
  if (!tasks || !chatEvents) return Number.NaN
  return [...tasks, ...chatEvents].reduce((sum, row) => sum + Number(row.cost_usd ?? 0), 0)
}

async function logEvent(ownerId: string, eventType: string, payload: Record<string, unknown>, costUsd = 0) {
  await restInsert('buddy_task_events', { owner_id: ownerId, event_type: eventType, payload, cost_usd: costUsd })
}

async function logAction(ownerId: string, actionType: string, detail: Record<string, unknown>) {
  await restInsert('buddy_actions', { owner_id: ownerId, action_type: actionType, detail_json: detail })
}

function groqModel() {
  return Deno.env.get('GROQ_MODEL')?.trim() || DEFAULT_GROQ_MODEL
}

function googleModel() {
  return Deno.env.get('GOOGLE_MODEL')?.trim() || DEFAULT_GOOGLE_MODEL
}

function priceValue(name: string, fallback: number) {
  const raw = Deno.env.get(name)?.trim()
  if (!raw) return fallback
  const value = Number(raw)
  return Number.isFinite(value) && value >= 0 ? value : fallback
}

function providerPrice(provider: Provider) {
  const defaults = DEFAULT_PRICES[provider]
  if (provider === 'groq') {
    return {
      inputUsdPerMillion: priceValue('GROQ_INPUT_USD_PER_MTOK', defaults.inputUsdPerMillion),
      outputUsdPerMillion: priceValue('GROQ_OUTPUT_USD_PER_MTOK', defaults.outputUsdPerMillion),
    }
  }
  return {
    inputUsdPerMillion: priceValue('GOOGLE_INPUT_USD_PER_MTOK', defaults.inputUsdPerMillion),
    outputUsdPerMillion: priceValue('GOOGLE_OUTPUT_USD_PER_MTOK', defaults.outputUsdPerMillion),
  }
}

function tokenCount(value: unknown) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null
}

function groqUsage(data: UsageData | null): TokenUsage | null {
  const inputTokens = tokenCount(data?.usage?.prompt_tokens)
  const outputTokens = tokenCount(data?.usage?.completion_tokens)
  return inputTokens !== null && outputTokens !== null ? { inputTokens, outputTokens } : null
}

function googleUsage(data: UsageData | null): TokenUsage | null {
  const inputTokens = tokenCount(data?.usageMetadata?.promptTokenCount)
  const candidates = tokenCount(data?.usageMetadata?.candidatesTokenCount)
  const thoughts = tokenCount(data?.usageMetadata?.thoughtsTokenCount) ?? 0
  return inputTokens !== null && candidates !== null ? { inputTokens, outputTokens: candidates + thoughts } : null
}

// Use real cost from provider usage. Missing or invalid usage falls back to the safe estimate.
function replyCostUsd(provider: Provider, usage: TokenUsage | null) {
  if (usage) {
    const costUsd = calculateTokenCostUsd({ ...usage, ...providerPrice(provider) })
    if (Number.isFinite(costUsd)) return { costUsd, estimated: false }
  }
  return { costUsd: ESTIMATED_CALL_USD, estimated: true }
}

async function callTextProvider(provider: Provider, prompt: string, history: HistoryTurn[]) {
  if (provider === 'groq') {
    const model = groqModel()
    const messages = [
      ...history.map((turn) => ({ role: turn.role, content: turn.content })),
      { role: 'user', content: prompt },
    ]
    const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${Deno.env.get('GROQ_API_KEY')}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, temperature: 0, messages }),
    })
    const data = await response.json()
    if (!response.ok) throw new Error(data?.error?.message ?? 'Groq request failed')
    return { text: data.choices?.[0]?.message?.content ?? '', model: `groq/${model}`, usage: groqUsage(data) }
  }

  const model = googleModel()
  const contents = [
    ...history.map((turn) => ({ role: turn.role === 'assistant' ? 'model' : 'user', parts: [{ text: turn.content }] })),
    { role: 'user', parts: [{ text: prompt }] },
  ]
  const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${Deno.env.get('GOOGLE_AI_API_KEY')}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    // Gemini 3.6 and later ignore temperature and will reject it in a future release.
    body: JSON.stringify({ contents }),
  })
  const data = await response.json()
  if (!response.ok) throw new Error(data?.error?.message ?? 'Google AI request failed')
  return { text: data.candidates?.[0]?.content?.parts?.[0]?.text ?? '', model: `google/${model}`, usage: googleUsage(data) }
}

serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  try {
    const userResponse = await fetch(`${Deno.env.get('SUPABASE_URL')}/auth/v1/user`, { headers: { apikey: serviceKey(), Authorization: request.headers.get('Authorization') ?? '' } })
    const user = userResponse.ok ? await userResponse.json() : null
    const allowedEmail = Deno.env.get('BUDDY_ALLOWED_EMAIL')?.trim().toLowerCase()
    if (!user?.id || !user?.email || !allowedEmail || user.email.toLowerCase() !== allowedEmail) return json({ error: 'Unauthorized' }, 401)

    // Policy gate 1: the kill switch. Missing or unreadable settings fail closed.
    const settings = await loadSettings(user.id)
    const killSwitch = checkKillSwitch(settings)
    if (!killSwitch.allowed) {
      await logEvent(user.id, 'policy_decision', { policy: 'checkKillSwitch', allowed: false, reason: killSwitch.reason })
      return json({ error: killSwitch.message, paused: true, reason: killSwitch.reason }, 503)
    }

    const { prompt, provider = 'groq', history: rawHistory } = await request.json()
    if (!prompt || typeof prompt !== 'string' || prompt.length > MAX_PROMPT_LENGTH) return json({ error: 'A prompt between 1 and 12,000 characters is required.' }, 400)
    if (provider !== 'groq' && provider !== 'google') return json({ error: 'Unknown provider.' }, 400)
    const history = cleanHistory(rawHistory)

    // Policy gate 2: the daily budget, before any model call.
    const timezone = typeof settings?.timezone === 'string' && settings.timezone ? settings.timezone : 'Africa/Nairobi'
    const spent = await spentToday(user.id, timezone)
    const budget = enforceBudget({ spentUsd: spent, budgetUsd: Number(settings?.daily_budget_usd), estimatedUsd: ESTIMATED_CALL_USD })
    if (!budget.allowed) {
      await logEvent(user.id, 'policy_decision', { policy: 'enforceBudget', allowed: false, reason: budget.reason, spent_usd: Number.isFinite(spent) ? spent : null })
      return json({ error: budget.reason ?? 'Daily model budget reached.', budget_exceeded: true }, 429)
    }

    // The Bud registry limits which providers this workspace may use.
    const allowed = await allowedProviders(user.id)
    if (!allowed.includes(provider)) {
      return json({ error: allowed.length ? 'This provider is not allowed by the Bud registry.' : 'No provider is allowed by the Bud registry.' }, 403)
    }

    const chain: Provider[] = [provider, ...allowed.filter((item) => item !== provider)]
    let lastError = 'Provider request failed.'
    for (let index = 0; index < chain.length; index += 1) {
      const current = chain[index]
      try {
        const result = await callTextProvider(current, prompt, history)
        const fallbackFrom = index > 0 ? chain[0] : null
        const cost = replyCostUsd(current, result.usage)
        await logEvent(user.id, 'model_call', {
          requested_provider: provider,
          used_provider: current,
          model: result.model,
          fallback_from: fallbackFrom,
          input_tokens: result.usage?.inputTokens ?? null,
          output_tokens: result.usage?.outputTokens ?? null,
          cost_estimated: cost.estimated,
        }, cost.costUsd)
        return json({ text: result.text, model: result.model, provider: current, fallback_from: fallbackFrom })
      } catch (error) {
        lastError = error instanceof Error ? error.message : 'Provider request failed.'
        await logAction(user.id, 'provider_failure', { provider: current, error: lastError, fallback: chain[index + 1] ?? null })
        await logEvent(user.id, 'model_error', { requested_provider: provider, provider: current, error: lastError })
      }
    }
    return json({ error: lastError }, 502)
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : 'Provider request failed.' }, 500)
  }
})
