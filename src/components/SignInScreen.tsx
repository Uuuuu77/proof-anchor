'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import AuthGate from '@/components/AuthGate'
import { AuthProvider, useAuth } from '@/hooks/useAuth'

function RedirectSignedInUser() {
  const { session } = useAuth()
  const router = useRouter()

  useEffect(() => {
    if (session) router.replace('/')
  }, [router, session])

  return null
}

export function SignInScreen({ initialError = '' }: { initialError?: string }) {
  return (
    <AuthProvider>
      <AuthGate initialError={initialError}>
        <RedirectSignedInUser />
      </AuthGate>
    </AuthProvider>
  )
}
