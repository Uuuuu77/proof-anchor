import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { isSameOrigin, requireOwner } from '@/server/auth'
import { apiError, authFailureResponse, failureResponse } from '@/server/respond'
import { parseJson } from '@/server/validate'

const ProjectSchema = z.object({
  name: z.string().trim().min(1, 'Project name is required.').max(120, 'Project name is too long.'),
  description: z.string().trim().max(1000, 'Description is too long.').optional(),
})

export async function GET() {
  const auth = await requireOwner()
  if (auth.ok === false) return authFailureResponse(auth)
  const { owner } = auth
  try {
    const { data, error } = await owner.supabase
      .from('buddy_projects')
      .select('id,name,slug,description,repo,created_at')
      .eq('owner_id', owner.userId)
      .order('created_at', { ascending: true })
    if (error) return apiError(503, 'database_down', 'Projects could not be loaded.', 'Try again in a moment.')
    return NextResponse.json(data ?? [])
  } catch {
    return apiError(503, 'database_down', 'Projects could not be loaded.', 'Try again in a moment.')
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireOwner()
  if (auth.ok === false) return authFailureResponse(auth)
  const { owner } = auth

  if (!isSameOrigin(request)) {
    return apiError(403, 'bad_origin', 'This request came from another site.', 'Use the Buddy app directly.')
  }
  const parsed = await parseJson(request, ProjectSchema)
  if (parsed.ok === false) return failureResponse(parsed)
  const { name, description = '' } = parsed.data
  const slug = `${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}-${Date.now().toString(36)}`

  try {
    const { data, error } = await owner.supabase
      .from('buddy_projects')
      .insert({ owner_id: owner.userId, name, slug, description })
      .select('id,name,slug,description,repo,created_at')
      .single()
    if (error || !data) return apiError(503, 'database_down', 'Project could not be saved.', 'Try again in a moment.')
    return NextResponse.json(data, { status: 201 })
  } catch {
    return apiError(503, 'database_down', 'Project could not be saved.', 'Try again in a moment.')
  }
}
