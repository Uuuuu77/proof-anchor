'use client'

import { useMemo } from 'react'
import { useAuth } from '@/hooks/useAuth'
import { apiFetch, type ApiFetchOptions } from '@/lib/apiFetch.ts'

// Returns a fetch bound to the current session's access token. The returned
// function keeps a stable identity while the token is unchanged.
export function useApiFetch() {
  const { session } = useAuth()
  const token = session?.access_token ?? null
  return useMemo(
    () => <T = unknown>(path: string, options: Omit<ApiFetchOptions, 'token'> = {}) =>
      apiFetch<T>(path, { ...options, token }),
    [token],
  )
}
