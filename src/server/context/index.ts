import type { DbClient } from '../db/index.ts'
import type { ChatMessage } from '../models/index.ts'

export const MAX_CONTEXT_MESSAGES = 20
export const MAX_CONTEXT_CHARS = 24_000

export type StoredMessage = {
  id: string
  role: string
  content: string
}

export type ChatContextResult =
  | { ok: true; messages: ChatMessage[] }
  | { ok: false; status: number; code: string; error: string; nextStep: string }

// Builds the model input from saved turns. The target user message must be the
// newest saved message. Older turns are trimmed from the oldest end to fit the
// message and character caps. P1 extends this with soul, goals, instructions
// and memories.
export function buildContextMessages(rows: unknown, userMessageId: string): ChatContextResult {
  if (!Array.isArray(rows) || rows.length === 0) {
    return {
      ok: false,
      status: 404,
      code: 'not_found',
      error: 'Conversation not found.',
      nextStep: 'Start a new conversation.',
    }
  }
  const list = rows as StoredMessage[]
  const newest = list[list.length - 1]
  if (!newest || newest.id !== userMessageId || newest.role !== 'user') {
    return {
      ok: false,
      status: 409,
      code: 'conflict',
      error: 'Only the newest message can be answered.',
      nextStep: 'Reload the conversation.',
    }
  }

  const turns: ChatMessage[] = []
  let chars = 0
  for (let index = list.length - 1; index >= 0 && turns.length < MAX_CONTEXT_MESSAGES; index -= 1) {
    const row = list[index]
    if (!row || (row.role !== 'user' && row.role !== 'assistant') || typeof row.content !== 'string') continue
    const content = row.content.trim()
    if (!content) continue
    if (chars + content.length > MAX_CONTEXT_CHARS) {
      // Never drop the newest user message, which is the prompt being answered.
      if (turns.length === 0) {
        turns.push({ role: row.role, content })
      }
      break
    }
    turns.push({ role: row.role, content })
    chars += content.length
  }
  turns.reverse()

  if (turns.length === 0 || turns[turns.length - 1].role !== 'user') {
    return {
      ok: false,
      status: 409,
      code: 'conflict',
      error: 'Only the newest message can be answered.',
      nextStep: 'Reload the conversation.',
    }
  }
  return { ok: true, messages: turns }
}

export async function loadChatContext(
  supabase: DbClient,
  conversationId: string,
  userMessageId: string,
): Promise<ChatContextResult> {
  const { data, error } = await supabase
    .from('buddy_messages')
    .select('id,role,content')
    .eq('conversation_id', conversationId)
    .order('created_at', { ascending: true })
    .order('id', { ascending: true })
  if (error) {
    return {
      ok: false,
      status: 503,
      code: 'database_down',
      error: 'Conversation history could not be loaded.',
      nextStep: 'Try again in a moment.',
    }
  }
  return buildContextMessages(data, userMessageId)
}
