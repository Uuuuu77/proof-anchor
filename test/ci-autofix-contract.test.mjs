import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

const riskScript = fs.readFileSync('scripts/risk-tier-check.mjs', 'utf8')
const autofixScript = fs.readFileSync('scripts/ci-autofix.mjs', 'utf8')
const autofixWorkflow = fs.readFileSync('.github/workflows/buddy-autofix.yml', 'utf8')
const ciWorkflow = fs.readFileSync('.github/workflows/ci.yml', 'utf8')

test('risk tier check gates auto-fix to T0 and T1', () => {
  assert.match(riskScript, /classifyRisk/)
  assert.match(riskScript, /result\.tier === 'T0' \|\| result\.tier === 'T1' \? 0 : 1/)
})

test('auto-fix is capped at two attempts', () => {
  assert.match(autofixScript, /MAX_ATTEMPTS = 2/)
  assert.match(autofixScript, /attempt === MAX_ATTEMPTS/)
})

test('auto-fix workflow only runs on buddy branches and gates on risk tier', () => {
  assert.match(autofixWorkflow, /startsWith\(github\.event\.workflow_run\.head_branch, 'buddy\/'\)/)
  assert.match(autofixWorkflow, /node scripts\/risk-tier-check\.mjs/)
  assert.match(autofixWorkflow, /node scripts\/ci-autofix\.mjs/)
})

test('ci workflow runs tests and build', () => {
  assert.match(ciWorkflow, /npm test/)
  assert.match(ciWorkflow, /npm run build/)
})