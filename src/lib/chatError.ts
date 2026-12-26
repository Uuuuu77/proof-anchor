type FailureBody = {
  error?: unknown
  code?: unknown
  nextStep?: unknown
  paused?: unknown
  budget_exceeded?: unknown
}

function defaultMessage(status: number, code: string): string {
  switch (code) {
    case 'paused': return 'Buddy is paused.'
    case 'budget': return 'Daily model budget reached.'
    case 'signed_out': return 'You are signed out.'
    case 'not_authorized': return 'This account is not on the Buddy workspace member list.'
    case 'provider_down': return 'The model provider is down.'
    case 'database_down': return 'Buddy cannot reach its database right now.'
    case 'rate_limited': return 'Too many requests.'
    case 'provider_not_allowed': return 'No model provider is allowed.'
    case 'network': return 'Buddy could not be reached.'
    default:
      if (status === 401) return 'You are signed out.'
      if (status === 429) return 'Too many requests.'
      if (status >= 500) return 'Buddy cannot answer right now.'
      return 'Buddy could not answer.'
  }
}

function defaultNextStep(status: number, code: string): string {
  switch (code) {
    case 'paused': return 'Turn off the kill switch in settings to resume.'
    case 'budget': return 'Buddy resumes after the daily reset.'
    case 'signed_out': return 'Sign in with Google again.'
    case 'not_authorized': return 'Sign out and sign in with the approved Google account.'
    case 'provider_down': return 'Try again in a few minutes, or press Retry.'
    case 'database_down': return 'Try again in a moment.'
    case 'rate_limited': return 'Wait a minute and try again.'
    case 'provider_not_allowed': return 'Enable a provider for the coding Bud.'
    case 'bad_origin': return 'Use the Buddy app directly.'
    case 'network': return 'Check your connection and try again.'
    default:
      if (status === 401) return 'Sign in with Google again.'
      if (status >= 500) return 'Try again in a moment.'
      return 'Try again.'
  }
}

// Turns a failed /api/chat JSON response or SSE error event into the text
// shown in the chat thread: the real error plus the next step.
export function chatErrorMessage(status: number, body: unknown): string {
  const data = (body && typeof body === 'object' ? body : {}) as FailureBody
  const rawCode = typeof data.code === 'string' ? data.code.trim() : ''
  const code = data.paused === true ? 'paused' : data.budget_exceeded === true ? 'budget' : rawCode
  const server = typeof data.error === 'string' ? data.error.trim() : ''
  const next = typeof data.nextStep === 'string' ? data.nextStep.trim() : ''

  const message = server || defaultMessage(status, code)
  const hint = next || defaultNextStep(status, code)
  if (!hint) return message
  if (message.toLowerCase().includes(hint.toLowerCase().replace(/\.$/, ''))) return message
  return `${message} ${hint}`
}
