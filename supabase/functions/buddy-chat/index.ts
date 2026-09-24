import { serve } from 'https://deno.land/std@0.224.0/http/server.ts'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

type Provider = 'groq' | 'google'

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
}

async function callTextProvider(provider: Exclude<Provider, 'firecrawl'>, prompt: string) {
  if (provider === 'groq') {
    const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${Deno.env.get('GROQ_API_KEY')}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: 'llama-3.3-70b-versatile', temperature: 0, messages: [{ role: 'user', content: prompt }] }),
    })
    const data = await response.json()
    if (!response.ok) throw new Error(data?.error?.message ?? 'Groq request failed')
    return { text: data.choices?.[0]?.message?.content ?? '', model: 'groq/llama-3.3-70b-versatile' }
  }

  const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${Deno.env.get('GOOGLE_AI_API_KEY')}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { temperature: 0 } }),
  })
  const data = await response.json()
  if (!response.ok) throw new Error(data?.error?.message ?? 'Google AI request failed')
  return { text: data.candidates?.[0]?.content?.parts?.[0]?.text ?? '', model: 'google/gemini-2.0-flash' }
}

serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  try {
    const userResponse = await fetch(`${Deno.env.get('SUPABASE_URL')}/auth/v1/user`, { headers: { apikey: Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', Authorization: request.headers.get('Authorization') ?? '' } })
    const user = userResponse.ok ? await userResponse.json() : null
    const allowedEmail = Deno.env.get('BUDDY_ALLOWED_EMAIL')?.trim().toLowerCase()
    if (!user?.email || !allowedEmail || user.email.toLowerCase() !== allowedEmail) return json({ error: 'Unauthorized' }, 401)
    const { prompt, provider = 'groq' } = await request.json()
    if (!prompt || typeof prompt !== 'string' || prompt.length > 12000) return json({ error: 'A prompt between 1 and 12,000 characters is required.' }, 400)
    if (provider !== 'groq' && provider !== 'google') return json({ error: 'Unknown provider.' }, 400)
    return json(await callTextProvider(provider, prompt))
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : 'Provider request failed.' }, 500)
  }
})
