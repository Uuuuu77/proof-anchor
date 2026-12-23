// Phase 6 Buddy Node helpers. Pure decisions and database-free route handlers
// for node online/offline status and the task queue.

export const NODE_OFFLINE_AFTER_MS = 60_000

export type NodeStatus = 'online' | 'offline'

export type NodeSummary = {
  id: string
  name: string
  allowlist: string[]
  lastSeenAt: unknown
  status: NodeStatus
}

// A node is online only while its last heartbeat is fresh. Bad input fails to offline.
export function nodeStatus(input: { lastSeenAt: unknown; now: unknown; offlineAfterMs?: number }): NodeStatus {
  const offlineAfterMs = input.offlineAfterMs ?? NODE_OFFLINE_AFTER_MS
  const seen = typeof input.lastSeenAt === 'number'
    ? input.lastSeenAt
    : typeof input.lastSeenAt === 'string'
      ? Date.parse(input.lastSeenAt)
      : Number.NaN
  const now = typeof input.now === 'number'
    ? input.now
    : typeof input.now === 'string'
      ? Date.parse(input.now)
      : Number.NaN
  if (!Number.isFinite(seen) || !Number.isFinite(now) || !(offlineAfterMs > 0)) return 'offline'
  if (now < seen) return 'offline'
  return now - seen <= offlineAfterMs ? 'online' : 'offline'
}

export type QueueDecision = {
  status: 'running' | 'queued'
  reason?: string
}

// A task runs only when a node is online and the task kind is on its allowlist.
// Otherwise the task stays queued with a clear reason.
export function queueDecision(input: { nodeStatus: NodeStatus; allowlist: unknown; taskKind: unknown }): QueueDecision {
  const kind = typeof input.taskKind === 'string' ? input.taskKind.trim() : ''
  if (!kind) return { status: 'queued', reason: 'Task kind is missing.' }
  if (input.nodeStatus !== 'online') {
    return { status: 'queued', reason: 'Buddy Node is offline. The task stays queued until the node reconnects.' }
  }
  const allowlist = cleanAllowlist(input.allowlist)
  if (!allowlist.includes(kind)) {
    return { status: 'queued', reason: `Task kind "${kind}" is not on the Node allowlist.` }
  }
  return { status: 'running' }
}

function cleanAllowlist(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string' && item.trim().length > 0).map((item) => item.trim())
    : []
}

function toNodeSummary(row: unknown, now: number): NodeSummary | null {
  if (!row || typeof row !== 'object') return null
  const record = row as Record<string, unknown>
  return {
    id: typeof record.id === 'string' ? record.id : '',
    name: typeof record.name === 'string' && record.name.trim() ? record.name.trim() : 'home',
    allowlist: cleanAllowlist(record.allowlist),
    lastSeenAt: record.last_seen_at ?? null,
    status: nodeStatus({ lastSeenAt: record.last_seen_at, now }),
  }
}

export function buildNodesPayload(rows: unknown, now: number): { status: NodeStatus; nodes: NodeSummary[] } {
  const list = Array.isArray(rows) ? rows : []
  const nodes = list
    .map((row) => toNodeSummary(row, now))
    .filter((node): node is NodeSummary => node !== null)
  return { status: nodes.some((node) => node.status === 'online') ? 'online' : 'offline', nodes }
}

// Database-free handler for GET /api/workspace/nodes. A failed query (including a
// missing buddy_nodes table) reports offline with 503, never a 500.
export async function runNodesGet(input: {
  load: () => Promise<unknown>
  now: number
}): Promise<{ status: 200 | 503; body: { status: NodeStatus; nodes: NodeSummary[] } }> {
  try {
    const rows = await input.load()
    return { status: 200, body: buildNodesPayload(rows, input.now) }
  } catch {
    return { status: 503, body: { status: 'offline', nodes: [] } }
  }
}

export function parseNodeHeartbeat(body: unknown): { name: string; allowlist: string[] } {
  const record = body && typeof body === 'object' ? (body as Record<string, unknown>) : {}
  const name = typeof record.name === 'string' && record.name.trim() ? record.name.trim().slice(0, 80) : 'home'
  return { name, allowlist: cleanAllowlist(record.allowlist) }
}

// Database-free handler for POST /api/workspace/nodes (node heartbeat).
export async function runNodesPost(input: {
  body: unknown
  now: number
  persist: (heartbeat: { name: string; allowlist: string[] }) => Promise<unknown>
}): Promise<{ status: 200 | 500; body: Record<string, unknown> }> {
  const heartbeat = parseNodeHeartbeat(input.body)
  let row: unknown = null
  try {
    row = await input.persist(heartbeat)
  } catch {
    row = null
  }
  const node = toNodeSummary(row, input.now)
  if (!node) return { status: 500, body: { error: 'Node heartbeat could not be saved.' } }
  return { status: 200, body: { ...node } }
}
