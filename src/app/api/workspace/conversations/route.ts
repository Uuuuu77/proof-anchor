import { NextResponse } from 'next/server'
import { requireOwner } from '@/server/auth'
import { apiError, authFailureResponse } from '@/server/respond'

export async function GET() {
  const auth = await requireOwner()
  if (auth.ok === false) return authFailureResponse(auth)
  const { owner } = auth
  try {
    const { data, error } = await owner.supabase
      .from('buddy_conversations')
      .select('id,title,created_at')
      .eq('owner_id', owner.userId)
      .order('created_at', { ascending: false })
    if (error) return apiError(503, 'database_down', 'Conversations could not be loaded.', 'Try again in a moment.')
    return NextResponse.json(data ?? [])
  } catch {
    return apiError(503, 'database_down', 'Conversations could not be loaded.', 'Try again in a moment.')
  }
}
