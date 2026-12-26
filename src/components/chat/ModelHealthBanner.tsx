'use client'

import { useEffect, useState } from 'react'
import { useAuth } from '@/hooks/useAuth'
import type { ModelHealthState } from '@/lib/modelHealth'
import { cn } from '@/lib/utils'

function checkedLabel(value: string | null) {
  if (!value) return 'never'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return 'at an unknown time'
  return `at ${date.toLocaleString()}`
}

export function ModelHealthBanner() {
  const { session } = useAuth()
  const token = session?.access_token
  const [state, setState] = useState<ModelHealthState | null>(null)
  const [unavailable, setUnavailable] = useState(false)

  useEffect(() => {
    if (!token) return
    let active = true
    setUnavailable(false)
    fetch('/api/workspace/model-health', { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' })
      .then(async (response) => {
        const body = response.ok ? await response.json().catch(() => null) : null
        if (!active) return
        if (body && typeof body.status === 'string' && Array.isArray(body.providers)) {
          setState(body as ModelHealthState)
        } else {
          setState(null)
          setUnavailable(true)
        }
      })
      .catch(() => {
        if (!active) return
        setState(null)
        setUnavailable(true)
      })
    return () => {
      active = false
    }
  }, [token])

  if (!state && !unavailable) return null

  const failed = state?.providers.filter((provider) => provider.status === 'fail') ?? []
  const models = state?.providers.map((provider) => `${provider.provider}/${provider.model}`).join(', ') ?? ''
  let tone = 'border-border bg-surface-2 text-text-2'
  let dot = 'bg-text-3'
  let label = 'Model health: checking'
  if (unavailable) {
    label = 'Model health: unavailable'
  } else if (state?.status === 'ok') {
    dot = 'bg-live'
    label = 'Models OK'
  } else if (state?.status === 'failed') {
    tone = 'border-danger/40 bg-surface-2 text-danger'
    dot = 'bg-danger'
    label = 'Model check failed'
  } else if (state?.status === 'stale') {
    tone = 'border-warn/40 bg-surface-2 text-text-2'
    dot = 'bg-warn'
    label = 'Model check is stale'
  } else {
    label = 'Model health: not checked yet'
  }

  return (
    <div
      className={cn('grid gap-1 border-b border-border px-4 py-2 text-[11px] leading-relaxed', tone)}
      role={state?.status === 'failed' ? 'alert' : 'status'}
    >
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span aria-hidden="true" className={cn('h-1.5 w-1.5 rounded-full', dot)} />
        <span className="font-medium">{label}</span>
        {state?.checkedAt ? <span className="text-text-3">checked {checkedLabel(state.checkedAt)}</span> : null}
        {state?.status === 'ok' && models ? (
          <span className="hidden font-mono text-[10px] text-text-3 sm:inline" title={models}>
            {models}
          </span>
        ) : null}
      </div>

      {state?.status === 'failed' ? (
        <ul className="grid gap-0.5 text-text-2">
          {failed.map((provider) => (
            <li key={provider.provider} className="break-words">
              <span className="font-medium text-danger">{provider.provider === 'groq' ? 'Groq' : 'Google'}</span>{' '}
              <span className="font-mono text-[10px] text-text-3">{provider.model}</span>
              {provider.error ? <> — {provider.error}</> : null}
            </li>
          ))}
        </ul>
      ) : null}

      {state?.status === 'stale' ? (
        <p className="text-text-3">The daily check could not run. Showing the last saved result.</p>
      ) : null}

      {state?.checkError || unavailable ? (
        <p className="text-text-3">{unavailable ? 'The model health check is not reachable.' : state?.checkError}</p>
      ) : null}
    </div>
  )
}
