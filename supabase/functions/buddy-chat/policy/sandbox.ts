import { enforceBudget } from './budget.ts'
import { checkEgress } from './egress.ts'

// Phase 6 sandbox policy. Pure decisions only; the provider sandbox and the
// Buddy-owned credential proxy call these checks before any network action.

export const SANDBOX_PROVIDER = 'vercel-sandbox'

// Egress allowlist: git host, package registries, and the Bud's provider endpoints.
export const SANDBOX_EGRESS_HOSTS = [
  'github.com',
  'api.github.com',
  'codeload.github.com',
  'registry.npmjs.org',
  'registry.yarnpkg.com',
  'pypi.org',
  'files.pythonhosted.org',
  'api.groq.com',
  'generativelanguage.googleapis.com',
]

const PROVIDER_HOSTS: Record<string, string> = {
  groq: 'api.groq.com',
  google: 'generativelanguage.googleapis.com',
}

const PROVIDER_HEADERS: Record<string, string> = {
  groq: 'Authorization',
  google: 'x-goog-api-key',
}

// Only these variables may enter a sandbox. Keys, tokens, database URLs and
// provider secrets are dropped by construction.
const SANDBOX_ENV_ALLOWLIST = [
  'PATH',
  'HOME',
  'LANG',
  'LC_ALL',
  'TZ',
  'CI',
  'NODE_ENV',
  'BUDDY_TASK_ID',
  'BUDDY_WORKDIR',
  'BUDDY_SANDBOX',
] as const

export const CONTROL_PLANE_ONLY_ACTIONS = ['push_branch', 'open_draft_pr'] as const

// Build the sandbox environment from an allowlist. A provider key in the host
// environment never reaches the sandbox.
export function buildSandboxEnv(source: Record<string, string | undefined>): Record<string, string> {
  const env: Record<string, string> = {}
  for (const key of SANDBOX_ENV_ALLOWLIST) {
    const value = source?.[key]
    if (typeof value === 'string') env[key] = value
  }
  return env
}

export type BrokerInput = {
  provider: unknown
  url: unknown
  dataClass?: string
  spentUsd: number
  budgetUsd: number
  estimatedUsd?: number
}

export type BrokerDecision = {
  allowed: boolean
  injectHeader?: string
  reason?: string
}

// Credential broker: the sandbox calls a Buddy-owned proxy. The proxy checks the
// provider, host, data class and daily budget, then injects the key. The key
// never enters the sandbox.
export function checkProviderBroker(input: BrokerInput): BrokerDecision {
  const provider = typeof input.provider === 'string' ? input.provider.trim().toLowerCase() : ''
  const host = PROVIDER_HOSTS[provider]
  if (!host) return { allowed: false, reason: 'Unknown provider.' }
  if (input.dataClass === 'P2') return { allowed: false, reason: 'P2 data must not go to a cloud provider.' }

  const egress = checkEgress({ url: input.url, allowedHosts: [host], dataClass: input.dataClass })
  if (!egress.allowed) return { allowed: false, reason: egress.reason }

  let parsed: URL
  try {
    parsed = new URL(String(input.url).trim())
  } catch {
    return { allowed: false, reason: 'URL is not valid.' }
  }
  if (parsed.hostname.toLowerCase() !== host) {
    return { allowed: false, reason: 'Host is not the provider endpoint.' }
  }

  const budget = enforceBudget({
    spentUsd: input.spentUsd,
    budgetUsd: input.budgetUsd,
    estimatedUsd: input.estimatedUsd,
  })
  if (!budget.allowed) return { allowed: false, reason: budget.reason }

  return { allowed: true, injectHeader: PROVIDER_HEADERS[provider] }
}

export type PromptRouteDecision = {
  allowed: boolean
  route: 'cloud' | 'local' | 'blocked'
  reason?: string
}

// P2 data may only go to a local model (Ollama). A cloud route is blocked before
// any prompt payload is built.
export function routePrompt(input: { dataClass?: string; location?: string }): PromptRouteDecision {
  const dataClass = typeof input.dataClass === 'string' ? input.dataClass.trim() : ''
  const location = typeof input.location === 'string' ? input.location.trim().toLowerCase() : ''
  if (location !== 'local' && location !== 'cloud') {
    return { allowed: false, route: 'blocked', reason: 'Model location must be local or cloud.' }
  }
  if (dataClass !== 'P0' && dataClass !== 'P1' && dataClass !== 'P2') {
    return { allowed: false, route: 'blocked', reason: 'Unknown data class.' }
  }
  if (dataClass === 'P2') {
    if (location === 'local') return { allowed: true, route: 'local' }
    return { allowed: false, route: 'blocked', reason: 'P2 data must not go to a cloud model.' }
  }
  return { allowed: true, route: location === 'local' ? 'local' : 'cloud' }
}

// The sandbox never pushes or opens a PR. Those steps run in the control plane
// after policy runs on the returned patch.
export function sandboxCanPerform(action: unknown): boolean {
  const name = typeof action === 'string' ? action.trim() : ''
  return !(CONTROL_PLANE_ONLY_ACTIONS as readonly string[]).includes(name)
}

export function planControlPlanePush(input: { changedPaths: unknown; policyPassed: unknown }): { allowed: boolean; reason?: string } {
  if (typeof input.policyPassed !== 'boolean') {
    return { allowed: false, reason: 'Policy must run on the returned patch before push.' }
  }
  if (!input.policyPassed) {
    return { allowed: false, reason: 'Policy did not pass on the returned patch.' }
  }
  const paths = Array.isArray(input.changedPaths)
    ? input.changedPaths.filter((item) => typeof item === 'string' && item.trim().length > 0)
    : []
  if (paths.length === 0) return { allowed: false, reason: 'No changed paths to push.' }
  return { allowed: true }
}

export function sandboxRunPlan() {
  return {
    provider: SANDBOX_PROVIDER,
    egressHosts: [...SANDBOX_EGRESS_HOSTS],
    envAllowlist: [...SANDBOX_ENV_ALLOWLIST],
    credentialBroker: 'buddy-proxy',
    pushFromSandbox: false,
  }
}
