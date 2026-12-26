'use client'

import { useEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { useAuth } from '@/hooks/useAuth'
import { Button } from '@/components/ui/button'
import type { ModelHealthState } from '@/lib/modelHealth'
import { cn } from '@/lib/utils'

function checkedLabel(value: string | null) {
  if (!value) return 'never'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return 'at an unknown time'
  return `at ${date.toLocaleString()}`
}

function isModelHealthState(value: unknown): value is ModelHealthState {
  return Boolean(value) && typeof value === 'object' && typeof (value as { status?: unknown }).status === 'string' && Array.isArray((value as { providers?: unknown }).providers)
}

function errorMessage(value: unknown) {
  if (value && typeof value === 'object' && 'error' in value) {
    const error = (value as { error?: unknown }).error
    if (typeof error === 'string' && error) return error
  }
  return 'Model health check could not run.'
}

export function ModelHealthBanner() {
  const { session } = useAuth()
  const token = session?.access_token
  const [state, setState] = useState<ModelHealthState | null>(null)
  const [unavailable, setUnavailable] = useState(false)
  const [checking, setChecking] = useState(false)
  const [actionError, setActionError] = useState('')

  useEffect(() => {
    if (!token) return
    let active = true
    setUnavailable(false)
    fetch('/api/workspace/model-health', { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' })
      .then(async (response) => {
        const body: unknown = response.ok ? await response.json().catch(() => null) : null
        if (!active) return
        if (isModelHealthState(body)) {
          setState(body)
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

  const checkNow = async () => {
    if (!token || checking) return
    setChecking(true)
    setActionError('')
    try {
      const response = await fetch('/api/workspace/model-health', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      })
      const body: unknown = await response.json().catch(() => null)
      if (response.ok && isModelHealthState(body)) {
        setState(body)
        setUnavailable(false)
      } else {
        setActionError(errorMessage(body))
      }
    } catch {
      setActionError('Model health check could not run.')
    } finally {
      setChecking(false)
    }
  }

  if (!state && !unavailable) return null

  const failed = state?.providers.filter((provider) => provider.status === 'fail') ?? []
  const models = state?.providers.map((provider) => `${provider.provider}/${provider.model}`).join(', ') ?? ''
  let tone = 'border-border bg-surface-2 text-text-2'
  let dot = 'bg-text-3'
  let label = 'Model health: not checked yet'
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
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="ml-auto h-7 gap-1.5 px-2 text-[11px]"
          onClick={() => void checkNow()}
          disabled={checking || !token}
        >
          {checking ? <Loader2 className="spin" size={12} /> : null}
          {checking ? 'Checking…' : 'Check now'}
        </Button>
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

      {actionError ? <p className="text-danger" role="alert">{actionError}</p> : null}
    </div>
  )
}
