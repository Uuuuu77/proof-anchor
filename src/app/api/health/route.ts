import { NextResponse } from 'next/server'
import { requireOwner } from '@/server/auth'
import { getRequiredEnvStatus, probeProviders, resolveModel } from '@/server/models'
import { authFailureResponse } from '@/server/respond'

// Owner-only health report. It checks the database, each provider, each model
// ID and whether required env names are present. Values are never returned.
export async function GET() {
  const auth = await requireOwner()
  if (auth.ok === false) return authFailureResponse(auth)
  const { owner } = auth

  let databaseOk = false
  try {
    const { error } = await owner.supabase
      .from('buddy_settings')
      .select('owner_id')
      .eq('owner_id', owner.userId)
      .limit(1)
    databaseOk = !error
  } catch {
    databaseOk = false
  }

  const env = getRequiredEnvStatus()
  const providers = await probeProviders()
  const models = (['groq', 'google'] as const).map((provider) => {
    const result = providers.find((item) => item.provider === provider)
    return {
      provider,
      model: resolveModel(provider),
      ok: result?.status === 'pass',
      status: result?.status ?? 'fail',
      error: result?.error ?? 'Not checked.',
    }
  })
  const envOk = Object.values(env).every(Boolean)
  const ok = databaseOk && envOk && providers.every((provider) => provider.status === 'pass')

  return NextResponse.json({
    status: ok ? 'ok' : 'degraded',
    database: { ok: databaseOk },
    env,
    providers,
    models,
    checkedAt: new Date().toISOString(),
  })
}
