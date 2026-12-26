import { serve } from 'https://deno.land/std@0.224.0/http/server.ts'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

const PROBE_PROMPT = 'Reply with the single word OK.'
const PROBE_TIMEOUT_MS = 8000
const MAX_ERROR_LENGTH = 300
// Must match the chat gateway models. A contract test keeps them equal.
const DEFAULT_GROQ_MODEL = 'openai/gpt-oss-120b'
const DEFAULT_GOOGLE_MODEL = 'gemini-3.8-flash'

type ProviderName = 'groq' | 'google'

type ProbeResult = {
  provider: ProviderName
  model: string
  status: 'pass' | 'fail'
  error: string | null
  latencyMs: number
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
}

function serviceKey() {
  return Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
}

function groqModel() {
  return Deno.env.get('GROQ_MODEL')?.trim() || DEFAULT_GROQ_MODEL
}

function googleModel() {
  return Deno.env.get('GOOGLE_MODEL')?.trim() || DEFAULT_GOOGLE_MODEL
}

function cleanError(value: unknown) {
  if (typeof value !== 'string') return ''
  return value
    .replace(/\s+/g, ' ')
    .replace(/\bkey=[^&\s)]+/gi, 'key=[redacted]')
    .replace(/\b(?:AIza|gsk_)[0-9A-Za-z_-]{8,}\b/g, '[redacted]')
    .trim()
    .slice(0, MAX_ERROR_LENGTH)
}

// Network errors can include the request URL and key, so keep only a fixed message.
function timeoutMessage(error: unknown) {
  const name = error && typeof error === 'object' && 'name' in error ? String((error as { name?: unknown }).name) : ''
  return name === 'TimeoutError' || name === 'AbortError' ? `No reply within ${PROBE_TIMEOUT_MS / 1000} seconds.` : ''
}

async function probeGroq(): Promise<ProbeResult> {
  const model = groqModel()
  const started = Date.now()
  try {
    const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${Deno.env.get('GROQ_API_KEY') ?? ''}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, messages: [{ role: 'user', content: PROBE_PROMPT }] }),
      signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
    })
    const latencyMs = Date.now() - started
    const data = await response.json().catch(() => null) as {
      choices?: { message?: { content?: unknown } }[]
      error?: { message?: unknown }
    } | null
    if (!response.ok) {
      return { provider: 'groq', model, status: 'fail', error: cleanError(data?.error?.message) || `Groq returned HTTP ${response.status}.`, latencyMs }
    }
    const text = data?.choices?.[0]?.message?.content
    if (typeof text !== 'string' || !text.trim()) {
      return { provider: 'groq', model, status: 'fail', error: 'Groq returned an empty reply.', latencyMs }
    }
    return { provider: 'groq', model, status: 'pass', error: null, latencyMs }
  } catch (error) {
    return { provider: 'groq', model, status: 'fail', error: timeoutMessage(error) || 'Groq request failed.', latencyMs: Date.now() - started }
  }
}

async function probeGoogle(): Promise<ProbeResult> {
  const model = googleModel()
  const started = Date.now()
  try {
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${Deno.env.get('GOOGLE_AI_API_KEY') ?? ''}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: PROBE_PROMPT }] }] }),
      signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
    })
    const latencyMs = Date.now() - started
    const data = await response.json().catch(() => null) as {
      candidates?: { content?: { parts?: { text?: unknown; thought?: unknown }[] } }[]
      error?: { message?: unknown }
    } | null
    if (!response.ok) {
      return { provider: 'google', model, status: 'fail', error: cleanError(data?.error?.message) || `Google returned HTTP ${response.status}.`, latencyMs }
    }
    const parts = data?.candidates?.[0]?.content?.parts
    const text = Array.isArray(parts)
      ? parts.filter((part) => part && part.thought !== true && typeof part.text === 'string').map((part) => String(part.text)).join('')
      : ''
    if (!text.trim()) {
      return { provider: 'google', model, status: 'fail', error: 'Google returned an empty reply.', latencyMs }
    }
    return { provider: 'google', model, status: 'pass', error: null, latencyMs }
  } catch (error) {
    return { provider: 'google', model, status: 'fail', error: timeoutMessage(error) || 'Google request failed.', latencyMs: Date.now() - started }
  }
}

serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (request.method !== 'POST') return json({ error: 'Method not allowed.' }, 405)
  try {
    const userResponse = await fetch(`${Deno.env.get('SUPABASE_URL')}/auth/v1/user`, {
      headers: { apikey: serviceKey(), Authorization: request.headers.get('Authorization') ?? '' },
    })
    const user = userResponse.ok ? await userResponse.json() : null
    const allowedEmail = Deno.env.get('BUDDY_ALLOWED_EMAIL')?.trim().toLowerCase()
    if (!user?.id || !user?.email || !allowedEmail || user.email.toLowerCase() !== allowedEmail) {
      return json({ error: 'Unauthorized' }, 401)
    }

    const providers = await Promise.all([probeGroq(), probeGoogle()])
    return json({ providers })
  } catch {
    return json({ error: 'Model health check failed.' }, 500)
  }
})
