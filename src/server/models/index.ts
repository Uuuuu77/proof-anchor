import type { ProbeProviderResult } from '../../lib/modelHealth.ts'
import { calculateTokenCostUsd } from '../policy/index.ts'
import {
  API_KEY_ENV,
  ESTIMATED_CALL_USD,
  MAX_HISTORY_CHARS,
  MAX_HISTORY_MESSAGES,
  MODEL_PROVIDERS,
  PROBE_PROMPT,
  PROBE_TIMEOUT_MS,
  STREAM_TIMEOUT_MS,
  resolveModel,
  resolvePrice,
  type ModelProvider,
} from './config.ts'

export { ESTIMATED_CALL_USD, MAX_HISTORY_CHARS, MAX_HISTORY_MESSAGES, MAX_PROMPT_LENGTH, MODEL_PROVIDERS, getRequiredEnvStatus, resolveModel, type ModelProvider } from './config.ts'

type Env = Record<string, string | undefined>
type FetchLike = typeof fetch

export type ChatMessage = { role: 'user' | 'assistant'; content: string }
export type TokenUsage = { inputTokens: number; outputTokens: number }

export type ModelStreamChunk =
  | { type: 'delta'; text: string; model: string }
  | { type: 'usage'; usage: TokenUsage; model: string }

export type ProviderErrorCode = 'config' | 'http' | 'network' | 'timeout' | 'aborted' | 'empty'

export class ProviderError extends Error {
  provider: ModelProvider
  code: ProviderErrorCode

  constructor(provider: ModelProvider, code: ProviderErrorCode, message: string) {
    super(message)
    this.name = 'ProviderError'
    this.provider = provider
    this.code = code
  }
}

export type StreamOptions = {
  signal?: AbortSignal
  timeoutMs?: number
  env?: Env
  fetchImpl?: FetchLike
}

const MAX_ERROR_LENGTH = 300

export function providerLabel(provider: ModelProvider): string {
  return provider === 'groq' ? 'Groq' : 'Google'
}

// Error text can contain request details. Never keep a URL, query string or
// key-like value in a message that is stored or shown to the user.
export function cleanProviderError(value: unknown, maxLength = MAX_ERROR_LENGTH): string {
  if (typeof value !== 'string') return ''
  return value
    .replace(/\s+/g, ' ')
    .replace(/\bkey=[^&\s)]+/gi, 'key=[redacted]')
    .replace(/\bBearer\s+[0-9A-Za-z._-]{8,}/gi, 'Bearer [redacted]')
    .replace(/\b(?:AIza|gsk_)[0-9A-Za-z_-]{8,}\b/g, '[redacted]')
    .replace(/\bsk-[0-9A-Za-z_-]{8,}\b/g, '[redacted]')
    .trim()
    .slice(0, maxLength)
}

function tokenCount(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null
}

function timeoutError(provider: ModelProvider, timeoutMs: number) {
  return new ProviderError(provider, 'timeout', `No reply within ${Math.round(timeoutMs / 1000)} seconds.`)
}

function fetchFailure(
  provider: ModelProvider,
  error: unknown,
  callerSignal: AbortSignal | undefined,
  timeoutSignal: AbortSignal,
  timeoutMs: number,
): ProviderError {
  if (callerSignal?.aborted) return new ProviderError(provider, 'aborted', 'Request was stopped.')
  if (timeoutSignal.aborted) return timeoutError(provider, timeoutMs)
  const name = error && typeof error === 'object' && 'name' in error ? String((error as { name?: unknown }).name) : ''
  if (name === 'AbortError' || name === 'TimeoutError') return timeoutError(provider, timeoutMs)
  return new ProviderError(provider, 'network', `${providerLabel(provider)} request failed.`)
}

// Reads Server-Sent Events `data:` payloads from a streaming response. Works
// across arbitrary chunk boundaries and CRLF/LF/CR line endings.
export async function* readSseData(body: ReadableStream<Uint8Array> | null): AsyncGenerator<string> {
  if (!body) return
  const reader = body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  let dataLines: string[] = []
  const newline = /\r\n|\n|\r/
  try {
    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      let match: RegExpExecArray | null
      while ((match = newline.exec(buffer)) !== null) {
        const line = buffer.slice(0, match.index)
        buffer = buffer.slice(match.index + match[0].length)
        if (line === '') {
          if (dataLines.length) {
            yield dataLines.join('\n')
            dataLines = []
          }
          continue
        }
        if (line.startsWith(':')) continue
        if (line.startsWith('data:')) dataLines.push(line.slice(5).replace(/^ /, ''))
      }
    }
    buffer += decoder.decode()
    if (buffer.startsWith('data:')) dataLines.push(buffer.slice(5).replace(/^ /, ''))
    if (dataLines.length) yield dataLines.join('\n')
  } finally {
    reader.releaseLock()
  }
}

export type ParsedChunk = { text: string; usage: TokenUsage | null }

export function parseGroqData(data: string): ParsedChunk {
  if (data.trim() === '[DONE]') return { text: '', usage: null }
  let parsed: unknown
  try {
    parsed = JSON.parse(data)
  } catch {
    return { text: '', usage: null }
  }
  if (!parsed || typeof parsed !== 'object') return { text: '', usage: null }
  const object = parsed as {
    choices?: { delta?: { content?: unknown }; message?: { content?: unknown } }[]
    usage?: { prompt_tokens?: unknown; completion_tokens?: unknown }
  }
  const content = object.choices?.[0]?.delta?.content ?? object.choices?.[0]?.message?.content
  const text = typeof content === 'string' ? content : ''
  const input = tokenCount(object.usage?.prompt_tokens)
  const output = tokenCount(object.usage?.completion_tokens)
  return {
    text,
    usage: input !== null && output !== null ? { inputTokens: input, outputTokens: output } : null,
  }
}

export function parseGoogleData(data: string): ParsedChunk {
  if (data.trim() === '[DONE]') return { text: '', usage: null }
  let parsed: unknown
  try {
    parsed = JSON.parse(data)
  } catch {
    return { text: '', usage: null }
  }
  if (!parsed || typeof parsed !== 'object') return { text: '', usage: null }
  const object = parsed as {
    candidates?: { content?: { parts?: { text?: unknown; thought?: unknown }[] } }[]
    usageMetadata?: { promptTokenCount?: unknown; candidatesTokenCount?: unknown; thoughtsTokenCount?: unknown }
  }
  const parts = object.candidates?.[0]?.content?.parts
  const text = Array.isArray(parts)
    ? parts
      .filter((part) => part && part.thought !== true && typeof part.text === 'string')
      .map((part) => String(part.text))
      .join('')
    : ''
  const input = tokenCount(object.usageMetadata?.promptTokenCount)
  const candidates = tokenCount(object.usageMetadata?.candidatesTokenCount)
  const thoughts = tokenCount(object.usageMetadata?.thoughtsTokenCount) ?? 0
  return {
    text,
    usage: input !== null && candidates !== null ? { inputTokens: input, outputTokens: candidates + thoughts } : null,
  }
}

function combineSignals(caller: AbortSignal | undefined, timeoutMs: number) {
  const timeout = AbortSignal.timeout(timeoutMs)
  if (!caller) return { timeout, signal: timeout }
  return { timeout, signal: AbortSignal.any([caller, timeout]) }
}

async function responseError(provider: ModelProvider, response: Response): Promise<ProviderError> {
  let detail = ''
  try {
    const data = await response.json() as { error?: { message?: unknown } }
    detail = cleanProviderError(data?.error?.message)
  } catch {
    detail = ''
  }
  return new ProviderError(
    provider,
    'http',
    detail || `${providerLabel(provider)} returned HTTP ${response.status}.`,
  )
}

export async function* streamCompletion(
  provider: ModelProvider,
  messages: ChatMessage[],
  options: StreamOptions = {},
): AsyncGenerator<ModelStreamChunk> {
  const env = options.env ?? process.env
  const fetchImpl = options.fetchImpl ?? fetch
  const label = providerLabel(provider)
  const model = resolveModel(provider, env)
  const displayModel = `${provider}/${model}`
  const apiKey = env[API_KEY_ENV[provider]]?.trim()
  if (!apiKey) throw new ProviderError(provider, 'config', `${label} API key is not configured.`)

  const timeoutMs = options.timeoutMs ?? STREAM_TIMEOUT_MS
  const { timeout, signal } = combineSignals(options.signal, timeoutMs)

  let response: Response
  try {
    if (provider === 'groq') {
      response = await fetchImpl('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model,
          stream: true,
          stream_options: { include_usage: true },
          messages: messages.map((turn) => ({ role: turn.role, content: turn.content })),
        }),
        signal,
      })
    } else {
      response = await fetchImpl(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
          body: JSON.stringify({
            contents: messages.map((turn) => ({
              role: turn.role === 'assistant' ? 'model' : 'user',
              parts: [{ text: turn.content }],
            })),
          }),
          signal,
        },
      )
    }
  } catch (error) {
    throw fetchFailure(provider, error, options.signal, timeout, timeoutMs)
  }

  if (!response.ok) throw await responseError(provider, response)

  let text = ''
  let usage: TokenUsage | null = null
  try {
    for await (const data of readSseData(response.body)) {
      if (data.trim() === '[DONE]') break
      const chunk = provider === 'groq' ? parseGroqData(data) : parseGoogleData(data)
      if (chunk.text) {
        text += chunk.text
        yield { type: 'delta', text: chunk.text, model: displayModel }
      }
      if (chunk.usage) usage = chunk.usage
    }
  } catch (error) {
    throw fetchFailure(provider, error, options.signal, timeout, timeoutMs)
  }

  if (!text.trim()) throw new ProviderError(provider, 'empty', `${label} returned an empty reply.`)
  if (usage) yield { type: 'usage', usage, model: displayModel }
}

export type CompletionResult = {
  text: string
  model: string
  provider: ModelProvider
  usage: TokenUsage | null
}

export async function collectCompletion(
  provider: ModelProvider,
  messages: ChatMessage[],
  options: StreamOptions = {},
): Promise<CompletionResult> {
  let text = ''
  let usage: TokenUsage | null = null
  for await (const chunk of streamCompletion(provider, messages, options)) {
    if (chunk.type === 'delta') text += chunk.text
    else usage = chunk.usage
  }
  return {
    text,
    model: `${provider}/${resolveModel(provider, options.env ?? process.env)}`,
    provider,
    usage,
  }
}

export function calculateReplyCost(
  provider: ModelProvider,
  usage: TokenUsage | null,
  env: Env = process.env,
): { costUsd: number; estimated: boolean } {
  if (usage) {
    const costUsd = calculateTokenCostUsd({ ...usage, ...resolvePrice(provider, env) })
    if (Number.isFinite(costUsd)) return { costUsd, estimated: false }
  }
  return { costUsd: ESTIMATED_CALL_USD, estimated: true }
}

export function providerFailure(provider: ModelProvider, error: unknown): { code: ProviderErrorCode; error: string } {
  if (error instanceof ProviderError) return { code: error.code, error: cleanProviderError(error.message) || `${providerLabel(provider)} request failed.` }
  return { code: 'network', error: `${providerLabel(provider)} request failed.` }
}

export type ProbeOptions = {
  env?: Env
  fetchImpl?: FetchLike
  timeoutMs?: number
}

// Verifies one provider: the model ID must be in the live model list, and a
// tiny generation must return non-empty text. Errors are fixed or redacted.
export async function probeProvider(provider: ModelProvider, options: ProbeOptions = {}): Promise<ProbeProviderResult> {
  const env = options.env ?? process.env
  const fetchImpl = options.fetchImpl ?? fetch
  const label = providerLabel(provider)
  const model = resolveModel(provider, env)
  const started = Date.now()
  const timeoutMs = options.timeoutMs ?? PROBE_TIMEOUT_MS
  const timeoutSignal = AbortSignal.timeout(timeoutMs)
  const failed = (error: string): ProbeProviderResult => ({
    provider,
    model,
    status: 'fail',
    error: cleanProviderError(error) || `${label} request failed.`,
    latencyMs: Math.max(0, Date.now() - started),
  })
  const passed = (): ProbeProviderResult => ({
    provider,
    model,
    status: 'pass',
    error: null,
    latencyMs: Math.max(0, Date.now() - started),
  })

  const key = env[API_KEY_ENV[provider]]?.trim()
  if (!key) return failed(`${label} API key is not configured.`)

  try {
    if (provider === 'groq') {
      const listResponse = await fetchImpl('https://api.groq.com/openai/v1/models', {
        headers: { Authorization: `Bearer ${key}` },
        signal: timeoutSignal,
      })
      const list = await listResponse.json().catch(() => null) as {
        data?: { id?: unknown }[]
        error?: { message?: unknown }
      } | null
      if (!listResponse.ok) {
        return failed(cleanProviderError(list?.error?.message) || `Groq returned HTTP ${listResponse.status}.`)
      }
      const ids = Array.isArray(list?.data)
        ? list.data.map((item) => item?.id).filter((id): id is string => typeof id === 'string')
        : []
      if (!ids.includes(model)) return failed(`The model \`${model}\` is not in the Groq model list.`)

      const response = await fetchImpl('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ model, messages: [{ role: 'user', content: PROBE_PROMPT }] }),
        signal: timeoutSignal,
      })
      const data = await response.json().catch(() => null) as {
        choices?: { message?: { content?: unknown } }[]
        error?: { message?: unknown }
      } | null
      if (!response.ok) {
        return failed(cleanProviderError(data?.error?.message) || `Groq returned HTTP ${response.status}.`)
      }
      const text = data?.choices?.[0]?.message?.content
      if (typeof text !== 'string' || !text.trim()) return failed('Groq returned an empty reply.')
      return passed()
    }

    const listResponse = await fetchImpl('https://generativelanguage.googleapis.com/v1beta/models', {
      headers: { 'x-goog-api-key': key },
      signal: timeoutSignal,
    })
    const list = await listResponse.json().catch(() => null) as {
      models?: { name?: unknown }[]
      error?: { message?: unknown }
    } | null
    if (!listResponse.ok) {
      return failed(cleanProviderError(list?.error?.message) || `Google returned HTTP ${listResponse.status}.`)
    }
    const names = Array.isArray(list?.models)
      ? list.models.map((item) => item?.name).filter((name): name is string => typeof name === 'string')
      : []
    if (!names.includes(model) && !names.includes(`models/${model}`)) {
      return failed(`The model \`${model}\` is not in the Google model list.`)
    }

    const response = await fetchImpl(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: PROBE_PROMPT }] }] }),
        signal: timeoutSignal,
      },
    )
    const data = await response.json().catch(() => null) as {
      candidates?: { content?: { parts?: { text?: unknown; thought?: unknown }[] } }[]
      error?: { message?: unknown }
    } | null
    if (!response.ok) {
      return failed(cleanProviderError(data?.error?.message) || `Google returned HTTP ${response.status}.`)
    }
    const parts = data?.candidates?.[0]?.content?.parts
    const text = Array.isArray(parts)
      ? parts
        .filter((part) => part && part.thought !== true && typeof part.text === 'string')
        .map((part) => String(part.text))
        .join('')
      : ''
    if (!text.trim()) return failed('Google returned an empty reply.')
    return passed()
  } catch (error) {
    const name = error && typeof error === 'object' && 'name' in error ? String((error as { name?: unknown }).name) : ''
    if (timeoutSignal.aborted || name === 'TimeoutError' || name === 'AbortError') {
      return failed(`No reply within ${Math.round(timeoutMs / 1000)} seconds.`)
    }
    return failed(`${label} request failed.`)
  }
}

export async function probeProviders(options: ProbeOptions = {}): Promise<ProbeProviderResult[]> {
  return Promise.all(MODEL_PROVIDERS.map((provider) => probeProvider(provider, options)))
}
