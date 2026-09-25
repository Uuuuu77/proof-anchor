'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2 } from 'lucide-react'
import { supabase } from '@/integrations/supabase/client'

export default function AuthCallbackPage() {
  const router = useRouter()
  const [error, setError] = useState('')

  useEffect(() => {
    const code = new URLSearchParams(window.location.search).get('code')
    if (!code) { setError('The sign-in callback did not include a code.'); return }
    supabase.auth.exchangeCodeForSession(code).then(({ error: exchangeError }) => {
      if (exchangeError) setError('Sign-in could not be completed. Please try again.')
      else router.replace('/')
    })
  }, [router])

  if (error) return <main className="auth-gate"><div className="auth-card"><p className="eyebrow">BUDDY / SIGN-IN</p><h1>Sign-in failed.</h1><p className="auth-error">{error}</p><button className="oauth-button" onClick={() => router.replace('/sign-in')}>Return to sign-in</button></div></main>
  return <div className="auth-loading"><Loader2 className="spin" size={18} /> Completing secure sign-in</div>
}
