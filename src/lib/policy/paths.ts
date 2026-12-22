import { matchesGlob, normalizePath } from './glob.ts'
import { isProtectedPath } from './risk.ts'

export type ActionClass = 'read_repo' | 'comment' | 'open_draft_pr' | 'push_branch' | 'merge' | 'send_message' | 'spend_money'

export const ACTION_CLASSES: ActionClass[] = ['read_repo', 'comment', 'open_draft_pr', 'push_branch', 'merge', 'send_message', 'spend_money']

export type PermissionProfile = {
  read?: string[]
  write?: string[]
  deny?: string[]
}

export type DeniedPath = { path: string; reason: string }
export type PathDecision = { allowed: string[]; denied: DeniedPath[] }

function isAbsolute(path: string): boolean {
  return path.startsWith('/') || /^[A-Za-z]:/.test(path)
}

// Deterministic path gate. A Bud may only touch paths inside its own permission
// profile, and T3 paths are never writable by a Bud, whatever the profile says.
export function denyPaths(paths: string[], profile: PermissionProfile, options: { action?: ActionClass; protectedPaths?: string[] } = {}): PathDecision {
  const allowed: string[] = []
  const denied: DeniedPath[] = []
  const readOnly = options.action === 'read_repo'
  const allowlist = readOnly ? profile.read ?? [] : profile.write ?? []
  const extraProtected = options.protectedPaths ?? []

  for (const raw of paths) {
    const value = typeof raw === 'string' ? raw.trim() : ''
    if (!value) {
      denied.push({ path: String(raw), reason: 'empty path' })
      continue
    }
    if (value.includes('\0') || value.includes('\\')) {
      denied.push({ path: value, reason: 'control character or backslash in path' })
      continue
    }
    if (isAbsolute(value)) {
      denied.push({ path: value, reason: 'absolute path' })
      continue
    }
    if (value.split('/').includes('..')) {
      denied.push({ path: value, reason: 'path traversal' })
      continue
    }

    const path = normalizePath(value)

    if (!allowlist.some((glob) => matchesGlob(path, glob))) {
      denied.push({ path, reason: readOnly ? 'not in read allowlist' : 'not in write allowlist' })
      continue
    }
    if ((profile.deny ?? []).some((glob) => matchesGlob(path, glob))) {
      denied.push({ path, reason: 'denied by permission profile' })
      continue
    }
    if (extraProtected.some((glob) => matchesGlob(path, glob)) || (isProtectedPath(path) && (!readOnly || options.action === undefined))) {
      denied.push({ path, reason: 'protected path (T3)' })
      continue
    }
    allowed.push(path)
  }

  return { allowed, denied }
}
