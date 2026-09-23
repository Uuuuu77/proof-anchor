'use client'

import { useState } from 'react'
import { Github, Loader2, LockKeyhole } from 'lucide-react'
import { supabase } from '@/integrations/supabase/client'
import { useAuth } from '@/hooks/useAuth'

export default function AuthGate({ children }: { children: React.ReactNode }) {
  const { session, user, loading } = useAuth()
  const [provider, setProvider] = useState<'google' | 'github' | null>(null)
  const [error, setError] = useState('')

  const signIn = async (nextProvider: 'google' | 'github') => {
    setProvider(nextProvider)
    setError('')
    const { error: authError } = await supabase.auth.signInWithOAuth({
      provider: nextProvider,
      options: {
        redirectTo: import.meta.env.VITE_SUPABASE_REDIRECT_URL || `${window.location.origin}/auth/callback`,
      },
    })
    if (authError) {
      setProvider(null)
      setError('Sign-in could not start. Check the provider configuration and try again.')
    }
  }

  if (loading) return <div className="auth-loading"><Loader2 className="spin" size={18} /> Checking your session</div>
  if (session && user) return <>{children}</>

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
