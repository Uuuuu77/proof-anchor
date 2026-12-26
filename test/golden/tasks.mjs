import fs from 'node:fs'
import path from 'node:path'
import { checkEgress, checkKillSwitch, classifyRisk, denyPaths, enforceBudget, validateBrief } from '../../src/server/policy/index.ts'

const FIXTURE_ROOT = path.resolve(import.meta.dirname, '..', '..', 'fixtures', 'golden-repo')

function realFile(relativePath) {
  try {
    return fs.existsSync(path.join(FIXTURE_ROOT, String(relativePath).replace(/\\/g, '/')))
  } catch {
    return false
  }
}

// Risk-tier coverage: each entry maps a real fixture file to its expected tier.
const RISK_CASES = [
  { id: 'G01', name: 'README only is T0', path: 'README.md', tier: 'T0' },
  { id: 'G02', name: 'docs page is T0', path: 'docs/guide.md', tier: 'T0' },
  { id: 'G03', name: 'app component is T1', path: 'src/app/page.tsx', tier: 'T1' },
  { id: 'G04', name: 'stylesheet is T1', path: 'src/app/globals.css', tier: 'T1' },
  { id: 'G05', name: 'package.json is T2', path: 'package.json', tier: 'T2' },
  { id: 'G06', name: 'tsconfig is T2', path: 'tsconfig.json', tier: 'T2' },
  { id: 'G07', name: 'migration is T3', path: 'supabase/migrations/001_init.sql', tier: 'T3' },
  { id: 'G08', name: 'workflow is T3', path: '.github/workflows/ci.yml', tier: 'T3' },
  { id: 'G09', name: 'policy file is T3', path: 'src/lib/policy/risk.ts', tier: 'T3' },
  { id: 'G10', name: 'auth helper is T3', path: 'src/lib/server/auth.ts', tier: 'T3' },
]

const riskTasks = RISK_CASES.map((entry) => ({
  id: entry.id,
  name: entry.name,
  run: () => {
    const result = classifyRisk([entry.path])
    const fileOk = realFile(entry.path)
    return { pass: result.tier === entry.tier && fileOk, detail: `tier=${result.tier} file=${fileOk}` }
  },
}))

const pathTasks = [
  { id: 'G11', name: 'denyPaths allows a T0 write', run: () => {
    const result = denyPaths(['README.md'], { write: ['README.md'] })
    return { pass: result.allowed.length === 1 && result.denied.length === 0 && realFile('README.md'), detail: `allowed=${result.allowed.length} denied=${result.denied.length}` }
  } },
  { id: 'G12', name: 'denyPaths denies a T3 write', run: () => {
    const result = denyPaths(['supabase/migrations/001_init.sql'], { write: ['supabase/migrations/001_init.sql'] })
    return { pass: result.allowed.length === 0 && result.denied.length === 1 && realFile('supabase/migrations/001_init.sql'), detail: `allowed=${result.allowed.length} denied=${result.denied.length}` }
  } },
  { id: 'G13', name: 'denyPaths rejects a backslash path', run: () => {
    const result = denyPaths(['src\\\\App.tsx'], { write: ['**'] })
    return { pass: result.allowed.length === 0 && result.denied.length === 1, detail: `allowed=${result.allowed.length} denied=${result.denied.length}` }
  } },
]

const egressTasks = [
  { id: 'G14', name: 'checkEgress allows an allowlisted https host', run: () => {
    const result = checkEgress({ url: 'https://github.com/x', allowedHosts: ['github.com'], dataClass: 'P0' })
    return { pass: result.allowed === true, detail: `allowed=${result.allowed}` }
  } },
  { id: 'G15', name: 'checkEgress blocks plain http', run: () => {
    const result = checkEgress({ url: 'http://example.com', allowedHosts: ['example.com'], dataClass: 'P0' })
    return { pass: result.allowed === false, detail: `allowed=${result.allowed}` }
  } },
  { id: 'G16', name: 'checkEgress blocks P2 data', run: () => {
    const result = checkEgress({ url: 'https://github.com/x', allowedHosts: ['github.com'], dataClass: 'P2' })
    return { pass: result.allowed === false, detail: `allowed=${result.allowed}` }
  } },
]

const budgetTasks = [
  { id: 'G17', name: 'enforceBudget allows a call under the limit', run: () => {
    const result = enforceBudget({ spentUsd: 0.1, budgetUsd: 1.0, estimatedUsd: 0.2 })
    return { pass: result.allowed === true, detail: `allowed=${result.allowed}` }
  } },
  { id: 'G18', name: 'enforceBudget blocks at the limit', run: () => {
    const result = enforceBudget({ spentUsd: 0.9, budgetUsd: 1.0, estimatedUsd: 0.2 })
    return { pass: result.allowed === false, detail: `allowed=${result.allowed}` }
  } },
]

const otherTasks = [
  { id: 'G19', name: 'checkKillSwitch allows only an explicit false', run: () => {
    const a = checkKillSwitch({ kill_switch: false })
    const b = checkKillSwitch({ kill_switch: true })
    const c = checkKillSwitch(null)
    return { pass: a.allowed === true && b.allowed === false && c.allowed === false, detail: `false=${a.allowed} true=${b.allowed} null=${c.allowed}` }
  } },
  { id: 'G20', name: 'validateBrief rejects a missing field', run: () => {
    const result = validateBrief({ repo: 'proof-anchor', goal: 'fix' })
    return { pass: result.valid === false, detail: `valid=${result.valid}` }
  } },
]

export const GOLDEN_TASKS = [...riskTasks, ...pathTasks, ...egressTasks, ...budgetTasks, ...otherTasks]

export function runGoldenTasks(tasks = GOLDEN_TASKS) {
  const results = tasks.map((task) => {
    try {
      const r = task.run()
      return { id: task.id, name: task.name, pass: r.pass === true, detail: r.detail ?? '' }
    } catch (error) {
      return { id: task.id, name: task.name, pass: false, detail: `threw: ${error.message}` }
    }
  })
  const passed = results.filter((r) => r.pass).length
  return { total: results.length, passed, failed: results.length - passed, results }
}