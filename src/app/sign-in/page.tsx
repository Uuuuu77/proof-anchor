'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import AuthGate from '@/components/AuthGate'
import { AuthProvider, useAuth } from '@/hooks/useAuth'
import '@/App.css'

function RedirectSignedInUser() {
  const { session } = useAuth()
  const router = useRouter()

  useEffect(() => {
    if (session) router.replace('/')
  }, [router, session])

  return null
}

export default function SignInPage() {
  return (
    <AuthProvider>
      <AuthGate>
        <RedirectSignedInUser />
      </AuthGate>
    </AuthProvider>
  )
}
