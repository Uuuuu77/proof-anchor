import { NextRequest, NextResponse } from 'next/server'
import { Pool } from 'pg'
import { requireBuddyUser } from '@/lib/server/auth'

const pool = new Pool({ connectionString: process.env.POSTGRES_PRISMA_URL ?? process.env.POSTGRES_URL })
const MAX_PROMPT_LENGTH = 12000

function titleFromPrompt(prompt: string) {
  const line = prompt.replace(/\s+/g, ' ').trim()
  return line.length > 80 ? `${line.slice(0, 77)}…` : line || 'Buddy workspace'
}

export async function POST(request: NextRequest) {
  const user = await requireBuddyUser(request)
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const body = await request.json()
  const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : ''
  if (!prompt || prompt.length > MAX_PROMPT_LENGTH) return NextResponse.json({ error: 'Prompt must be between 1 and 12,000 characters.' }, { status: 400 })
  const provider = body.provider === 'google' ? 'google' : 'groq'
  const requestedConversation = typeof body.conversationId === 'string' && body.conversationId ? body.conversationId : null

  // Validate the conversation before spending a model call.
  if (requestedConversation) {
    const owned = await pool.query('select id from buddy_conversations where id = $1 and owner_id = $2', [requestedConversation, user.id])
    if (!owned.rowCount) return NextResponse.json({ error: 'Conversation not found.' }, { status: 404 })
  }

  const response = await fetch(`${process.env.SUPABASE_URL}/functions/v1/buddy-chat`, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: process.env.SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_ANON_KEY || '', Authorization: `Bearer ${user.accessToken}` }, body: JSON.stringify({ prompt, provider }), cache: 'no-store' })
  const result = await response.json()
  if (result.paused) return NextResponse.json({ error: result.error || 'Buddy is paused.', paused: true }, { status: 503 })
  if (result.budget_exceeded) return NextResponse.json({ error: result.error || 'Daily model budget reached.', budget_exceeded: true }, { status: 429 })
  if (!response.ok || result.error) return NextResponse.json({ error: result.error || 'Buddy could not answer.' }, { status: 502 })

  const reply = typeof result.text === 'string' ? result.text : ''
  let conversationId: string | null = requestedConversation
  if (!conversationId) {
    const created = await pool.query('insert into buddy_conversations (owner_id, title) values ($1, $2) returning id', [user.id, titleFromPrompt(prompt)])
    conversationId = created.rows[0]?.id ?? null
  }
  if (conversationId) {
    await pool.query(
      'insert into buddy_messages (owner_id, conversation_id, role, content, model_used) values ($1, $2, $3, $4, null), ($1, $2, $5, $6, $7)',
      [user.id, conversationId, 'user', prompt, 'assistant', reply, typeof result.model === 'string' ? result.model : null],
    )
  }
  return NextResponse.json({ ...result, conversationId })
}
