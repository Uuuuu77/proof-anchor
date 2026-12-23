'use client'

import { useEffect, useState } from 'react'
import { useAuth } from '@/hooks/useAuth'

type State = 'online' | 'offline' | 'unknown'

export function NodeChip() {
  const { session } = useAuth()
  const [status, setStatus] = useState<State>('unknown')
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const token = session?.access_token
    if (!token) return
    let active = true
    fetch('/api/workspace/nodes', { headers: { Authorization: `Bearer ${token}` } })
      .then(async (response) => {
        const body = response.ok ? await response.json().catch(() => null) : null
        if (!active) return
        // A 503 from the node table reports offline, not unknown.
        setStatus(response.ok && body && body.status === 'online' ? 'online' : 'offline')
      })
      .catch(() => {
        if (active) setStatus('unknown')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [session?.access_token])

  const label = loading ? 'Buddy Node: checking' : status === 'online' ? 'Buddy Node: online' : status === 'offline' ? 'Buddy Node: offline' : 'Buddy Node: unknown'
  const dot = status === 'online' ? 'bg-live' : status === 'offline' ? 'bg-danger' : 'bg-text-3'

  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface-1 px-2.5 py-1 text-[11px] text-text-2"
      title={label}
    >
      <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${dot}`} />
      <span className="hidden xl:inline">{label}</span>
      <span className="xl:hidden">Buddy Node</span>
    </span>
  )
}
