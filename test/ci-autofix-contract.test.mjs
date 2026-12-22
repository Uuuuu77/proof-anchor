import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

const riskScript = fs.readFileSync('scripts/risk-tier-check.mjs', 'utf8')

test('risk tier check gates auto-fix to T0 and T1', () => {
  assert.match(riskScript, /classifyRisk/)
  assert.match(riskScript, /result\.tier === 'T0' \|\| result\.tier === 'T1' \? 0 : 1/)
})