import { NextRequest } from 'next/server'
import { z } from 'zod'
import { isSameOrigin, requireOwner } from '@/server/auth'
import { loadChatContext } from '@/server/context'
import {
  ESTIMATED_CALL_USD,
  MAX_PROMPT_LENGTH,
  calculateReplyCost,
  providerFailure,
  providerLabel,
  streamCompletion,
  type ModelProvider,
  type TokenUsage,
} from '@/server/models'
import { checkKillSwitch, loadChatPolicy } from '@/server/policy'
import { apiError, authFailureResponse, failureResponse } from '@/server/respond'
import { isUuid, parseJson, uuidSchema } from '@/server/validate'

const ChatBodySchema = z.object({
  prompt: z.string().trim().min(1, 'Prompt is required.').max(MAX_PROMPT_LENGTH, 'Prompt is too long.').optional(),
  conversationId: uuidSchema.optional(),
  retryOf: uuidSchema.optional(),
  provider: z.enum(['groq', 'google']).optional(),
}).superRefine((value, ctx) => {
  if (value.retryOf) {
    if (!value.conversationId) {
      ctx.addIssue({ code: 'custom', path: ['conversationId'], message: 'Conversation id is required for a retry.' })
    }
    if (value.prompt) {
      ctx.addIssue({ code: 'custom', path: ['prompt'], message: 'Do not send a prompt with a retry.' })
    }
  } else if (!value.prompt) {
    ctx.addIssue({ code: 'custom', path: ['prompt'], message: 'Prompt is required.' })
  }
})

function titleFromPrompt(prompt: string) {
  const line = prompt.replace(/\s+/g, ' ').trim()
  return line.length > 80 ? `${line.slice(0, 77)}…` : line || 'Buddy workspace'
}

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
  const code = typeof result.code === 'string' ? result.code : 'start_failed'
  const reason = typeof result.reason === 'string' && result.reason ? result.reason : 'Buddy could not start this message.'
  switch (code) {
    case 'budget':
      return apiError(429, 'budget', reason, 'Try again after the daily reset.', {
        budget_exceeded: true,
        spentUsd: result.spent_usd,
        budgetUsd: result.budget_usd,
      })
    case 'paused':
      return apiError(503, 'paused', reason, 'Turn off the kill switch in settings.', { paused: true })
    case 'rate_limited':
      return apiError(429, 'rate_limited', reason, 'Wait a minute and try again.')
    case 'not_found':
      return apiError(404, 'not_found', reason, 'Start a new conversation.')
    case 'conflict':
      return apiError(409, 'conflict', reason, 'Reload the conversation and try again.')
    case 'bad_request':
      return apiError(400, 'bad_request', reason, 'Fix the message and try again.')
    case 'settings_unavailable':
      return apiError(503, 'paused', reason, 'Try again in a moment.', { paused: true })
    case 'signed_out':
      return apiError(401, 'signed_out', 'You are signed out.', 'Sign in with Google again.')
    default:
      return apiError(503, 'start_failed', reason, 'Try again in a moment.')
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireOwner()
  if (auth.ok === false) return authFailureResponse(auth)
  const { owner } = auth

  if (!isSameOrigin(request)) {
    return apiError(403, 'bad_origin', 'This request came from another site.', 'Use the Buddy app directly.')
  }

  const parsed = await parseJson(request, ChatBodySchema)
  if (parsed.ok === false) return failureResponse(parsed)
  const body = parsed.data

  const policy = await loadChatPolicy(owner.supabase, owner.userId)
  if (policy.ok === false) return failureResponse(policy)
  const kill = checkKillSwitch(policy.settings)
  if (!kill.allowed) {
    return apiError(503, 'paused', kill.message, 'Turn off the kill switch in settings.', {
      paused: true,
      reason: kill.reason,
    })
  }

  const providers = policy.allowedProviders
  if (providers.length === 0) {
    return apiError(403, 'provider_not_allowed', 'No model provider is allowed by the Bud registry.', 'Enable a provider for the coding Bud.')
  }
  const requestedProvider: ModelProvider = body.provider ?? providers[0]
  if (!providers.includes(requestedProvider)) {
    return apiError(403, 'provider_not_allowed', 'This provider is not allowed by the Bud registry.', 'Choose an allowed provider.')
  }

  const prompt = body.prompt ?? null
  const title = prompt ? titleFromPrompt(prompt) : 'Buddy workspace'

  let startedRaw: unknown
  try {
    const { data, error } = await owner.supabase.rpc('buddy_start_chat_turn', {
      p_conversation_id: body.conversationId ?? null,
      p_prompt: prompt,
      p_title: title,
      p_estimate_usd: ESTIMATED_CALL_USD,
      p_retry_of: body.retryOf ?? null,
    })
    if (error) {
      return apiError(503, 'database_down', 'Buddy could not start this message.', 'Try again in a moment.')
    }
    startedRaw = data
  } catch {
    return apiError(503, 'database_down', 'Buddy could not start this message.', 'Try again in a moment.')
  }

  const started = asObject(startedRaw)
  if (!started) return apiError(503, 'database_down', 'Buddy could not start this message.', 'Try again in a moment.')
  if (started.allowed !== true) return startFailure(started)

  const conversationId = typeof started.conversation_id === 'string' ? started.conversation_id : ''
  const userMessageId = typeof started.user_message_id === 'string' ? started.user_message_id : ''
  const reservationId = typeof started.reservation_id === 'string' ? started.reservation_id : ''
  if (!isUuid(conversationId) || !isUuid(userMessageId) || !isUuid(reservationId)) {
    return apiError(503, 'database_down', 'Buddy could not start this message.', 'Try again in a moment.')
  }

  const release = async () => {
    try {
      await owner.supabase.rpc('buddy_fail_chat_turn', { p_reservation_id: reservationId })
    } catch {
      // The hold expires after two minutes if the release call cannot run.
    }
  }

  const context = await loadChatContext(owner.supabase, conversationId, userMessageId)
  if (context.ok === false) {
    await release()
    return failureResponse(context)
  }

  const logModelError = async (provider: ModelProvider, error: unknown) => {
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
          conversation_id: conversationId,
        },
        cost_usd: 0,
      })
    } catch {
      // Audit writes are best effort and must never block a reply.
    }
  }

  const finish = async (args: {
    reply: string
    provider: ModelProvider
    model: string
    usage: TokenUsage | null
    fallbackFrom: ModelProvider | null
    durationMs: number
    stopped: boolean
  }) => {
    const cost = calculateReplyCost(args.provider, args.usage)
    try {
      const { data, error } = await owner.supabase.rpc('buddy_finish_chat_turn', {
        p_reservation_id: reservationId,
        p_conversation_id: conversationId,
        p_reply: args.reply,
        p_requested_provider: requestedProvider,
        p_provider: args.provider,
        p_model: args.model,
        p_input_tokens: args.usage?.inputTokens ?? null,
        p_output_tokens: args.usage?.outputTokens ?? null,
        p_cost_usd: cost.costUsd,
        p_cost_estimated: cost.estimated,
        p_fallback_from: args.fallbackFrom,
        p_duration_ms: args.durationMs,
        p_stopped: args.stopped,
      })
      if (error) return { ok: false as const }
      const result = asObject(data)
      if (!result || result.ok !== true) return { ok: false as const }
      return {
        ok: true as const,
        assistantMessageId: typeof result.assistant_message_id === 'string' ? result.assistant_message_id : null,
        costUsd: cost.costUsd,
        estimated: cost.estimated,
      }
    } catch {
      return { ok: false as const }
    }
  }

  const encoder = new TextEncoder()
  const abort = new AbortController()
  if (request.signal.aborted) abort.abort()
  const onAbort = () => abort.abort()
  request.signal.addEventListener('abort', onAbort, { once: true })
  let closed = false

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: string, data: unknown) => {
        if (closed) return
        try {
          controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`))
        } catch {
          closed = true
        }
      }

      try {
        send('start', { conversationId, userMessageId, retryOf: body.retryOf ?? null })
        const chain: ModelProvider[] = [requestedProvider, ...providers.filter((provider) => provider !== requestedProvider)]
        let finalError = false

        for (let index = 0; index < chain.length; index += 1) {
          if (abort.signal.aborted) {
            await release()
            return
          }
          const provider = chain[index]
          const fallbackFrom = index > 0 ? chain[0] : null
          const providerStarted = Date.now()
          let text = ''
          let usage: TokenUsage | null = null
          let model = ''
          try {
            for await (const chunk of streamCompletion(provider, context.messages, { signal: abort.signal })) {
              if (chunk.type === 'delta') {
                text += chunk.text
                model = chunk.model
                send('delta', { text: chunk.text })
              } else {
                usage = chunk.usage
                if (chunk.model) model = chunk.model
              }
            }
            if (abort.signal.aborted) {
              if (text.trim()) {
                const saved = await finish({
                  reply: text,
                  provider,
                  model: model || provider,
                  usage,
                  fallbackFrom,
                  durationMs: Date.now() - providerStarted,
                  stopped: true,
                })
                if (saved.ok === true) {
                  send('done', {
                    conversationId,
                    userMessageId,
                    assistantMessageId: saved.assistantMessageId,
                    model,
                    provider,
                    fallbackFrom,
                    usage,
                    costUsd: saved.costUsd,
                    estimated: saved.estimated,
                    stopped: true,
                  })
                } else {
                  await release()
                }
              } else {
                await release()
              }
              return
            }

            const saved = await finish({
              reply: text,
              provider,
              model: model || provider,
              usage,
              fallbackFrom,
              durationMs: Date.now() - providerStarted,
              stopped: false,
            })
            if (saved.ok === false) {
              await release()
              send('error', {
                code: 'database_down',
                error: 'Buddy answered but could not save the reply.',
                nextStep: 'Reload the conversation and try again.',
                conversationId,
                userMessageId,
              })
              return
            }
            send('done', {
              conversationId,
              userMessageId,
              assistantMessageId: saved.assistantMessageId,
              model,
              provider,
              fallbackFrom,
              usage,
              costUsd: saved.costUsd,
              estimated: saved.estimated,
              stopped: false,
            })
            return
          } catch (error) {
            if (abort.signal.aborted) {
              if (text.trim()) {
                const saved = await finish({
                  reply: text,
                  provider,
                  model: model || provider,
                  usage,
                  fallbackFrom,
                  durationMs: Date.now() - providerStarted,
                  stopped: true,
                })
                if (saved.ok === true) {
                  send('done', {
                    conversationId,
                    userMessageId,
                    assistantMessageId: saved.assistantMessageId,
                    model,
                    provider,
                    fallbackFrom,
                    usage,
                    costUsd: saved.costUsd,
                    estimated: saved.estimated,
                    stopped: true,
                  })
                } else {
                  await release()
                }
              } else {
                await release()
              }
              return
            }

            await logModelError(provider, error)

            if (text.trim()) {
              const saved = await finish({
                reply: text,
                provider,
                model: model || provider,
                usage,
                fallbackFrom,
                durationMs: Date.now() - providerStarted,
                stopped: true,
              })
              if (saved.ok === false) await release()
              send('error', saved.ok
                ? {
                  code: 'provider_interrupted',
                  error: `${providerLabel(provider)} stopped before the reply finished.`,
                  nextStep: 'The partial reply was saved. Send a new message to continue.',
                  conversationId,
                  userMessageId,
                }
                : {
                  code: 'database_down',
                  error: 'The partial reply could not be saved.',
                  nextStep: 'Reload the conversation.',
                  conversationId,
                  userMessageId,
                })
              return
            }

            if (index === chain.length - 1) finalError = true
          }
        }

        if (finalError) {
          await release()
          send('error', {
            code: 'provider_down',
            error: chain.length > 1 ? 'Both model providers failed.' : `${providerLabel(chain[0])} failed.`,
            nextStep: 'Try again in a few minutes, or press Retry.',
            conversationId,
            userMessageId,
            retryOf: userMessageId,
          })
        }
      } catch {
        await release()
        send('error', {
          code: 'server_error',
          error: 'Buddy could not finish this reply.',
          nextStep: 'Try again in a moment.',
          conversationId,
          userMessageId,
        })
      } finally {
        request.signal.removeEventListener('abort', onAbort)
        closed = true
        try {
          controller.close()
        } catch {
          // The stream may already be closed by a client cancel.
        }
      }
    },
    cancel() {
      closed = true
      abort.abort()
    },
  })

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      'X-Accel-Buffering': 'no',
      'X-Content-Type-Options': 'nosniff',
    },
  })
}
