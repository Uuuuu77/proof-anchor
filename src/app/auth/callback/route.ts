import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'

function safeNext(value: string | null): string {
  if (!value) return '/chat'
  if (!value.startsWith('/') || value.startsWith('//')) return '/chat'
  return value
}

// The OAuth callback is a server route. It exchanges the PKCE code once and
// writes the session cookies on the redirect response. The browser client no
// longer auto-detects the URL, so the code cannot be exchanged twice.
export async function GET(request: NextRequest) {
  const current = new URL(request.url)
  const origin = current.origin
  const code = current.searchParams.get('code')
  const next = safeNext(current.searchParams.get('next'))
  if (!code) return NextResponse.redirect(new URL('/sign-in?error=callback', origin))

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? process.env.SUPABASE_URL
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.SUPABASE_PUBLISHABLE_KEY
  if (!supabaseUrl || !key) return NextResponse.redirect(new URL('/sign-in?error=config', origin))

  const response = NextResponse.redirect(new URL(next, origin))
  const supabase = createServerClient(supabaseUrl, key, {
    cookies: {
      getAll() {
        return request.cookies.getAll()
      },
      setAll(cookiesToSet) {
        for (const { name, value, options } of cookiesToSet) {
          response.cookies.set(name, value, options)
        }
      },
    },
  })

  try {
    const { error } = await supabase.auth.exchangeCodeForSession(code)
    if (error) return NextResponse.redirect(new URL('/sign-in?error=callback', origin))
  } catch {
    return NextResponse.redirect(new URL('/sign-in?error=callback', origin))
  }
  return response
}
