'use client'

import { useEffect, useState } from 'react'
import { useAuth } from '@/hooks/useAuth'

type State = 'on' | 'off' | 'unknown'

export function KillSwitchChip() {
  const { session } = useAuth()
  const [state, setState] = useState<State>('unknown')
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const token = session?.access_token
    if (!token) return
    let active = true
    fetch('/api/workspace/settings', { headers: { Authorization: `Bearer ${token}` } })
      .then(async (response) => {
        const body = response.ok ? await response.json().catch(() => null) : null
        if (!active) return
        setState(body && typeof body.killSwitch === 'boolean' ? (body.killSwitch ? 'on' : 'off') : 'unknown')
      })
      .catch(() => {
        if (active) setState('unknown')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [session?.access_token])

  const label = loading ? 'Kill switch: checking' : state === 'on' ? 'Kill switch: On' : state === 'off' ? 'Kill switch: Off' : 'Kill switch: Status unknown'
  const dot = state === 'on' ? 'bg-warn' : state === 'off' ? 'bg-live' : 'bg-text-3'

  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface-1 px-2.5 py-1 text-[11px] text-text-2"
      title={label}
    >
      <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${dot}`} />
      <span className="hidden xl:inline">{label}</span>
      <span className="xl:hidden">Kill switch</span>
    </span>
  )
}
