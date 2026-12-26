'use client'

import { useEffect, useState } from 'react'
import { Github, Loader2, LockKeyhole } from 'lucide-react'
import { useAuth } from '@/hooks/useAuth'
import { useApiFetch } from '@/hooks/useApiFetch'
import { ApiError } from '@/lib/apiError'

export default function AuthGate({ children, initialError = '' }: { children: React.ReactNode; initialError?: string }) {
  const { session, user, loading, signOut } = useAuth()
  const apiFetch = useApiFetch()
  const [busy, setBusy] = useState(false)
  const [authorized, setAuthorized] = useState<boolean | null>(null)
  const [error, setError] = useState(initialError)

  useEffect(() => {
    let active = true
    const token = session?.access_token
    if (!token) {
      setAuthorized(null)
      return () => {
        active = false
      }
    }
    setAuthorized(null)
    apiFetch<{ authorized?: boolean }>('/api/auth/authorize')
      .then((body) => {
        if (active) setAuthorized(Boolean(body?.authorized))
      })
      .catch((err) => {
        if (!active) return
        // A 401 means "not on the allowlist", not a transport failure.
        if (err instanceof ApiError && err.status === 401) {
          setAuthorized(false)
          return
        }
        setAuthorized(false)
        setError(err instanceof Error ? err.message : 'Could not check workspace access.')
      })
    return () => {
      active = false
    }
  }, [session?.access_token, apiFetch])

  const signInWith = async (provider: 'google' | 'github') => {
    setBusy(true)
    setError('')
    try {
      const { supabase } = await import('@/integrations/supabase/client')
      const result = await supabase.auth.signInWithOAuth({
        provider,
        options: { redirectTo: `${window.location.origin}/auth/callback` },
      })
      if (result.error) {
        setError(result.error.message)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign in failed.')
    } finally {
      setBusy(false)
    }
  }

  const handleSignOut = async () => {
    try {
      await signOut()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign out failed.')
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
        {error && <p className="auth-error" role="alert">{error}</p>}
        <button className="oauth-button" onClick={() => void handleSignOut()} disabled={busy}>Sign out</button>
      </div>
    </main>
  )

  return (
    <main className="auth-gate">
      <div className="auth-card">
        <div className="auth-lock"><LockKeyhole size={18} /></div>
        <p className="eyebrow">BUDDY / PRIVATE WORKSPACE</p>
        <h1>Come back to the work.</h1>
        <p className="auth-copy">Sign in to access your private projects, memories, instructions, and assistant.</p>
        <div className="auth-actions">
          <button className="oauth-button primary" type="button" disabled={busy} onClick={() => void signInWith('google')}>
            {busy ? <Loader2 className="spin" size={17} /> : <span className="provider-dot google-dot">G</span>}
            Continue with Google
          </button>
          <button className="oauth-button" type="button" disabled={busy} onClick={() => void signInWith('github')}>
            <Github size={17} /> Continue with GitHub
          </button>
        </div>
        {error && <p className="auth-error" role="alert">{error}</p>}
        <p className="auth-footnote">Access is limited to the approved Buddy workspace.</p>
      </div>
    </main>
  )
}
