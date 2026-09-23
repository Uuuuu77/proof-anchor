import { NextRequest, NextResponse } from 'next/server'
import { Pool } from 'pg'

const pool = new Pool({ connectionString: process.env.POSTGRES_PRISMA_URL ?? process.env.POSTGRES_URL })

async function ensureSchema() {
  await pool.query(`
    create table if not exists buddy_projects (
      id uuid primary key default gen_random_uuid(), name text not null, slug text not null unique,
      description text not null default '', repo text, created_at timestamptz not null default now()
    );
    create table if not exists buddy_instructions (
      id uuid primary key default gen_random_uuid(), project_id uuid references buddy_projects(id) on delete cascade,
      content text not null default '', updated_at timestamptz not null default now(), unique(project_id)
    );
    create table if not exists buddy_memories (
      id uuid primary key default gen_random_uuid(), project_id uuid references buddy_projects(id) on delete cascade,
      content text not null, created_at timestamptz not null default now()
    );
  `)
  await pool.query(`insert into buddy_projects (name, slug, description) values
    ('CoinByte', 'coinbyte', 'Product, strategy, and launch'),
    ('Mbote Foundation', 'mbote-foundation', 'Mission, programs, and operations'),
    ('Portfolio', 'portfolio', 'Personal brand and proof')
    on conflict (slug) do nothing`)
}

async function authorized(request: NextRequest) {
  const token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '')
  if (!token || !process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) return false
  const response = await fetch(`${process.env.SUPABASE_URL}/auth/v1/user`, { headers: { apikey: process.env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${token}` } })
  if (!response.ok) return false
  const user = await response.json()
  return Boolean(user.email && user.email.toLowerCase() === process.env.BUDDY_ALLOWED_EMAIL?.toLowerCase())
}

export async function GET(request: NextRequest) {
  if (!(await authorized(request))) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  await ensureSchema()
  const { rows } = await pool.query('select id, name, slug, description, repo, created_at from buddy_projects order by created_at asc')
  return NextResponse.json(rows)
}

export async function POST(request: NextRequest) {
  if (!(await authorized(request))) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  await ensureSchema()
  const body = await request.json()
  const name = typeof body.name === 'string' ? body.name.trim() : ''
  const description = typeof body.description === 'string' ? body.description.trim() : ''
  if (!name) return NextResponse.json({ error: 'Project name is required.' }, { status: 400 })
  const slug = `${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}-${Date.now().toString(36)}`
  const { rows } = await pool.query('insert into buddy_projects (name, slug, description) values ($1, $2, $3) returning id, name, slug, description, repo, created_at', [name, slug, description])
  return NextResponse.json(rows[0], { status: 201 })
}
