import { NextResponse } from 'next/server'
import { requireOwner } from '@/server/auth'
import { failureResponse } from '@/server/respond'

export async function GET() {
  const auth = await requireOwner()
  if (auth.ok === false) {
    if (auth.status === 401 || auth.status === 403) {
      return NextResponse.json(
        { authorized: false, code: auth.code, error: auth.error, nextStep: auth.nextStep },
        { status: 401 },
      )
    }
    return failureResponse(auth)
  }
  return NextResponse.json({ authorized: true })
}
