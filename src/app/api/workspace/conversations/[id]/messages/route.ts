import { NextRequest, NextResponse } from 'next/server'
import { requireOwner } from '@/server/auth'
import { apiError, authFailureResponse } from '@/server/respond'
import { isUuid } from '@/server/validate'

export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireOwner()
  if (auth.ok === false) return authFailureResponse(auth)
  const { owner } = auth

  let id: string
  try {
    id = (await params).id
  } catch {
    return apiError(404, 'not_found', 'Conversation not found.', 'Start a new conversation.')
  }
  if (!isUuid(id)) return apiError(404, 'not_found', 'Conversation not found.', 'Start a new conversation.')

  try {
    const owned = await owner.supabase
      .from('buddy_conversations')
      .select('id')
      .eq('id', id)
      .eq('owner_id', owner.userId)
      .maybeSingle()
    if (owned.error) return apiError(503, 'database_down', 'Messages could not be loaded.', 'Try again in a moment.')
    if (!owned.data) return apiError(404, 'not_found', 'Conversation not found.', 'Start a new conversation.')

    const { data, error } = await owner.supabase
      .from('buddy_messages')
      .select('id,role,content,model_used,created_at')
      .eq('conversation_id', id)
      .eq('owner_id', owner.userId)
      .order('created_at', { ascending: true })
      .order('id', { ascending: true })
    if (error) return apiError(503, 'database_down', 'Messages could not be loaded.', 'Try again in a moment.')
    return NextResponse.json(data ?? [])
  } catch {
    return apiError(503, 'database_down', 'Messages could not be loaded.', 'Try again in a moment.')
  }
}
