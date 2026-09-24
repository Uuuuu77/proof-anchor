import { NextRequest, NextResponse } from 'next/server'
import { Pool } from 'pg'
import { requireBuddyUser } from '@/lib/server/auth'

const pool = new Pool({ connectionString: process.env.POSTGRES_PRISMA_URL ?? process.env.POSTGRES_URL })

async function ownsProject(projectId: string | null, ownerId: string) {
  if (!projectId) return false
  const { rowCount } = await pool.query('select 1 from buddy_projects where id = $1 and owner_id = $2', [projectId, ownerId])
  return Boolean(rowCount)
}

export async function GET(request: NextRequest) {
  const user = await requireBuddyUser(request)
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const projectId = new URL(request.url).searchParams.get('projectId')
  if (!(await ownsProject(projectId, user.id))) return NextResponse.json({ error: 'Project not found.' }, { status: 404 })
  const [instructions, memories] = await Promise.all([
    pool.query('select id, project_id, content, updated_at from buddy_instructions where project_id = $1 and owner_id = $2 limit 1', [projectId, user.id]),
    pool.query('select id, project_id, content, created_at from buddy_memories where project_id = $1 and owner_id = $2 order by created_at desc', [projectId, user.id]),
  ])
  return NextResponse.json({ instruction: instructions.rows[0] ?? null, memories: memories.rows })
}

export async function PUT(request: NextRequest) {
  const user = await requireBuddyUser(request)
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const body = await request.json(); const projectId = typeof body.projectId === 'string' ? body.projectId : null
  const content = typeof body.content === 'string' ? body.content.trim().slice(0, 12000) : ''
  if (!content) return NextResponse.json({ error: 'Content is required.' }, { status: 400 })
  if (!(await ownsProject(projectId, user.id))) return NextResponse.json({ error: 'Project not found.' }, { status: 404 })
  const { rows } = await pool.query('insert into buddy_instructions (owner_id, project_id, content) values ($1, $2, $3) on conflict (project_id) do update set content = excluded.content, updated_at = now() where buddy_instructions.owner_id = $1 returning id, project_id, content, updated_at', [user.id, projectId, content])
  return rows[0] ? NextResponse.json(rows[0]) : NextResponse.json({ error: 'Instruction could not be saved.' }, { status: 403 })
}

export async function POST(request: NextRequest) {
  const user = await requireBuddyUser(request)
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const body = await request.json(); const projectId = typeof body.projectId === 'string' ? body.projectId : null
  const content = typeof body.content === 'string' ? body.content.trim().slice(0, 4000) : ''
  if (!content) return NextResponse.json({ error: 'Memory is required.' }, { status: 400 })
  if (!(await ownsProject(projectId, user.id))) return NextResponse.json({ error: 'Project not found.' }, { status: 404 })
  const { rows } = await pool.query('insert into buddy_memories (owner_id, project_id, content) values ($1, $2, $3) returning id, project_id, content, created_at', [user.id, projectId, content])
  return NextResponse.json(rows[0], { status: 201 })
}

export async function DELETE(request: NextRequest) {
  const user = await requireBuddyUser(request)
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const id = new URL(request.url).searchParams.get('id')
  if (!id) return NextResponse.json({ error: 'Memory id is required.' }, { status: 400 })
  const { rowCount } = await pool.query('delete from buddy_memories where id = $1 and owner_id = $2', [id, user.id])
  return rowCount ? NextResponse.json({ ok: true }) : NextResponse.json({ error: 'Memory not found.' }, { status: 404 })
}
