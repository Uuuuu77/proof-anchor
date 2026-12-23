import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { GOLDEN_TASKS, runGoldenTasks } from './golden/tasks.mjs'
import { buildEvalReport } from '../src/lib/evalReport.ts'

test('eval report passes with all 20 golden tasks', () => {
  const { results } = runGoldenTasks()
  const report = buildEvalReport({ results, generatedAt: '2026-12-23T00:00:00.000Z' })
  assert.equal(report.total, 20)
  assert.equal(report.passed, 20)
  assert.equal(report.failed, 0)
  assert.equal(report.passRate, 1)
  assert.equal(report.ok, true)
  assert.deepEqual(report.failures, [])
})

test('eval report fails when one prompt is broken on purpose', () => {
  const broken = GOLDEN_TASKS.map((task) =>
    task.id === 'G01' ? { ...task, run: () => ({ pass: false, detail: 'broken on purpose' }) } : task,
  )
  const { results } = runGoldenTasks(broken)
  const report = buildEvalReport({ results, generatedAt: '2026-12-23T00:00:00.000Z', injectedFailure: 'G01' })
  assert.equal(report.ok, false)
  assert.equal(report.failed, 1)
  assert.equal(report.passed, 19)
  assert.equal(report.failures[0].id, 'G01')
  assert.equal(report.injectedFailure, 'G01')
})

test('empty results fail the gate', () => {
  const report = buildEvalReport({ results: [], generatedAt: '2026-12-23T00:00:00.000Z' })
  assert.equal(report.ok, false)
  assert.equal(report.passRate, 0)
})

test('regression gate script passes normally and fails on a broken prompt', () => {
  const ok = spawnSync(process.execPath, ['scripts/eval-report.mjs'], { encoding: 'utf8' })
  assert.equal(ok.status, 0, ok.stderr)
  assert.match(ok.stdout, /20\/20/)
  assert.match(ok.stdout, /PASSED/)

  const broken = spawnSync(process.execPath, ['scripts/eval-report.mjs', '--break', 'G01'], { encoding: 'utf8' })
  assert.equal(broken.status, 1, broken.stderr)
  assert.match(broken.stdout, /FAIL G01/)
  assert.match(broken.stdout, /FAILED/)

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'buddy-eval-'))
  const out = path.join(dir, 'report.json')
  const written = spawnSync(process.execPath, ['scripts/eval-report.mjs', '--break', 'G01', '--out', out], { encoding: 'utf8' })
  assert.equal(written.status, 1, written.stderr)
  const report = JSON.parse(fs.readFileSync(out, 'utf8'))
  assert.equal(report.ok, false)
  assert.equal(report.injectedFailure, 'G01')
  fs.rmSync(dir, { recursive: true, force: true })
})
