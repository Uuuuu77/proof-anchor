import { NextRequest, NextResponse } from 'next/server'
import { Pool } from 'pg'
import { requireBuddyUser } from '@/lib/server/auth'
import { checkKillSwitch } from '@/lib/policy/index'

const pool = new Pool({ connectionString: process.env.POSTGRES_PRISMA_URL ?? process.env.POSTGRES_URL })

type SettingsRow = { kill_switch: boolean; daily_budget_usd: string; timezone: string; updated_at: string }

function toBody(row: SettingsRow) {
  const decision = checkKillSwitch({ kill_switch: row.kill_switch })
  return {
    killSwitch: row.kill_switch,
    paused: decision.paused,
    dailyBudgetUsd: Number(row.daily_budget_usd),
    timezone: row.timezone,
    updatedAt: row.updated_at,
  }
}

async function ensureSettings(ownerId: string) {
  await pool.query('insert into buddy_settings (owner_id) values ($1) on conflict (owner_id) do nothing', [ownerId])
  const { rows } = await pool.query<SettingsRow>('select kill_switch, daily_budget_usd, timezone, updated_at from buddy_settings where owner_id = $1', [ownerId])
  return rows[0] ?? null
}

export async function GET(request: NextRequest) {
  const user = await requireBuddyUser(request)
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const row = await ensureSettings(user.id)
  if (!row) return NextResponse.json({ error: 'Settings are not available.' }, { status: 500 })
  return NextResponse.json(toBody(row))
}

// Phase 1 exposes only the kill switch. Budget and quiet hours stay server-managed.
export async function PUT(request: NextRequest) {
  const user = await requireBuddyUser(request)
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const body = await request.json()
  if (typeof body.killSwitch !== 'boolean') return NextResponse.json({ error: 'killSwitch must be true or false.' }, { status: 400 })

  await pool.query('insert into buddy_settings (owner_id) values ($1) on conflict (owner_id) do nothing', [user.id])
  const { rows } = await pool.query<SettingsRow>('update buddy_settings set kill_switch = $2, updated_at = now() where owner_id = $1 returning kill_switch, daily_budget_usd, timezone, updated_at', [user.id, body.killSwitch])
  if (!rows[0]) return NextResponse.json({ error: 'Settings could not be saved.' }, { status: 500 })

  await pool.query('insert into buddy_task_events (owner_id, event_type, payload) values ($1, $2, $3::jsonb)', [
    user.id,
    'kill_switch_changed',
    JSON.stringify({ kill_switch: body.killSwitch }),
  ])
  return NextResponse.json(toBody(rows[0]))
}
