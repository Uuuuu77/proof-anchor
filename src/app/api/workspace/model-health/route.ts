import { NextRequest, NextResponse } from 'next/server'
import { Pool } from 'pg'
import { requireBuddyUser } from '@/lib/server/auth'
import {
  buildModelHealthState,
  healthCheckDue,
  parseProbeResults,
  type ModelHealthRow,
  type ProbeProviderResult,
} from '@/lib/modelHealth'

const pool = new Pool({ connectionString: process.env.POSTGRES_PRISMA_URL ?? process.env.POSTGRES_URL })
const SELECT_ROWS = 'select provider, model, status, error, latency_ms, checked_at from buddy_model_health where owner_id = $1 order by checked_at desc, id desc limit 20'
const INSERT_ROWS = `insert into buddy_model_health (owner_id, provider, model, status, error, latency_ms)
  values ($1, $2, $3, $4, $5, $6), ($1, $7, $8, $9, $10, $11)`

type CheckOutcome = { ok: true } | { ok: false; checkError: string; fatal?: boolean }

async function runHealthCheck(user: { id: string; accessToken: string }): Promise<CheckOutcome> {
  let parsed: unknown = null
  let parsedResponse = false
  try {
    const response = await fetch(`${process.env.SUPABASE_URL}/functions/v1/buddy-model-health`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: process.env.SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_ANON_KEY || '',
        Authorization: `Bearer ${user.accessToken}`,
      },
      body: JSON.stringify({}),
      cache: 'no-store',
    })
    if (response.ok) {
      parsed = await response.json().catch(() => null)
      parsedResponse = true
    }
  } catch {
    parsedResponse = false
  }
  if (!parsedResponse) return { ok: false, checkError: 'Model health check could not run.' }

  const results: ProbeProviderResult[] | null = parseProbeResults(parsed)
  if (!results) return { ok: false, checkError: 'Model health check returned an invalid response.' }

  try {
    await pool.query(INSERT_ROWS, [
      user.id,
      results[0].provider, results[0].model, results[0].status, results[0].error, results[0].latencyMs,
      results[1].provider, results[1].model, results[1].status, results[1].error, results[1].latencyMs,
    ])
  } catch {
    return { ok: false, checkError: 'Model health results could not be saved.', fatal: true }
  }
  return { ok: true }
}

async function handleCheck(request: NextRequest, force: boolean) {
  const user = await requireBuddyUser(request)
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const loadRows = async () => {
    const { rows } = await pool.query<ModelHealthRow>(SELECT_ROWS, [user.id])
    return rows
  }

  let rows: ModelHealthRow[]
  try {
    rows = await loadRows()
  } catch {
    return NextResponse.json({ error: 'Model health could not be loaded.' }, { status: 500 })
  }

  let checkError: string | undefined
  if (force || healthCheckDue(rows, Date.now())) {
    const outcome = await runHealthCheck(user)
    if (!outcome.ok) {
      if (outcome.fatal) return NextResponse.json({ error: outcome.checkError }, { status: 500 })
      checkError = outcome.checkError
    } else {
      try {
        rows = await loadRows()
      } catch {
        return NextResponse.json({ error: 'Model health could not be loaded.' }, { status: 500 })
      }
    }
  }

  return NextResponse.json(buildModelHealthState(rows, Date.now(), checkError))
}

export async function GET(request: NextRequest) {
  return handleCheck(request, false)
}

// Manual Check now from the chat banner. Runs the probe even when the last check is fresh.
export async function POST(request: NextRequest) {
  return handleCheck(request, true)
}
