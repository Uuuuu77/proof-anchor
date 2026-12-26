export type ModelProvider = 'groq' | 'google'

export const MODEL_PROVIDERS: ModelProvider[] = ['groq', 'google']

// Model IDs live in this one file. Optional deployment env values override
// them. /api/health and the daily model check verify each ID against the
// provider's live model list before a chat can use it.
export const DEFAULT_MODELS: Record<ModelProvider, string> = {
  groq: 'openai/gpt-oss-120b',
  google: 'gemini-3.8-flash',
}

export const MODEL_OVERRIDE_ENV: Record<ModelProvider, string> = {
  groq: 'GROQ_MODEL',
  google: 'GOOGLE_MODEL',
}

export const API_KEY_ENV: Record<ModelProvider, string> = {
  groq: 'GROQ_API_KEY',
  google: 'GOOGLE_AI_API_KEY',
}

// List prices in USD per million tokens, checked 2026-12-26. Deployment env
// values can override them.
export const DEFAULT_PRICES: Record<ModelProvider, { inputUsdPerMillion: number; outputUsdPerMillion: number }> = {
  groq: { inputUsdPerMillion: 0.33, outputUsdPerMillion: 0.71 },
  google: { inputUsdPerMillion: 0.75, outputUsdPerMillion: 3.75 },
}

export const PRICE_ENV: Record<ModelProvider, { input: string; output: string }> = {
  groq: { input: 'GROQ_INPUT_USD_PER_MTOK', output: 'GROQ_OUTPUT_USD_PER_MTOK' },
  google: { input: 'GOOGLE_INPUT_USD_PER_MTOK', output: 'GOOGLE_OUTPUT_USD_PER_MTOK' },
}

export const ESTIMATED_CALL_USD = 0.001
export const STREAM_TIMEOUT_MS = 60_000
export const PROBE_TIMEOUT_MS = 8000
export const PROBE_PROMPT = 'Reply with the single word OK.'
export const MAX_PROMPT_LENGTH = 12_000
export const MAX_HISTORY_MESSAGES = 20
export const MAX_HISTORY_CHARS = 24_000

// `/api/health` reports only whether each name is present, never its value.
export const REQUIRED_ENV_VARS = [
  'NEXT_PUBLIC_SUPABASE_URL',
  'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY',
  'GROQ_API_KEY',
  'GOOGLE_AI_API_KEY',
] as const

type Env = Record<string, string | undefined>

export function resolveModel(provider: ModelProvider, env: Env = process.env): string {
  const override = env[MODEL_OVERRIDE_ENV[provider]]?.trim()
  return override || DEFAULT_MODELS[provider]
}

function priceValue(name: string, fallback: number, env: Env): number {
  const raw = env[name]?.trim()
  if (!raw) return fallback
  const value = Number(raw)
  return Number.isFinite(value) && value >= 0 ? value : fallback
}

export function resolvePrice(provider: ModelProvider, env: Env = process.env) {
  const defaults = DEFAULT_PRICES[provider]
  const names = PRICE_ENV[provider]
  return {
    inputUsdPerMillion: priceValue(names.input, defaults.inputUsdPerMillion, env),
    outputUsdPerMillion: priceValue(names.output, defaults.outputUsdPerMillion, env),
  }
}

export function getRequiredEnvStatus(env: Env = process.env): Record<string, boolean> {
  const status: Record<string, boolean> = {}
  for (const name of REQUIRED_ENV_VARS) status[name] = Boolean(env[name]?.trim())
  return status
}
