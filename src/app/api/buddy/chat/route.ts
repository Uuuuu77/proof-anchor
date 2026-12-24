import { NextRequest, NextResponse } from 'next/server'
import { Pool } from 'pg'
import { requireBuddyUser } from '@/lib/server/auth'

const pool = new Pool({ connectionString: process.env.POSTGRES_PRISMA_URL ?? process.env.POSTGRES_URL })
const MAX_PROMPT_LENGTH = 12000
const MAX_HISTORY_MESSAGES = 20
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

type ChatTurn = { role: 'user' | 'assistant'; content: string }

function titleFromPrompt(prompt: string) {
  const line = prompt.replace(/\s+/g, ' ').trim()
  return line.length > 80 ? `${line.slice(0, 77)}…` : line || 'Buddy workspace'
}

export async function POST(request: NextRequest) {
  const user = await requireBuddyUser(request)
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  let body: Record<string, unknown> | null = null
  try {
    const parsed: unknown = await request.json()
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) body = parsed as Record<string, unknown>
  } catch {
    return NextResponse.json({ error: 'Request body must be valid JSON.' }, { status: 400 })
  }
  if (!body) return NextResponse.json({ error: 'Request body must be a JSON object.' }, { status: 400 })

  const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : ''
  if (!prompt || prompt.length > MAX_PROMPT_LENGTH) return NextResponse.json({ error: 'Prompt must be between 1 and 12,000 characters.' }, { status: 400 })
  const provider = body.provider === 'google' ? 'google' : 'groq'
  const requestedConversation = typeof body.conversationId === 'string' && body.conversationId ? body.conversationId : null

  // Reject a malformed id before touching the database.
  if (requestedConversation && !UUID.test(requestedConversation)) {
    return NextResponse.json({ error: 'Conversation id must be a valid UUID.' }, { status: 400 })
  }

  // Validate the conversation and load its prior turns before spending a model call.
  const history: ChatTurn[] = []
  if (requestedConversation) {
    try {
      const owned = await pool.query('select id from buddy_conversations where id = $1 and owner_id = $2', [requestedConversation, user.id])
      if (!owned.rowCount) return NextResponse.json({ error: 'Conversation not found.' }, { status: 404 })
      const { rows } = await pool.query(
        'select role, content from buddy_messages where conversation_id = $1 and owner_id = $2 order by created_at desc, id desc limit $3',
        [requestedConversation, user.id, MAX_HISTORY_MESSAGES],
      )
      for (let index = rows.length - 1; index >= 0; index -= 1) {
        const row = rows[index]
        if ((row?.role === 'user' || row?.role === 'assistant') && typeof row?.content === 'string' && row.content.trim()) {
          history.push({ role: row.role, content: row.content })
        }
      }
    } catch {
      return NextResponse.json({ error: 'Conversation could not be loaded.' }, { status: 500 })
    }
  }

  let response: Response
  let result: Record<string, unknown> | null = null
  try {
    response = await fetch(`${process.env.SUPABASE_URL}/functions/v1/buddy-chat`, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: process.env.SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_ANON_KEY || '', Authorization: `Bearer ${user.accessToken}` }, body: JSON.stringify({ prompt, provider, history }), cache: 'no-store' })
    const parsed: unknown = await response.json()
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) result = parsed as Record<string, unknown>
  } catch {
    return NextResponse.json({ error: 'Buddy gateway did not return a valid response.' }, { status: 500 })
  }
  if (!result) return NextResponse.json({ error: 'Buddy gateway did not return a valid response.' }, { status: 500 })

  const serverError = typeof result.error === 'string' && result.error ? result.error : ''
  if (result.paused === true) return NextResponse.json({ error: serverError || 'Buddy is paused.', paused: true }, { status: 503 })
  if (result.budget_exceeded === true) return NextResponse.json({ error: serverError || 'Daily model budget reached.', budget_exceeded: true }, { status: 429 })
  if (!response.ok || serverError) return NextResponse.json({ error: serverError || 'Buddy could not answer.' }, { status: 502 })

  const reply = typeof result.text === 'string' ? result.text : ''
  const model = typeof result.model === 'string' ? result.model : null
  let conversationId: string | null = requestedConversation
  try {
    if (!conversationId) {
      // One statement saves the new conversation and both messages, so a failed message insert rolls back the conversation.
      const created = await pool.query(
        `with created as (
           insert into buddy_conversations (owner_id, title) values ($1, $2) returning id
         )
         insert into buddy_messages (owner_id, conversation_id, role, content, model_used)
         select $1, created.id, $3, $4, null from created
         union all
         select $1, created.id, $5, $6, $7 from created
         returning conversation_id`,
        [user.id, titleFromPrompt(prompt), 'user', prompt, 'assistant', reply, model],
      )
      conversationId = created.rows[0]?.conversation_id ?? null
      if (!conversationId) return NextResponse.json({ error: 'Conversation could not be created.' }, { status: 500 })
    } else {
      await pool.query(
        'insert into buddy_messages (owner_id, conversation_id, role, content, model_used) values ($1, $2, $3, $4, null), ($1, $2, $5, $6, $7)',
        [user.id, conversationId, 'user', prompt, 'assistant', reply, model],
      )
    }
  } catch {
    return NextResponse.json({ error: 'Conversation could not be saved.' }, { status: 500 })
  }
  return NextResponse.json({ ...result, conversationId })
}
