import { ApiError, codeForStatus } from './apiError.ts'

export type ApiFetchOptions = RequestInit & { token?: string | null }

// Small fetch wrapper for the Buddy client. It attaches the Bearer token when
// one is supplied, parses JSON safely, and throws a typed ApiError on any
// non-2xx response or network failure. Callers branch on err.code, never on
// raw status numbers.
export async function apiFetch<T = unknown>(path: string, options: ApiFetchOptions = {}): Promise<T> {
  const { token, headers, ...rest } = options

  let response: Response
  try {
    response = await fetch(path, {
      ...rest,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(headers as Record<string, string> | undefined),
      },
    })
  } catch {
    throw new ApiError('Network request failed.', 0, 'network', null)
  }

  const text = await response.text()
  let body: unknown = null
  if (text) {
    try {
      body = JSON.parse(text)
    } catch {
      body = text
    }
  }

  if (!response.ok) {
    const data = (body && typeof body === 'object' ? body : {}) as { error?: unknown }
    const message = typeof data.error === 'string' && data.error.trim() ? data.error.trim() : `Request failed (${response.status}).`
    throw new ApiError(message, response.status, codeForStatus(response.status, body), body)
  }

  return body as T
}
