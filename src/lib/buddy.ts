import { supabase } from '@/integrations/supabase/client'

export type ClaimStatus = 'Verified' | 'Unverified'
export type Claim = { text: string; status: ClaimStatus; source: string }
export type Provider = 'groq' | 'google' | 'firecrawl'

const facts = ['CoinByte CLI', 'Byte AI', 'Identity Forge', 'AlgoByte', 'Byte Explorer', 'ClawByte', 'Ethereum', 'Polygon', 'Solana', 'Base', 'Celo', 'USDC', 'USDT', 'cUSD']
const sourceCopy = 'CoinByte ships CoinByte CLI, Byte AI, Identity Forge, AlgoByte, Byte Explorer, and ClawByte. It supports Ethereum, Polygon, Solana, Base, and Celo, with USDC, USDT, and cUSD.'

export function auditClaims(copy = sourceCopy): Claim[] {
  const sentences = copy.match(/[^.!?]+[.!?]+/g) ?? [copy]
  return sentences.map((sentence) => {
    const text = sentence.trim()
    const matched = facts.some((fact) => text.includes(fact))
    return { text, status: matched ? 'Verified' : 'Unverified', source: text }
  })
}

export function buildBrief() {
  return [
    { project: 'CoinByte', text: 'Keep public claims aligned with shipped products and supported chains.', source: 'goals.md' },
    { project: 'Mbote Foundation', text: 'Continue the rebrand from the current website and 5-person WhatsApp group.', source: 'goals.md' },
    { project: 'Portfolio', text: 'Write essays, side projects, and investment notes with concrete proof.', source: 'goals.md' },
    { project: 'Buddy', text: 'Prove grounded workflows before adding automation or write access.', source: 'goals.md' },
  ]
}

export async function askProvider(prompt: string, provider: Exclude<Provider, 'firecrawl'> = 'groq') {
  const { data, error } = await supabase.functions.invoke('buddy-chat', { body: { prompt, provider } })
  if (error) throw error
  if (data?.error) throw new Error(data.error)
  return data as { text: string; model: string }
}

export async function scrapeUrl(url: string) {
  const { data, error } = await supabase.functions.invoke('buddy-chat', { body: { provider: 'firecrawl', url } })
  if (error) throw error
  if (data?.error) throw new Error(data.error)
  return data as { text: string; model: string }
}

export async function persistChat(content: string, reply: string, route = 'frontier', detail: Record<string, unknown> = {}) {
  const { data: conversation } = await supabase.from('buddy_conversations').insert({ title: 'Buddy workspace' }).select('id').single()
  if (!conversation) return
  await supabase.from('buddy_messages').insert([
    { conversation_id: conversation.id, role: 'user', content },
    { conversation_id: conversation.id, role: 'assistant', content: reply, model_used: route },
  ])
  await supabase.from('buddy_actions').insert({ conversation_id: conversation.id, action_type: 'provider_route', detail_json: { route, ...detail, grounded: true } })
}

export async function loadActions() {
  const { data } = await supabase.from('buddy_actions').select('id, action_type, detail_json, created_at').order('created_at', { ascending: false }).limit(20)
  return data ?? []
}
