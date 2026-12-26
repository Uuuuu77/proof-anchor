import { createBrowserClient } from '@supabase/ssr'

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL
const SUPABASE_PUBLISHABLE_KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
const SAFE_SUPABASE_URL = SUPABASE_URL || 'https://placeholder.supabase.co'
const SAFE_SUPABASE_KEY = SUPABASE_PUBLISHABLE_KEY || 'placeholder-publishable-key'

// Keep the Supabase session in cookies so the Next.js proxy can enforce the
// sign-in boundary before protected pages are rendered.
// The server route /auth/callback exchanges the OAuth code once. Keeping
// detectSessionInUrl off stops the browser client from exchanging it again.
export const supabase = createBrowserClient(SAFE_SUPABASE_URL, SAFE_SUPABASE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
})
