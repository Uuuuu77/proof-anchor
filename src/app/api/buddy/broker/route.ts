import { NextRequest, NextResponse } from 'next/server'
import { Pool } from 'pg'
import { authorizeBrokerToken, runBrokerPost } from '@/lib/credentialBroker'

const pool = new Pool({ connectionString: process.env.POSTGRES_PRISMA_URL ?? process.env.POSTGRES_URL })

type BrokerBudget = {
  paused: boolean
  spentUsd: number
  budgetUsd: number
}

// Budget and kill switch are read from the owner settings, never from the
// sandbox request. Any read failure fails closed.
async function loadBrokerBudget(): Promise<BrokerBudget> {
  try {
    const { rows: owners } = await pool.query('select user_id from buddy_workspace_members order by user_id limit 1')
    const ownerId = owners[0]?.user_id
    if (!ownerId) return { paused: true, spentUsd: Number.NaN, budgetUsd: Number.NaN }

    const { rows: settings } = await pool.query(
      'select kill_switch, daily_budget_usd, timezone from buddy_settings where owner_id = $1',
      [ownerId],
    )
    const row = settings[0]
    if (!row) return { paused: true, spentUsd: Number.NaN, budgetUsd: Number.NaN }

    const timezone = typeof row.timezone === 'string' && row.timezone ? row.timezone : 'Africa/Nairobi'
    const { rows: spend } = await pool.query(
      `select coalesce(sum(cost_usd), 0) as spent
       from buddy_tasks
       where owner_id = $1
         and created_at >= (date_trunc('day', now() at time zone $2) at time zone $2)`,
      [ownerId, timezone],
    )
    return {
      paused: row.kill_switch !== false,
      spentUsd: Number(spend[0]?.spent ?? 0),
      budgetUsd: Number(row.daily_budget_usd),
    }
  } catch {
    return { paused: true, spentUsd: Number.NaN, budgetUsd: Number.NaN }
  }
}

export async function POST(request: NextRequest) {
  const token = request.headers.get('x-buddy-broker-token') ?? ''
  const auth = authorizeBrokerToken(token, process.env.BUDDY_BROKER_TOKEN)
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status })

  const body = await request.json().catch(() => null)
  const budget = await loadBrokerBudget()

  const result = await runBrokerPost({
    body,
    paused: budget.paused,
    spentUsd: budget.spentUsd,
    budgetUsd: budget.budgetUsd,
    keys: { groq: process.env.GROQ_API_KEY, google: process.env.GOOGLE_AI_API_KEY },
    forward: async ({ url, headers, body: payload }) => {
      const response = await fetch(url, { method: 'POST', headers, body: payload, cache: 'no-store' })
      return { status: response.status, text: await response.text() }
    },
  })
  return NextResponse.json(result.body, { status: result.status })
}
