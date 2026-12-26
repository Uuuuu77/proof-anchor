import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { isSameOrigin, requireOwner } from '@/server/auth'
import { runNodesGet, runNodesPost } from '@/lib/buddyNode'
import { apiError, authFailureResponse, failureResponse } from '@/server/respond'
import { parseJson } from '@/server/validate'

const NodeBodySchema = z.union([
  z.object({
    name: z.string().max(200).optional(),
    allowlist: z.array(z.string().max(200)).max(100).optional(),
  }),
  z.null(),
])

export async function GET() {
  const auth = await requireOwner()
  if (auth.ok === false) return authFailureResponse(auth)
  const { owner } = auth

  const result = await runNodesGet({
    now: Date.now(),
    load: async () => {
      const { data, error } = await owner.supabase
        .from('buddy_nodes')
        .select('id,name,allowlist,last_seen_at')
        .eq('owner_id', owner.userId)
        .order('name')
      if (error) throw new Error(error.message)
      return data ?? []
    },
  })
  return NextResponse.json(result.body, { status: result.status })
}

export async function POST(request: NextRequest) {
  const auth = await requireOwner()
  if (auth.ok === false) return authFailureResponse(auth)
  const { owner } = auth

  if (!isSameOrigin(request)) {
    return apiError(403, 'bad_origin', 'This request came from another site.', 'Use the Buddy app directly.')
  }
  const parsed = await parseJson(request, NodeBodySchema)
  if (parsed.ok === false) return failureResponse(parsed)

  const result = await runNodesPost({
    body: parsed.data,
    now: Date.now(),
    persist: async ({ name, allowlist }) => {
      const { data, error } = await owner.supabase
        .from('buddy_nodes')
        .upsert(
          {
            owner_id: owner.userId,
            name,
            allowlist,
            last_seen_at: new Date().toISOString(),
          },
          { onConflict: 'owner_id,name' },
        )
        .select('id,name,allowlist,last_seen_at')
        .single()
      if (error) throw new Error(error.message)
      return data ?? null
    },
  })
  return NextResponse.json(result.body, { status: result.status })
}
