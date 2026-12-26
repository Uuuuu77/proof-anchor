// Usage: node scripts/risk-tier-check.mjs file1 file2 ...
// Or: CHANGED_FILES="a.ts b.ts" node scripts/risk-tier-check.mjs
// Exits 0 when the highest tier is T0 or T1 (auto-fix allowed), 1 otherwise.
import { classifyRisk } from '../src/server/policy/risk.ts'

const files = process.argv.slice(2).length
  ? process.argv.slice(2)
  : (process.env.CHANGED_FILES ?? '').split(/\s+/).filter(Boolean)

if (files.length === 0) {
  console.log('No changed files; treating as T0.')
  process.exit(0)
}

const result = classifyRisk(files)
console.log(`Highest risk tier: ${result.tier}`)
console.log(JSON.stringify(result.files, null, 2))
process.exit(result.tier === 'T0' || result.tier === 'T1' ? 0 : 1)
