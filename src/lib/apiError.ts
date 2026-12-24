export type ApiErrorCode =
  | 'unauthorized'
  | 'forbidden'
  | 'not_found'
  | 'validation'
  | 'conflict'
  | 'paused'
  | 'budget_exceeded'
  | 'server'
  | 'network'
  | 'unknown'

export class ApiError extends Error {
  status: number
  code: ApiErrorCode
  body: unknown

  constructor(message: string, status: number, code: ApiErrorCode, body: unknown = null) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.body = body
  }
}

// Maps an HTTP status (and an optional parsed body) to a stable error code.
// Body flags such as `paused` and `budget_exceeded` take precedence over the
// status code so callers can branch on them without re-parsing the body.
export function codeForStatus(status: number, body: unknown = null): ApiErrorCode {
  const data = (body && typeof body === 'object' ? body : {}) as {
    paused?: unknown
    budget_exceeded?: unknown
  }
  if (data.paused === true) return 'paused'
  if (data.budget_exceeded === true) return 'budget_exceeded'
  if (status === 401) return 'unauthorized'
  if (status === 403) return 'forbidden'
  if (status === 404) return 'not_found'
  if (status === 409) return 'conflict'
  if (status === 400 || status === 422) return 'validation'
  if (status >= 500) return 'server'
  return 'unknown'
}
