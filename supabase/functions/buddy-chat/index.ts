import { serve } from 'https://deno.land/std@0.224.0/http/server.ts'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

type Provider = 'groq' | 'google' | 'firecrawl'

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

async function crawl(url: string) {
  const response = await fetch('https://api.firecrawl.dev/v1/scrape', {
    method: 'POST',
    headers: { Authorization: `Bearer ${Deno.env.get('FIRECRAWL_API_KEY')}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ url, formats: ['markdown'], onlyMainContent: true }),
  })
  const data = await response.json()
  if (!response.ok) throw new Error(data?.error ?? 'Firecrawl request failed')
  return { text: data.data?.markdown ?? '', model: 'firecrawl/scrape' }
}

serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  try {
    const { prompt, provider = 'groq', url } = await request.json()
    if (provider === 'firecrawl') {
      if (!url) return json({ error: 'A URL is required for Firecrawl.' }, 400)
      return json(await crawl(url))
    }
    if (!prompt || typeof prompt !== 'string') return json({ error: 'A prompt is required.' }, 400)
    return json(await callTextProvider(provider, prompt))
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : 'Provider request failed.' }, 500)
  }
})
