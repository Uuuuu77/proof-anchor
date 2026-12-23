import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'

const publicPaths = new Set(['/sign-in', '/auth/callback'])

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl
  if (publicPaths.has(pathname)) return NextResponse.next()

  const response = NextResponse.next({ request })
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
  const allowedEmail = process.env.BUDDY_ALLOWED_EMAIL?.trim().toLowerCase()

  // Fail closed when the deployment has not been configured yet.
  if (!supabaseUrl || !publishableKey || !allowedEmail) return redirectToSignIn(request)

  const supabase = createServerClient(supabaseUrl, publishableKey, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (cookiesToSet) => {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options))
      },
    },
  })
  const { data: { user } } = await supabase.auth.getUser()
  if (!user?.email || user.email.trim().toLowerCase() !== allowedEmail) return redirectToSignIn(request)

  return response
}

function redirectToSignIn(request: NextRequest) {
  const url = request.nextUrl.clone()
  url.pathname = '/sign-in'
  return NextResponse.redirect(url)
}

export const config = {
  // manifest.webmanifest stays public so the app can be installed. It holds
  // no user data. Icon files stay public through the extension list.
  matcher: ['/((?!api|_next/static|_next/image|favicon.ico|manifest.webmanifest|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|webmanifest)$).*)'],
}
