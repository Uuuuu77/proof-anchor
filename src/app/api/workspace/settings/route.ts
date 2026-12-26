import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { isSameOrigin, requireOwner, type Owner } from '@/server/auth'
import { checkKillSwitch } from '@/server/policy'
import { apiError, authFailureResponse, failureResponse } from '@/server/respond'
import { parseJson } from '@/server/validate'

type SettingsRow = { kill_switch: boolean; daily_budget_usd: string | number; timezone: string; updated_at: string }

const SettingsSchema = z.object({ killSwitch: z.boolean() })
const SETTINGS_COLUMNS = 'kill_switch,daily_budget_usd,timezone,updated_at'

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

async function ensureSettings(owner: Owner): Promise<SettingsRow | null> {
  const found = await owner.supabase
    .from('buddy_settings')
    .select(SETTINGS_COLUMNS)
    .eq('owner_id', owner.userId)
    .maybeSingle()
  if (found.error) return null
  if (found.data) return found.data as SettingsRow
  const created = await owner.supabase
    .from('buddy_settings')
    .insert({ owner_id: owner.userId })
    .select(SETTINGS_COLUMNS)
    .single()
  if (created.error) return null
  return (created.data ?? null) as SettingsRow | null
}

export async function GET() {
  const auth = await requireOwner()
  if (auth.ok === false) return authFailureResponse(auth)
  try {
    const row = await ensureSettings(auth.owner)
    if (!row) return apiError(503, 'database_down', 'Settings are not available.', 'Try again in a moment.')
    return NextResponse.json(toBody(row))
  } catch {
    return apiError(503, 'database_down', 'Settings are not available.', 'Try again in a moment.')
  }
}

// The only settings control in P0 is still the kill switch. Budget and quiet
// hours stay server-managed.
export async function PUT(request: NextRequest) {
  const auth = await requireOwner()
  if (auth.ok === false) return authFailureResponse(auth)
  const { owner } = auth

  if (!isSameOrigin(request)) {
    return apiError(403, 'bad_origin', 'This request came from another site.', 'Use the Buddy app directly.')
  }
  const parsed = await parseJson(request, SettingsSchema)
  if (parsed.ok === false) return failureResponse(parsed)

  try {
    const { data, error } = await owner.supabase
      .from('buddy_settings')
      .upsert(
        { owner_id: owner.userId, kill_switch: parsed.data.killSwitch, updated_at: new Date().toISOString() },
        { onConflict: 'owner_id' },
      )
      .select(SETTINGS_COLUMNS)
      .single()
    if (error || !data) return apiError(503, 'database_down', 'Settings could not be saved.', 'Try again in a moment.')

    const event = await owner.supabase.from('buddy_task_events').insert({
      owner_id: owner.userId,
      event_type: 'kill_switch_changed',
      payload: { kill_switch: parsed.data.killSwitch },
    })
    if (event.error) {
      return apiError(503, 'database_down', 'Kill switch changed, but the audit event could not be saved.', 'Check the switch state again.')
    }
    return NextResponse.json(toBody(data as SettingsRow))
  } catch {
    return apiError(503, 'database_down', 'Settings could not be saved.', 'Try again in a moment.')
  }
}
