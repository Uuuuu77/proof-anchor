import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { isSameOrigin, requireOwner } from '@/server/auth'
import { loadChatContext } from '@/server/context'
import {
  ESTIMATED_CALL_USD,
  calculateReplyCost,
  collectCompletion,
  providerFailure,
  type ModelProvider,
  type TokenUsage,
} from '@/server/models'
import { checkKillSwitch, loadChatPolicy } from '@/server/policy'
import { apiError, authFailureResponse, failureResponse } from '@/server/respond'
import { isUuid, parseJson } from '@/server/validate'

const SKILLS = {
  'daily-brief': 'Prepare a short daily brief for the active project. List what changed, what needs a decision, and what is blocked. Use only facts supplied in the context. Say when something is unknown.',
  'claims-audit': 'Audit the claims in the active project. Separate verified facts, claims that need a source, and open questions. Do not invent sources.',
  'research-brief': 'Write a short research brief for the active project. State what is known, what is uncertain, and the next source to check. Do not invent facts.',
} as const

const SkillSchema = z.object({
  skill: z.enum(['daily-brief', 'claims-audit', 'research-brief']),
  project: z.string().trim().max(120, 'Project name is too long.').optional(),
})

function asObject(value: unknown): Record<string, unknown> | null {
  if (typeof value === 'string') {
    try {
      const parsed: unknown = JSON.parse(value)
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed as Record<string, unknown> : null
    } catch {
      return null
    }
  }
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null
}

function startFailure(result: Record<string, unknown>) {
  const code = typeof result.code === 'string' ? result.code : ''
  const reason = typeof result.reason === 'string' && result.reason ? result.reason : 'Buddy could not start this skill.'
  if (code === 'budget') {
    return apiError(429, 'budget', reason, 'Try again after the daily reset.', {
      budget_exceeded: true,
      spentUsd: result.spent_usd,
      budgetUsd: result.budget_usd,
    })
  }
  if (code === 'rate_limited') return apiError(429, 'rate_limited', reason, 'Wait a minute and try again.')
  if (code === 'paused' || code === 'settings_unavailable') {
    return apiError(503, 'paused', reason, 'Turn off the kill switch in settings.', { paused: true })
  }
  if (code === 'signed_out') return apiError(401, 'signed_out', 'You are signed out.', 'Sign in with Google again.')
  return apiError(503, 'start_failed', reason, 'Try again in a moment.')
}

export async function POST(request: NextRequest) {
  const auth = await requireOwner()
  if (auth.ok === false) return authFailureResponse(auth)
  const { owner } = auth

  if (!isSameOrigin(request)) {
    return apiError(403, 'bad_origin', 'This request came from another site.', 'Use the Buddy app directly.')
  }
  const parsed = await parseJson(request, SkillSchema)
  if (parsed.ok === false) return failureResponse(parsed)
  const { skill, project = '' } = parsed.data

  const policy = await loadChatPolicy(owner.supabase, owner.userId)
  if (policy.ok === false) return failureResponse(policy)
  const kill = checkKillSwitch(policy.settings)
  if (!kill.allowed) {
    return apiError(503, 'paused', kill.message, 'Turn off the kill switch in settings.', { paused: true, reason: kill.reason })
  }
  const providers = policy.allowedProviders
  if (providers.length === 0) {
    return apiError(403, 'provider_not_allowed', 'No model provider is allowed by the Bud registry.', 'Enable a provider for the coding Bud.')
  }
  const requestedProvider: ModelProvider = providers[0]
  const prompt = `${SKILLS[skill]}\nActive project: ${project || 'Buddy'}.`

  let startedRaw: unknown
  try {
    const { data, error } = await owner.supabase.rpc('buddy_start_chat_turn', {
      p_conversation_id: null,
      p_prompt: prompt,
      p_title: `Skill: ${skill}`,
      p_estimate_usd: ESTIMATED_CALL_USD,
      p_retry_of: null,
    })
    if (error) return apiError(503, 'database_down', 'Buddy could not start this skill.', 'Try again in a moment.')
    startedRaw = data
  } catch {
    return apiError(503, 'database_down', 'Buddy could not start this skill.', 'Try again in a moment.')
  }
  const started = asObject(startedRaw)
  if (!started) return apiError(503, 'database_down', 'Buddy could not start this skill.', 'Try again in a moment.')
  if (started.allowed !== true) return startFailure(started)

  const conversationId = typeof started.conversation_id === 'string' ? started.conversation_id : ''
  const userMessageId = typeof started.user_message_id === 'string' ? started.user_message_id : ''
  const reservationId = typeof started.reservation_id === 'string' ? started.reservation_id : ''
  if (!isUuid(conversationId) || !isUuid(userMessageId) || !isUuid(reservationId)) {
    return apiError(503, 'database_down', 'Buddy could not start this skill.', 'Try again in a moment.')
  }

  const release = async () => {
    try {
      await owner.supabase.rpc('buddy_fail_chat_turn', { p_reservation_id: reservationId })
    } catch {
      // The hold expires after two minutes.
    }
  }

  const context = await loadChatContext(owner.supabase, conversationId, userMessageId)
  if (context.ok === false) {
    await release()
    return failureResponse(context)
  }

  for (let index = 0; index < providers.length; index += 1) {
    const provider = providers[index]
    const fallbackFrom = index > 0 ? requestedProvider : null
    const startedAt = Date.now()
    let completion: { text: string; model: string; usage: TokenUsage | null }
    try {
      completion = await collectCompletion(provider, context.messages)
      const cost = calculateReplyCost(provider, completion.usage)
      const { data, error } = await owner.supabase.rpc('buddy_finish_chat_turn', {
        p_reservation_id: reservationId,
        p_conversation_id: conversationId,
        p_reply: completion.text,
        p_requested_provider: requestedProvider,
        p_provider: provider,
        p_model: completion.model,
        p_input_tokens: completion.usage?.inputTokens ?? null,
        p_output_tokens: completion.usage?.outputTokens ?? null,
        p_cost_usd: cost.costUsd,
        p_cost_estimated: cost.estimated,
        p_fallback_from: fallbackFrom,
        p_duration_ms: Date.now() - startedAt,
        p_stopped: false,
      })
      const result = asObject(data)
      if (error || !result || result.ok !== true) {
        await release()
        return apiError(503, 'database_down', 'The skill answer could not be saved.', 'Try again in a moment.')
      }
      return NextResponse.json({
        skill,
        result: completion.text,
        model: completion.model,
        provider,
        conversationId,
      })
    } catch (error) {
      const failure = providerFailure(provider, error)
      try {
        await owner.supabase.from('buddy_task_events').insert({
          owner_id: owner.userId,
          event_type: 'model_error',
          payload: {
            requested_provider: requestedProvider,
            provider,
            code: failure.code,
            error: failure.error,
            skill,
            conversation_id: conversationId,
          },
          cost_usd: 0,
        })
      } catch {
        // Audit writes are best effort.
      }
    }
  }

  await release()
  return apiError(502, 'provider_down', 'The model providers failed.', 'Try again in a few minutes.')
}
