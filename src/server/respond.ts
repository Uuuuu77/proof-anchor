import { NextResponse } from 'next/server'

export type SafeFailure = {
  status: number
  code: string
  error: string
  nextStep?: string
}

export function apiError(
  status: number,
  code: string,
  error: string,
  nextStep: string,
  extra: Record<string, unknown> = {},
) {
  return NextResponse.json({ error, code, nextStep, ...extra }, { status })
}

export function failureResponse(failure: SafeFailure, extra: Record<string, unknown> = {}) {
  return apiError(
    failure.status,
    failure.code,
    failure.error,
    failure.nextStep ?? 'Try again in a moment.',
    extra,
  )
}

export function authFailureResponse(auth: SafeFailure) {
  return apiError(auth.status, auth.code, auth.error, auth.nextStep ?? 'Sign in again and retry.')
}
