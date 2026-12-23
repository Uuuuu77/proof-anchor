import { NextRequest, NextResponse } from 'next/server'
import { Pool } from 'pg'
import { authorizeBrokerToken, runBrokerPost } from '@/lib/credentialBroker'

const pool = new Pool({ connectionString: process.env.POSTGRES_PRISMA_URL ?? process.env.POSTGRES_URL })

type BrokerBudget = {
  ownerId: string | null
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
    if (!ownerId) return { ownerId: null, paused: true, spentUsd: Number.NaN, budgetUsd: Number.NaN }

    const { rows: settings } = await pool.query(
      'select kill_switch, daily_budget_usd, timezone from buddy_settings where owner_id = $1',
      [ownerId],
    )
    const row = settings[0]
    if (!row) return { ownerId, paused: true, spentUsd: Number.NaN, budgetUsd: Number.NaN }

    const timezone = typeof row.timezone === 'string' && row.timezone ? row.timezone : 'Africa/Nairobi'
    const { rows: spend } = await pool.query(
      `select (
         coalesce((select sum(cost_usd) from buddy_tasks
           where owner_id = $1
             and created_at >= (date_trunc('day', now() at time zone $2) at time zone $2)), 0)
         + coalesce((select sum(cost_usd) from buddy_task_events
           where owner_id = $1 and event_type = 'broker_call'
             and created_at >= (date_trunc('day', now() at time zone $2) at time zone $2)), 0)
       ) as spent`,
      [ownerId, timezone],
    )
    return {
      ownerId,
      paused: row.kill_switch !== false,
      spentUsd: Number(spend[0]?.spent ?? 0),
      budgetUsd: Number(row.daily_budget_usd),
    }
  } catch {
    return { ownerId: null, paused: true, spentUsd: Number.NaN, budgetUsd: Number.NaN }
  }
}

// Broker spend goes to the append-only ledger. If the write fails the broker
// fails closed, so a provider call cannot slip past the daily budget.
async function recordBrokerSpend(ownerId: string | null, entry: { provider: string; costUsd: number }): Promise<void> {
  if (!ownerId) throw new Error('Owner is missing.')
  await pool.query(
    'insert into buddy_task_events (owner_id, event_type, payload, cost_usd) values ($1, $2, $3::jsonb, $4)',
    [ownerId, 'broker_call', JSON.stringify({ provider: entry.provider }), entry.costUsd],
  )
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
    recordSpend: (entry) => recordBrokerSpend(budget.ownerId, entry),
    forward: async ({ url, headers, body: payload }) => {
      const response = await fetch(url, { method: 'POST', headers, body: payload, cache: 'no-store' })
      return { status: response.status, text: await response.text() }
    },
  })
  return NextResponse.json(result.body, { status: result.status })
}
