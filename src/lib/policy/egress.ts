export type EgressInput = {
  url: unknown
  allowedHosts?: string[]
  dataClass?: 'P0' | 'P1' | 'P2' | string
}

export type EgressDecision = {
  allowed: boolean
  reason?: string
}

const BLOCKED_HOSTNAMES = new Set(['localhost', 'metadata.google.internal', 'metadata'])

function isPrivateIpv4(host: string): boolean {
  const parts = host.split('.')
  if (parts.length !== 4 || parts.some((part) => !/^\d{1,3}$/.test(part))) return false
  const octets = parts.map(Number)
  if (octets.some((octet) => octet > 255)) return false
  const [a, b] = octets
  return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168)
}

function isPrivateIpv6(host: string): boolean {
  const value = host.replace(/^\[|\]$/g, '').toLowerCase()
  return value === '::1' || value === '::' || value.startsWith('fc') || value.startsWith('fd') || value.startsWith('fe80:') || value.includes('::ffff:127.') || value.includes('::ffff:10.') || value.includes('::ffff:192.168.')
}

// Deterministic egress gate. P2 data never leaves the machine, only https is
// allowed, private and metadata addresses are blocked, and the host must be on
// the allowlist. An empty allowlist denies everything.
export function checkEgress({ url, allowedHosts = [], dataClass = 'P0' }: EgressInput): EgressDecision {
  if (dataClass === 'P2') return { allowed: false, reason: 'P2 data must not leave the machine.' }
  if (typeof url !== 'string' || !url.trim()) return { allowed: false, reason: 'URL is required.' }
  if (url.includes('\\') || /[\u0000-\u001f\s]/.test(url.trim())) return { allowed: false, reason: 'URL contains unsafe characters.' }

  let parsed: URL
  try {
    parsed = new URL(url.trim())
  } catch {
    return { allowed: false, reason: 'URL is not valid.' }
  }

  if (parsed.protocol !== 'https:') return { allowed: false, reason: 'Only https URLs are allowed.' }
  if (parsed.username || parsed.password) return { allowed: false, reason: 'Credentials in URLs are not allowed.' }

  const host = parsed.hostname.toLowerCase()
  if (!host) return { allowed: false, reason: 'Host is missing.' }
  if (BLOCKED_HOSTNAMES.has(host) || host.endsWith('.local') || host.endsWith('.internal')) return { allowed: false, reason: 'Local and internal hosts are blocked.' }
  if (isPrivateIpv4(host) || isPrivateIpv6(host) || host.startsWith('[')) return { allowed: false, reason: 'Private and metadata addresses are blocked.' }

  const hosts = allowedHosts.map((item) => String(item).trim().toLowerCase()).filter(Boolean)
  if (hosts.length === 0) return { allowed: false, reason: 'No egress hosts are allowed.' }
  if (!hosts.some((allowed) => host === allowed || host.endsWith(`.${allowed}`))) {
    return { allowed: false, reason: 'Host is not on the egress allowlist.' }
  }
  return { allowed: true }
}
