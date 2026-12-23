import test from 'node:test'
import assert from 'node:assert/strict'
import { buildWeeklyDigest, computeLearningMetrics, proposeSkills } from '../src/lib/learning.ts'

test('skillify proposes a skill only after the same task kind runs twice', () => {
  const once = proposeSkills([{ kind: 'changelog entry', outcome: 'merged_clean' }], { updated: '2026-12-23' })
  assert.equal(once.length, 0)

  const twice = proposeSkills([
    { kind: 'changelog entry', outcome: 'merged_clean' },
    { kind: 'changelog entry', outcome: 'merged_with_edits' },
  ], { updated: '2026-12-23' })
  assert.equal(twice.length, 1)
  assert.equal(twice[0].path, 'library/skills/changelog-entry.md')
  assert.equal(twice[0].count, 2)
  assert.match(twice[0].content, /title: changelog-entry/)
  assert.match(twice[0].content, /Repeats the "changelog entry" task/)
})

test('weekly digest counts outcomes and proposes AGENTS.md changes for rework', () => {
  const digest = buildWeeklyDigest([
    { kind: 'docs fix', outcome: 'merged_clean' },
    { kind: 'ui fix', outcome: 'merged_with_edits' },
    { kind: 'ui fix', outcome: 'rejected' },
  ])
  assert.equal(digest.total, 3)
  assert.equal(digest.mergedClean, 1)
  assert.equal(digest.mergedWithEdits, 1)
  assert.equal(digest.rejected, 1)
  assert.deepEqual(digest.proposedAgentsChanges, [
    '- For "ui fix" tasks, restate the acceptance criteria and touched paths before the run.',
  ])
  assert.equal(buildWeeklyDigest([]).summary, 'No task outcomes this week.')
})

test('learning metrics compute rates and return null without data', () => {
  const metrics = computeLearningMetrics([
    { kind: 'a', outcome: 'merged_clean', costUsd: 0.2, durationMinutes: 10, nudges: 2, nudgesDismissed: 1 },
    { kind: 'b', outcome: 'merged_with_edits', costUsd: 0.4, durationMinutes: 20, nudges: 2, nudgesDismissed: 0 },
    { kind: 'c', outcome: 'rejected', nudges: 0 },
  ])
  assert.equal(metrics.mergeWithoutEditRate, 0.5)
  assert.equal(metrics.reworkRate, 0.6667)
  assert.equal(metrics.costPerMergedPrUsd, 0.3)
  assert.equal(metrics.avgTimeToPrMinutes, 15)
  assert.equal(metrics.nudgeDismissalRate, 0.25)

  assert.deepEqual(computeLearningMetrics([]), {
    mergeWithoutEditRate: null,
    reworkRate: null,
    costPerMergedPrUsd: null,
    avgTimeToPrMinutes: null,
    nudgeDismissalRate: null,
  })
})