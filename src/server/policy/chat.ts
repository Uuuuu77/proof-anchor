import type { DbClient } from '../db/index.ts'

export type ModelProvider = 'groq' | 'google'

export type ChatSettings = {
  kill_switch?: boolean | null
  daily_budget_usd?: number | string | null
  timezone?: string | null
}

export type ChatPolicy =
  | { ok: true; settings: ChatSettings | null; allowedProviders: ModelProvider[] }
  | { ok: false; status: number; code: string; error: string; nextStep: string }

const ALL_PROVIDERS: ModelProvider[] = ['groq', 'google']

type BudRow = {
  slug?: unknown
  model_policy?: { providers?: unknown } | null
}

// The Bud registry limits which providers this workspace may use. A missing
// coding Bud or an empty provider list keeps both providers, matching the
// previous gateway. Unknown provider names are dropped.
export function resolveAllowedProviders(rows: unknown): ModelProvider[] {
  if (!Array.isArray(rows)) return [...ALL_PROVIDERS]
  const coding = (rows as BudRow[]).find((row) => row && row.slug === 'coding')
  const listed = coding?.model_policy?.providers
  if (!Array.isArray(listed) || listed.length === 0) return [...ALL_PROVIDERS]
  return ALL_PROVIDERS.filter((provider) => listed.includes(provider))
}

export async function loadChatPolicy(supabase: DbClient, userId: string): Promise<ChatPolicy> {
  const settingsResult = await supabase
    .from('buddy_settings')
    .select('kill_switch,daily_budget_usd,timezone')
    .eq('owner_id', userId)
    .maybeSingle()
  if (settingsResult.error) {
    return {
      ok: false,
      status: 503,
      code: 'database_down',
      error: 'Buddy settings could not be loaded.',
      nextStep: 'Try again in a moment.',
    }
  }

  const budsResult = await supabase
    .from('buddy_buds')
    .select('slug,model_policy')
    .eq('owner_id', userId)
    .eq('enabled', true)
  if (budsResult.error) {
    return {
      ok: false,
      status: 503,
      code: 'database_down',
      error: 'The Bud registry could not be loaded.',
      nextStep: 'Try again in a moment.',
    }
  }

  return {
    ok: true,
    settings: (settingsResult.data ?? null) as ChatSettings | null,
    allowedProviders: resolveAllowedProviders(budsResult.data),
  }
}
