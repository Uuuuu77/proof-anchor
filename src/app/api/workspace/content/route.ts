import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { isSameOrigin, requireOwner, type Owner } from '@/server/auth'
import { apiError, authFailureResponse, failureResponse } from '@/server/respond'
import { isUuid, parseJson, uuidSchema } from '@/server/validate'

const InstructionSchema = z.object({
  projectId: uuidSchema,
  content: z.string().trim().min(1, 'Content is required.').max(12000, 'Content is too long.'),
})

const MemorySchema = z.object({
  projectId: uuidSchema,
  content: z.string().trim().min(1, 'Memory is required.').max(4000, 'Memory is too long.'),
})

async function ownsProject(owner: Owner, projectId: string): Promise<boolean | null> {
  const { data, error } = await owner.supabase
    .from('buddy_projects')
    .select('id')
    .eq('id', projectId)
    .eq('owner_id', owner.userId)
    .maybeSingle()
  if (error) return null
  return Boolean(data)
}

export async function GET(request: NextRequest) {
  const auth = await requireOwner()
  if (auth.ok === false) return authFailureResponse(auth)
  const { owner } = auth
  const projectId = new URL(request.url).searchParams.get('projectId')
  if (!isUuid(projectId)) return apiError(404, 'not_found', 'Project not found.', 'Choose a project and try again.')

  try {
    const owned = await ownsProject(owner, projectId)
    if (owned === null) return apiError(503, 'database_down', 'Project content could not be loaded.', 'Try again in a moment.')
    if (!owned) return apiError(404, 'not_found', 'Project not found.', 'Choose a project and try again.')

    const [instructions, memories] = await Promise.all([
      owner.supabase
        .from('buddy_instructions')
        .select('id,project_id,content,updated_at')
        .eq('project_id', projectId)
        .eq('owner_id', owner.userId)
        .limit(1)
        .maybeSingle(),
      owner.supabase
        .from('buddy_memories')
        .select('id,project_id,content,created_at')
        .eq('project_id', projectId)
        .eq('owner_id', owner.userId)
        .order('created_at', { ascending: false }),
    ])
    if (instructions.error || memories.error) {
      return apiError(503, 'database_down', 'Project content could not be loaded.', 'Try again in a moment.')
    }
    return NextResponse.json({ instruction: instructions.data ?? null, memories: memories.data ?? [] })
  } catch {
    return apiError(503, 'database_down', 'Project content could not be loaded.', 'Try again in a moment.')
  }
}

export async function PUT(request: NextRequest) {
  const auth = await requireOwner()
  if (auth.ok === false) return authFailureResponse(auth)
  const { owner } = auth

  if (!isSameOrigin(request)) {
    return apiError(403, 'bad_origin', 'This request came from another site.', 'Use the Buddy app directly.')
  }
  const parsed = await parseJson(request, InstructionSchema)
  if (parsed.ok === false) return failureResponse(parsed)
  const { projectId, content } = parsed.data

  try {
    const owned = await ownsProject(owner, projectId)
    if (owned === null) return apiError(503, 'database_down', 'Instruction could not be saved.', 'Try again in a moment.')
    if (!owned) return apiError(404, 'not_found', 'Project not found.', 'Choose a project and try again.')

    const { data, error } = await owner.supabase
      .from('buddy_instructions')
      .upsert(
        { owner_id: owner.userId, project_id: projectId, content, updated_at: new Date().toISOString() },
        { onConflict: 'project_id' },
      )
      .select('id,project_id,content,updated_at')
      .maybeSingle()
    if (error || !data) return apiError(503, 'database_down', 'Instruction could not be saved.', 'Try again in a moment.')
    return NextResponse.json(data)
  } catch {
    return apiError(503, 'database_down', 'Instruction could not be saved.', 'Try again in a moment.')
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireOwner()
  if (auth.ok === false) return authFailureResponse(auth)
  const { owner } = auth

  if (!isSameOrigin(request)) {
    return apiError(403, 'bad_origin', 'This request came from another site.', 'Use the Buddy app directly.')
  }
  const parsed = await parseJson(request, MemorySchema)
  if (parsed.ok === false) return failureResponse(parsed)
  const { projectId, content } = parsed.data

  try {
    const owned = await ownsProject(owner, projectId)
    if (owned === null) return apiError(503, 'database_down', 'Memory could not be saved.', 'Try again in a moment.')
    if (!owned) return apiError(404, 'not_found', 'Project not found.', 'Choose a project and try again.')

    const { data, error } = await owner.supabase
      .from('buddy_memories')
      .insert({ owner_id: owner.userId, project_id: projectId, content })
      .select('id,project_id,content,created_at')
      .single()
    if (error || !data) return apiError(503, 'database_down', 'Memory could not be saved.', 'Try again in a moment.')
    return NextResponse.json(data, { status: 201 })
  } catch {
    return apiError(503, 'database_down', 'Memory could not be saved.', 'Try again in a moment.')
  }
}

export async function DELETE(request: NextRequest) {
  const auth = await requireOwner()
  if (auth.ok === false) return authFailureResponse(auth)
  const { owner } = auth

  if (!isSameOrigin(request)) {
    return apiError(403, 'bad_origin', 'This request came from another site.', 'Use the Buddy app directly.')
  }
  const id = new URL(request.url).searchParams.get('id')
  if (!isUuid(id)) return apiError(400, 'bad_request', 'Memory id is required.', 'Choose a memory and try again.')

  try {
    const { data, error } = await owner.supabase
      .from('buddy_memories')
      .delete()
      .eq('id', id)
      .eq('owner_id', owner.userId)
      .select('id')
    if (error) return apiError(503, 'database_down', 'Memory could not be deleted.', 'Try again in a moment.')
    if (!data || data.length === 0) return apiError(404, 'not_found', 'Memory not found.', 'Reload the project content.')
    return NextResponse.json({ ok: true })
  } catch {
    return apiError(503, 'database_down', 'Memory could not be deleted.', 'Try again in a moment.')
  }
}
