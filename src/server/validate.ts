import { z } from 'zod'

export const MAX_JSON_BYTES = 32 * 1024

export type ParseFailure = {
  ok: false
  status: number
  code: string
  error: string
  nextStep: string
}

export type ParseResult<T> = { ok: true; data: T } | ParseFailure

function tooLarge(): ParseFailure {
  return {
    ok: false,
    status: 413,
    code: 'too_large',
    error: 'Request body is too large.',
    nextStep: 'Send a smaller request.',
  }
}

function badJson(): ParseFailure {
  return {
    ok: false,
    status: 400,
    code: 'bad_request',
    error: 'Request body must be valid JSON.',
    nextStep: 'Check the request and try again.',
  }
}

export async function parseJson<T>(
  request: Request,
  schema: z.ZodType<T>,
  maxBytes = MAX_JSON_BYTES,
): Promise<ParseResult<T>> {
  const declared = Number(request.headers.get('content-length') ?? '0')
  if (Number.isFinite(declared) && declared > maxBytes) return tooLarge()

  let raw: string
  try {
    raw = await request.text()
  } catch {
    return badJson()
  }
  if (raw.length > maxBytes) return tooLarge()

  let value: unknown
  try {
    value = JSON.parse(raw)
  } catch {
    return badJson()
  }

  const parsed = schema.safeParse(value)
  if (!parsed.success) {
    const issue = parsed.error.issues[0]
    const path = issue?.path?.length ? `${issue.path.join('.')}: ` : ''
    return {
      ok: false,
      status: 400,
      code: 'bad_request',
      error: `${path}${issue?.message ?? 'Invalid request.'}`.slice(0, 300),
      nextStep: 'Fix the request and try again.',
    }
  }
  return { ok: true, data: parsed.data }
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_PATTERN.test(value)
}

export const uuidSchema = z.string().regex(UUID_PATTERN, 'Must be a valid UUID.')
