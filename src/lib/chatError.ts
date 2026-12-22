export type ChatErrorBody = { error?: unknown; paused?: unknown; budget_exceeded?: unknown }

const PAUSED_FALLBACK = 'Buddy is paused. Turn off the kill switch in Settings to resume.'
const BUDGET_FALLBACK = 'Daily model budget reached. Buddy resumes after the daily reset.'

// Turns a failed /api/buddy/chat response into the text shown in the chat thread.
export function chatErrorMessage(status: number, body: unknown): string {
  const data = (body && typeof body === 'object' ? body : {}) as ChatErrorBody
  const server = typeof data.error === 'string' ? data.error.trim() : ''
  if (data.paused === true || status === 503) return server || PAUSED_FALLBACK
  if (data.budget_exceeded === true || status === 429) return server || BUDGET_FALLBACK
  return `Unable to reach Buddy right now. ${server || 'Buddy could not answer.'}`
}
