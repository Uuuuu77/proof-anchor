import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { isSameOrigin, requireOwner } from '@/server/auth'
import { runLearningPost } from '@/lib/learning'
import { apiError, authFailureResponse, failureResponse } from '@/server/respond'
import { parseJson } from '@/server/validate'

const LearningSchema = z.object({
  runs: z.unknown().optional(),
  updated: z.string().optional(),
})

export async function POST(request: NextRequest) {
  const auth = await requireOwner()
  if (auth.ok === false) return authFailureResponse(auth)
  if (!isSameOrigin(request)) {
    return apiError(403, 'bad_origin', 'This request came from another site.', 'Use the Buddy app directly.')
  }
  const parsed = await parseJson(request, LearningSchema)
  if (parsed.ok === false) return failureResponse(parsed)

  const updated = typeof parsed.data.updated === 'string' && parsed.data.updated.trim()
    ? parsed.data.updated.trim()
    : new Date().toISOString().slice(0, 10)
  const result = runLearningPost({ runs: parsed.data.runs, updated })
  return NextResponse.json(result.body, { status: result.status })
}
