'use client'

import { useEffect, useState, type FormEvent } from 'react'
import { Loader2, LockKeyhole, Mail } from 'lucide-react'
import { supabase } from '@/integrations/supabase/client'
import { useAuth } from '@/hooks/useAuth'

export default function AuthGate({ children }: { children: React.ReactNode }) {
  const { session, user, loading } = useAuth()
  const [busy, setBusy] = useState(false)
  const [authorized, setAuthorized] = useState<boolean | null>(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [isSignUp, setIsSignUp] = useState(false)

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

  const submitEmailAuth = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setBusy(true)
    setError('')
    setNotice('')
    const result = isSignUp
      ? await supabase.auth.signUp({ email: email.trim(), password, options: { emailRedirectTo: `${window.location.origin}/auth/callback` } })
      : await supabase.auth.signInWithPassword({ email: email.trim(), password })
    if (result.error) {
      const message = result.error.message.toLowerCase()
      setError(message.includes('invalid') || message.includes('credentials') ? 'Invalid email or password.' : result.error.message)
    } else if (isSignUp && !result.data.session) {
      setNotice('Check your email to confirm your account, then return here to sign in.')
    }
    setBusy(false)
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
        <p className="auth-copy">{isSignUp ? 'Create your private Buddy account with a verified email.' : 'Sign in to access your projects, memories, instructions, and assistant.'}</p>
        <form className="auth-actions" onSubmit={submitEmailAuth}>
          <label className="auth-field">Email<input type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" required /></label>
          <label className="auth-field">Password<input type="password" value={password} onChange={(event) => setPassword(event.target.value)} minLength={8} autoComplete={isSignUp ? 'new-password' : 'current-password'} required /></label>
          <button className="oauth-button primary" type="submit" disabled={busy}>{busy ? <Loader2 className="spin" size={17} /> : <Mail size={17} />}{busy ? 'Working…' : isSignUp ? 'Create account' : 'Sign in with email'}</button>
        </form>
        {error && <p className="auth-error" role="alert">{error}</p>}
        {notice && <p className="auth-notice" role="status">{notice}</p>}
        <button className="auth-switch" type="button" onClick={() => { setIsSignUp((current) => !current); setError(''); setNotice('') }}>{isSignUp ? 'Already have an account? Sign in' : 'Need an account? Create one'}</button>
        <p className="auth-footnote">Access is limited to the approved Buddy workspace.</p>
      </div>
    </main>
  )
}
