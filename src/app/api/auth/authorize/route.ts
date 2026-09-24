import { NextRequest, NextResponse } from 'next/server'
import { requireBuddyUser } from '@/lib/server/auth'

export async function GET(request: NextRequest) {
  const user = await requireBuddyUser(request)
  return NextResponse.json({ authorized: Boolean(user) }, { status: user ? 200 : 401 })
}
