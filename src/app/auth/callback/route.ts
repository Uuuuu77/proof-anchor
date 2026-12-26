import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'

const FALLBACK_NEXT = '/chat'

// Only a path on this site may be the redirect target. A backslash, a second
// slash or a control character can make `new URL` switch to another host, so
// the value is checked for those characters and then parsed and compared
// against the request origin. The result is rebuilt from the parsed URL, so
// the browser gets a normalised on-site path.
export function safeNext(raw: string | null, origin: string): string {
  if (!raw) return FALLBACK_NEXT
  const value = raw
  if (!value.startsWith('/')) return FALLBACK_NEXT
  if (value.includes('\\')) return FALLBACK_NEXT
  if (/[\u0000-\u001f\u007f\s]/.test(value)) return FALLBACK_NEXT
  try {
    const target = new URL(value, origin)
    if (target.origin !== origin) return FALLBACK_NEXT
    if (!target.pathname.startsWith('/') || target.pathname.startsWith('//')) return FALLBACK_NEXT
    return `${target.pathname}${target.search}${target.hash}`
  } catch {
    return FALLBACK_NEXT
  }
}

// The OAuth callback is a server route. It exchanges the PKCE code once and
// writes the session cookies on the redirect response. The browser client no
// longer auto-detects the URL, so the code cannot be exchanged twice.
export async function GET(request: NextRequest) {
  const current = new URL(request.url)
  const origin = current.origin
  const code = current.searchParams.get('code')
  const next = safeNext(current.searchParams.get('next'), origin)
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
