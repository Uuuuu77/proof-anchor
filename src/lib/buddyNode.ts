// Phase 6 Buddy Node helpers. Pure decisions for node online/offline status and
// the task queue. The daemon itself runs on John's machine.

export const NODE_OFFLINE_AFTER_MS = 60_000

export type NodeStatus = 'online' | 'offline'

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
  const allowlist = Array.isArray(input.allowlist)
    ? input.allowlist.filter((item): item is string => typeof item === 'string').map((item) => item.trim())
    : []
  if (!allowlist.includes(kind)) {
    return { status: 'queued', reason: `Task kind "${kind}" is not on the Node allowlist.` }
  }
  return { status: 'running' }
}
