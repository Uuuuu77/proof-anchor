// Phase 5 offline learning helpers: skillify, weekly digest, and metrics.
// Pure functions only. PR creation stays a reviewed step (T3 paths).

export type TaskOutcome = 'merged_clean' | 'merged_with_edits' | 'rejected'

export type TaskRun = {
  id?: string
  kind: string
  outcome: TaskOutcome
  editSize?: number
  costUsd?: number
  durationMinutes?: number
  nudges?: number
  nudgesDismissed?: number
}

export type SkillProposal = {
  kind: string
  count: number
  path: string
  content: string
}

function slugify(value: string): string {
  return value.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'task'
}

const round = (value: number) => Math.round(value * 10000) / 10000

// Skillify: when the same task kind has run at least twice, propose a skill file.
export function proposeSkills(runs: TaskRun[], options: { updated?: string } = {}): SkillProposal[] {
  const list = Array.isArray(runs) ? runs : []
  const updated = options.updated ?? new Date().toISOString().slice(0, 10)
  const counts = new Map<string, number>()
  for (const run of list) {
    const kind = typeof run?.kind === 'string' ? run.kind.trim() : ''
    if (!kind) continue
    counts.set(kind, (counts.get(kind) ?? 0) + 1)
  }
  const proposals: SkillProposal[] = []
  for (const [kind, count] of counts) {
    if (count < 2) continue
    const slug = slugify(kind)
    proposals.push({
      kind,
      count,
      path: `library/skills/${slug}.md`,
      content: [
        '---',
        `title: ${slug}`,
        `updated: ${updated}`,
        '---',
        '',
        '# What this does',
        '',
        `Repeats the "${kind}" task that John has run ${count} times.`,
        '',
        '# Reads',
        '',
        '- The project context for the named project',
        '',
        '# Produces',
        '',
        'A short, grounded result for the task.',
        '',
        '# Done looks like',
        '',
        'Every claim traces to a source in the project context.',
        '',
      ].join('\n'),
    })
  }
  return proposals.sort((a, b) => a.path.localeCompare(b.path))
}

export type LearningDigest = {
  total: number
  mergedClean: number
  mergedWithEdits: number
  rejected: number
  summary: string
  proposedAgentsChanges: string[]
}

// Weekly digest: what merged clean, what needed edits, and proposed AGENTS.md lines.
export function buildWeeklyDigest(runs: TaskRun[]): LearningDigest {
  const list = Array.isArray(runs) ? runs : []
  const mergedClean = list.filter((run) => run.outcome === 'merged_clean').length
  const mergedWithEdits = list.filter((run) => run.outcome === 'merged_with_edits').length
  const rejected = list.filter((run) => run.outcome === 'rejected').length
  const total = list.length
  const summary = total === 0
    ? 'No task outcomes this week.'
    : `${total} task outcome(s): ${mergedClean} merged clean, ${mergedWithEdits} merged with edits, ${rejected} rejected.`

  const reworkedKinds = [...new Set(
    list
      .filter((run) => run.outcome !== 'merged_clean' && typeof run.kind === 'string' && run.kind.trim())
      .map((run) => run.kind.trim()),
  )].sort()
  const proposedAgentsChanges = reworkedKinds.map(
    (kind) => `- For "${kind}" tasks, restate the acceptance criteria and touched paths before the run.`,
  )

  return { total, mergedClean, mergedWithEdits, rejected, summary, proposedAgentsChanges }
}

export type LearningMetrics = {
  mergeWithoutEditRate: number | null
  reworkRate: number | null
  costPerMergedPrUsd: number | null
  avgTimeToPrMinutes: number | null
  nudgeDismissalRate: number | null
}

// Tracked metrics. Rates are null when there is no data, never NaN.
export function computeLearningMetrics(runs: TaskRun[]): LearningMetrics {
  const list = Array.isArray(runs) ? runs : []
  const merged = list.filter((run) => run.outcome === 'merged_clean' || run.outcome === 'merged_with_edits')
  const mergedClean = merged.filter((run) => run.outcome === 'merged_clean').length
  const reworked = list.filter((run) => run.outcome !== 'merged_clean').length
  const total = list.length

  const mergedCost = merged.reduce((sum, run) => sum + (typeof run.costUsd === 'number' && Number.isFinite(run.costUsd) && run.costUsd > 0 ? run.costUsd : 0), 0)
  const durations = list
    .map((run) => run.durationMinutes)
    .filter((value): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0)
  const totalDuration = durations.reduce((sum, value) => sum + value, 0)

  const nudges = list.reduce((sum, run) => sum + (typeof run.nudges === 'number' && run.nudges > 0 ? run.nudges : 0), 0)
  const dismissed = list.reduce((sum, run) => sum + (typeof run.nudgesDismissed === 'number' && run.nudgesDismissed > 0 ? run.nudgesDismissed : 0), 0)

  return {
    mergeWithoutEditRate: merged.length ? round(mergedClean / merged.length) : null,
    reworkRate: total ? round(reworked / total) : null,
    costPerMergedPrUsd: merged.length ? round(mergedCost / merged.length) : null,
    avgTimeToPrMinutes: durations.length ? round(totalDuration / durations.length) : null,
    nudgeDismissalRate: nudges > 0 ? round(dismissed / nudges) : null,
  }
}