import { NextRequest, NextResponse } from 'next/server'
import { Pool } from 'pg'

const pool = new Pool({ connectionString: process.env.POSTGRES_PRISMA_URL ?? process.env.POSTGRES_URL })

async function authorize(request: NextRequest) {
  const token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '')
  if (!token) return false
  const response = await fetch(`${process.env.SUPABASE_URL}/auth/v1/user`, { headers: { apikey: process.env.SUPABASE_SERVICE_ROLE_KEY!, Authorization: `Bearer ${token}` } })
  if (!response.ok) return false
  const user = await response.json()
  return user.email?.toLowerCase() === process.env.BUDDY_ALLOWED_EMAIL?.toLowerCase()
}

export async function GET(request: NextRequest) {
  if (!(await authorize(request))) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const projectId = new URL(request.url).searchParams.get('projectId')
  const [instructions, memories] = await Promise.all([
    pool.query('select id, project_id, content, updated_at from buddy_instructions where project_id is not distinct from $1 limit 1', [projectId || null]),
    pool.query('select id, project_id, content, created_at from buddy_memories where project_id is not distinct from $1 order by created_at desc', [projectId || null]),
  ])
  return NextResponse.json({ instruction: instructions.rows[0] ?? null, memories: memories.rows })
}

export async function PUT(request: NextRequest) {
  if (!(await authorize(request))) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const body = await request.json()
  const projectId = body.projectId || null
  const content = typeof body.content === 'string' ? body.content.trim() : ''
  if (!content) return NextResponse.json({ error: 'Content is required.' }, { status: 400 })
  const { rows } = await pool.query(`insert into buddy_instructions (project_id, content) values ($1, $2) on conflict (project_id) do update set content = excluded.content, updated_at = now() returning id, project_id, content, updated_at`, [projectId, content])
  return NextResponse.json(rows[0])
}

export async function POST(request: NextRequest) {
  if (!(await authorize(request))) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const body = await request.json()
  const content = typeof body.content === 'string' ? body.content.trim() : ''
  if (!content) return NextResponse.json({ error: 'Memory is required.' }, { status: 400 })
  const { rows } = await pool.query('insert into buddy_memories (project_id, content) values ($1, $2) returning id, project_id, content, created_at', [body.projectId || null, content])
  return NextResponse.json(rows[0], { status: 201 })
}

export async function DELETE(request: NextRequest) {
  if (!(await authorize(request))) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const id = new URL(request.url).searchParams.get('id')
  if (!id) return NextResponse.json({ error: 'Memory id is required.' }, { status: 400 })
  await pool.query('delete from buddy_memories where id = $1', [id])
  return NextResponse.json({ ok: true })
}
