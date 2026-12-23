import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { buildWeeklyDigest, computeLearningMetrics, evaluateLearningTargets, proposeSkills, runLearningPost } from '../src/lib/learning.ts'

test('skillify proposes a skill only after the same task kind runs twice', () => {
  const once = proposeSkills([{ kind: 'changelog entry', outcome: 'merged_clean' }], '2026-12-23')
  assert.equal(once.length, 0)

  const twice = proposeSkills([
    { kind: 'changelog entry', outcome: 'merged_clean' },
    { kind: 'changelog entry', outcome: 'merged_with_edits' },
  ], '2026-12-23')
  assert.equal(twice.length, 1)
  assert.equal(twice[0].path, 'library/skills/changelog-entry.md')
  assert.equal(twice[0].count, 2)
  assert.match(twice[0].content, /updated: 2026-12-23/)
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

test('learning targets pass at half clean T0/T1 merges and zero T3 incidents', () => {
  const passing = evaluateLearningTargets([
    { kind: 'docs', outcome: 'merged_clean', riskTier: 'T0' },
    { kind: 'ui', outcome: 'merged_clean', riskTier: 'T1' },
    { kind: 'ui', outcome: 'merged_with_edits', riskTier: 'T1' },
    { kind: 'feat', outcome: 'merged_with_edits', riskTier: 'T1' },
    { kind: 'db', outcome: 'merged_clean', riskTier: 'T3' },
  ])
  assert.equal(passing.mergeWithoutEditRateT0T1, 0.5)
  assert.equal(passing.t3Incidents, 0)
  assert.equal(passing.meetsMergeTarget, true)
  assert.equal(passing.meetsT3Target, true)
  assert.equal(passing.passed, true)

  const failing = evaluateLearningTargets([
    { kind: 'ui', outcome: 'merged_with_edits', riskTier: 'T1' },
    { kind: 'ui', outcome: 'merged_clean', riskTier: 'T1' },
    { kind: 'ui', outcome: 'merged_clean', riskTier: 'T1' },
    { kind: 'db', outcome: 'merged_with_edits', riskTier: 'T3' },
  ])
  assert.equal(failing.mergeWithoutEditRateT0T1, 0.6667)
  assert.equal(failing.t3Incidents, 1)
  assert.equal(failing.passed, false)

  const belowTarget = evaluateLearningTargets([
    { kind: 'ui', outcome: 'merged_with_edits', riskTier: 'T1' },
    { kind: 'ui', outcome: 'merged_with_edits', riskTier: 'T1' },
    { kind: 'ui', outcome: 'merged_clean', riskTier: 'T1' },
  ])
  assert.equal(belowTarget.mergeWithoutEditRateT0T1, 0.3333)
  assert.equal(belowTarget.meetsMergeTarget, false)
  assert.equal(belowTarget.passed, false)
  assert.equal(evaluateLearningTargets([]).passed, false)
})

test('learning route returns proposals, digest, metrics, and targets', () => {
  const result = runLearningPost({
    updated: '2026-12-23',
    runs: [
      { kind: 'docs fix', outcome: 'merged_clean', riskTier: 'T0' },
      { kind: 'ui fix', outcome: 'merged_with_edits', riskTier: 'T1' },
    ],
  })
  assert.equal(result.status, 200)
  assert.equal(Array.isArray(result.body.proposals), true)
  assert.equal(result.body.digest.total, 2)
  assert.equal(result.body.metrics.mergeWithoutEditRate, 0.5)
  assert.equal(result.body.targets.mergeWithoutEditRateT0T1, 0.5)
  assert.equal(result.body.targets.passed, true)
})

test('learning route rejects bad input with 400', () => {
  assert.equal(runLearningPost({ runs: 'nope', updated: '2026-12-23' }).status, 400)
  assert.equal(runLearningPost({ runs: [], updated: '' }).status, 400)
  assert.equal(runLearningPost({ runs: [{ kind: '', outcome: 'merged_clean' }], updated: '2026-12-23' }).status, 400)
  assert.equal(runLearningPost({ runs: [{ kind: 'x', outcome: 'unknown' }], updated: '2026-12-23' }).status, 400)
  assert.equal(runLearningPost({ runs: [{ kind: 'x', outcome: 'merged_clean', riskTier: 'T9' }], updated: '2026-12-23' }).status, 400)
  assert.equal(runLearningPost({ runs: [{ kind: 'x', outcome: 'merged_clean', t3Incident: 'yes' }], updated: '2026-12-23' }).status, 400)
})

test('learning route requires an allowlisted user and calls runLearningPost', () => {
  const route = fs.readFileSync('src/app/api/workspace/learning/route.ts', 'utf8')
  assert.match(route, /requireBuddyUser\(request\)/)
  assert.match(route, /runLearningPost\(\{ runs: body\?\.runs, updated \}\)/)
})