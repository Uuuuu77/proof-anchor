import { NextRequest, NextResponse } from 'next/server'
import { Pool } from 'pg'
import { requireBuddyUser } from '@/lib/server/auth'

const pool = new Pool({ connectionString: process.env.POSTGRES_PRISMA_URL ?? process.env.POSTGRES_URL })

export async function GET(request: NextRequest) {
  const user = await requireBuddyUser(request)
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const { rows } = await pool.query('select id, name, slug, description, repo, created_at from buddy_projects where owner_id = $1 order by created_at asc', [user.id])
  return NextResponse.json(rows)
}

export async function POST(request: NextRequest) {
  const user = await requireBuddyUser(request)
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const body = await request.json()
  const name = typeof body.name === 'string' ? body.name.trim().slice(0, 120) : ''
  const description = typeof body.description === 'string' ? body.description.trim().slice(0, 1000) : ''
  if (!name) return NextResponse.json({ error: 'Project name is required.' }, { status: 400 })
  const slug = `${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}-${Date.now().toString(36)}`
  const { rows } = await pool.query('insert into buddy_projects (owner_id, name, slug, description) values ($1, $2, $3, $4) returning id, name, slug, description, repo, created_at', [user.id, name, slug, description])
  return NextResponse.json(rows[0], { status: 201 })
}
