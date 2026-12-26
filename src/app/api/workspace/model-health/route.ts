import { NextRequest, NextResponse } from 'next/server'
import { isSameOrigin, requireOwner, type Owner } from '@/server/auth'
import { probeProviders } from '@/server/models'
import {
  buildModelHealthState,
  healthCheckDue,
  parseProbeResults,
  type ModelHealthRow,
  type ProbeProviderResult,
} from '@/lib/modelHealth'
import { apiError, authFailureResponse } from '@/server/respond'

type CheckOutcome = { ok: true } | { ok: false; checkError: string; fatal?: boolean }

async function loadRows(owner: Owner): Promise<ModelHealthRow[] | null> {
  try {
    const { data, error } = await owner.supabase
      .from('buddy_model_health')
      .select('provider,model,status,error,latency_ms,checked_at')
      .eq('owner_id', owner.userId)
      .order('checked_at', { ascending: false })
      .order('id', { ascending: false })
      .limit(20)
    if (error) return null
    return (data ?? []) as ModelHealthRow[]
  } catch {
    return null
  }
}

async function runHealthCheck(owner: Owner): Promise<CheckOutcome> {
  let results: ProbeProviderResult[] | null = null
  try {
    results = parseProbeResults({ providers: await probeProviders() })
  } catch {
    results = null
  }
  if (!results) return { ok: false, checkError: 'Model health check could not run.' }

  try {
    const { error } = await owner.supabase.from('buddy_model_health').insert(
      results.map((result) => ({
        owner_id: owner.userId,
        provider: result.provider,
        model: result.model,
        status: result.status,
        error: result.error,
        latency_ms: result.latencyMs,
      })),
    )
    if (error) return { ok: false, checkError: 'Model health results could not be saved.', fatal: true }
  } catch {
    return { ok: false, checkError: 'Model health results could not be saved.', fatal: true }
  }
  return { ok: true }
}

async function handleCheck(request: NextRequest, force: boolean) {
  const auth = await requireOwner()
  if (auth.ok === false) return authFailureResponse(auth)
  const { owner } = auth

  if (force && !isSameOrigin(request)) {
    return apiError(403, 'bad_origin', 'This request came from another site.', 'Use the Buddy app directly.')
  }

  let rows = await loadRows(owner)
  if (!rows) return apiError(503, 'database_down', 'Model health could not be loaded.', 'Try again in a moment.')

  let checkError: string | undefined
  if (force || healthCheckDue(rows, Date.now())) {
    const outcome = await runHealthCheck(owner)
    if (outcome.ok === false) {
      if (outcome.fatal) return apiError(503, 'database_down', outcome.checkError, 'Try again in a moment.')
      checkError = outcome.checkError
    } else {
      rows = await loadRows(owner)
      if (!rows) return apiError(503, 'database_down', 'Model health could not be loaded.', 'Try again in a moment.')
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
