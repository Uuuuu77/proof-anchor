'use client'

import { useAuth } from '@/hooks/useAuth'
import { apiFetch, type ApiFetchOptions } from '@/lib/apiFetch'

// Returns a fetch bound to the current session's access token. Returns null
// when there is no session; callers should gate on the session themselves.
export function useApiFetch() {
  const { session } = useAuth()
  const token = session?.access_token ?? null
  return <T = unknown>(path: string, options: Omit<ApiFetchOptions, 'token'> = {}) =>
    apiFetch<T>(path, { ...options, token })
}
