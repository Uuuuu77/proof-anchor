'use client'

import { useEffect, useState } from 'react'
import { Github, Loader2, LockKeyhole } from 'lucide-react'
import { supabase } from '@/integrations/supabase/client'
import { useAuth } from '@/hooks/useAuth'

export default function AuthGate({ children }: { children: React.ReactNode }) {
  const { session, user, loading } = useAuth()
  const [provider, setProvider] = useState<'google' | 'github' | null>(null)
  const [authorized, setAuthorized] = useState<boolean | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    if (!session?.access_token) {
      setAuthorized(null)
      return () => { active = false }
    }
    fetch('/api/auth/authorize', { headers: { Authorization: `Bearer ${session.access_token}` } })
      .then((response) => response.json().then((body) => ({ ok: response.ok, body })))
      .then(({ ok }) => { if (active) setAuthorized(ok) })
      .catch(() => { if (active) setAuthorized(false) })
    return () => { active = false }
  }, [session?.access_token])

  const signIn = async (nextProvider: 'google' | 'github') => {
    setProvider(nextProvider)
    setError('')
    const { error: authError } = await supabase.auth.signInWithOAuth({
      provider: nextProvider,
      options: {
        redirectTo: process.env.NEXT_PUBLIC_DEV_SUPABASE_REDIRECT_URL || `${window.location.origin}/auth/callback`,
      },
    })
    if (authError) {
      setProvider(null)
      setError('Sign-in could not start. Check the provider configuration and try again.')
    }
  }

  if (loading || (session && user && authorized === null)) return <div className="auth-loading"><Loader2 className="spin" size={18} /> Checking your workspace access</div>
  if (session && user && authorized) return <>{children}</>
  if (session && user && authorized === false) return (
    <main className="auth-gate">
      <div className="auth-card">
        <div className="auth-lock"><LockKeyhole size={18} /></div>
        <p className="eyebrow">BUDDY / ACCESS RESTRICTED</p>
        <h1>Not authorized.</h1>
        <p className="auth-copy">This account is signed in, but it is not on the approved Buddy workspace allowlist.</p>
        <button className="oauth-button" onClick={() => supabase.auth.signOut()}>Sign out</button>
      </div>
    </main>
  )

  return (
    <main className="auth-gate">
      <div className="auth-card">
        <div className="auth-lock"><LockKeyhole size={18} /></div>
        <p className="eyebrow">BUDDY / PRIVATE WORKSPACE</p>
        <h1>Come back to the work.</h1>
        <p className="auth-copy">Sign in to access your projects, memories, instructions, and assistant.</p>
        <div className="auth-actions">
          <button className="oauth-button primary" onClick={() => signIn('google')} disabled={provider !== null}>
            {provider === 'google' ? <Loader2 className="spin" size={17} /> : <span className="provider-dot google-dot">G</span>}
            Continue with Google
          </button>
          <button className="oauth-button" onClick={() => signIn('github')} disabled={provider !== null}>
            {provider === 'github' ? <Loader2 className="spin" size={17} /> : <Github size={17} />}
            Continue with GitHub
          </button>
        </div>
        {error && <p className="auth-error" role="alert">{error}</p>}
        <p className="auth-footnote">Access is limited to the approved Buddy workspace.</p>
      </div>
    </main>
  )
}
