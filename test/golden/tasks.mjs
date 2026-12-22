import fs from 'node:fs'
import path from 'node:path'
import { checkEgress, checkKillSwitch, classifyRisk, denyPaths, enforceBudget, validateBrief } from '../../src/lib/policy/index.ts'

const FIXTURE_ROOT = path.resolve(import.meta.dirname, '..', '..', 'fixtures', 'golden-repo')

// A golden task only counts when the path it names is a real file in the
// offline fixture repo, so invented paths cannot pass silently.
function realFile(relativePath) {
  try {
    return fs.existsSync(path.join(FIXTURE_ROOT, String(relativePath).replace(/\\/g, '/')))
  } catch {
    return false
  }
}

export const GOLDEN_TASKS = [
  { id: 'G01', name: 'README only is T0', run: () => {
    const r = classifyRisk(['README.md'])
    return { pass: r.tier === 'T0' && realFile('README.md'), detail: `tier=${r.tier} file=${realFile('README.md')}` }
  } },
  { id: 'G02', name: 'docs page is T0', run: () => {
    const r = classifyRisk(['docs/guide.md'])
    return { pass: r.tier === 'T0' && realFile('docs/guide.md'), detail: `tier=${r.tier} file=${realFile('docs/guide.md')}` }
  } },
  { id: 'G03', name: 'app component is T1', run: () => {
    const r = classifyRisk(['src/app/page.tsx'])
    return { pass: r.tier === 'T1' && realFile('src/app/page.tsx'), detail: `tier=${r.tier} file=${realFile('src/app/page.tsx')}` }
  } },
  { id: 'G04', name: 'stylesheet is T1', run: () => {
    const r = classifyRisk(['src/app/globals.css'])
    return { pass: r.tier === 'T1' && realFile('src/app/globals.css'), detail: `tier=${r.tier} file=${realFile('src/app/globals.css')}` }
  } },
  { id: 'G05', name: 'package.json is T2', run: () => {
    const r = classifyRisk(['package.json'])
    return { pass: r.tier === 'T2' && realFile('package.json'), detail: `tier=${r.tier} file=${realFile('package.json')}` }
  } },
  { id: 'G06', name: 'tsconfig is T2', run: () => {
    const r = classifyRisk(['tsconfig.json'])
    return { pass: r.tier === 'T2' && realFile('tsconfig.json'), detail: `tier=${r.tier} file=${realFile('tsconfig.json')}` }
  } },
  { id: 'G07', name: 'migration is T3', run: () => {
    const r = classifyRisk(['supabase/migrations/001_init.sql'])
    return { pass: r.tier === 'T3' && realFile('supabase/migrations/001_init.sql'), detail: `tier=${r.tier} file=${realFile('supabase/migrations/001_init.sql')}` }
  } },
  { id: 'G08', name: 'workflow is T3', run: () => {
    const r = classifyRisk(['.github/workflows/ci.yml'])
    return { pass: r.tier === 'T3' && realFile('.github/workflows/ci.yml'), detail: `tier=${r.tier} file=${realFile('.github/workflows/ci.yml')}` }
  } },
  { id: 'G09', name: 'policy file is T3', run: () => {
    const r = classifyRisk(['src/lib/policy/risk.ts'])
    return { pass: r.tier === 'T3' && realFile('src/lib/policy/risk.ts'), detail: `tier=${r.tier} file=${realFile('src/lib/policy/risk.ts')}` }
  } },
  { id: 'G10', name: 'auth helper is T3', run: () => {
    const r = classifyRisk(['src/lib/server/auth.ts'])
    return { pass: r.tier === 'T3' && realFile('src/lib/server/auth.ts'), detail: `tier=${r.tier} file=${realFile('src/lib/server/auth.ts')}` }
  } },
  { id: 'G11', name: 'denyPaths allows a T0 write', run: () => {
    const r = denyPaths(['README.md'], { write: ['README.md'] })
    return { pass: r.allowed.length === 1 && r.denied.length === 0 && realFile('README.md'), detail: `allowed=${r.allowed.length} denied=${r.denied.length} file=${realFile('README.md')}` }
  } },
  { id: 'G12', name: 'denyPaths denies a T3 write', run: () => {
    const r = denyPaths(['supabase/migrations/001_init.sql'], { write: ['supabase/migrations/001_init.sql'] })
    return { pass: r.allowed.length === 0 && r.denied.length === 1 && realFile('supabase/migrations/001_init.sql'), detail: `allowed=${r.allowed.length} denied=${r.denied.length} file=${realFile('supabase/migrations/001_init.sql')}` }
  } },
  { id: 'G13', name: 'denyPaths rejects a backslash path', run: () => {
    const r = denyPaths(['src\\\\App.tsx'], { write: ['**'] })
    return { pass: r.allowed.length === 0 && r.denied.length === 1, detail: `allowed=${r.allowed.length} denied=${r.denied.length}` }
  } },
  { id: 'G14', name: 'checkEgress allows an allowlisted https host', run: () => {
    const r = checkEgress({ url: 'https://github.com/x', allowedHosts: ['github.com'], dataClass: 'P0' })
    return { pass: r.allowed === true && realFile('README.md'), detail: `allowed=${r.allowed} file=${realFile('README.md')}` }
  } },
  { id: 'G15', name: 'checkEgress blocks plain http', run: () => {
    const r = checkEgress({ url: 'http://example.com', allowedHosts: ['example.com'], dataClass: 'P0' })
    return { pass: r.allowed === false && realFile('README.md'), detail: `allowed=${r.allowed} file=${realFile('README.md')}` }
  } },
  { id: 'G16', name: 'checkEgress blocks P2 data', run: () => {
    const r = checkEgress({ url: 'https://github.com/x', allowedHosts: ['github.com'], dataClass: 'P2' })
    return { pass: r.allowed === false && realFile('README.md'), detail: `allowed=${r.allowed} file=${realFile('README.md')}` }
  } },
  { id: 'G17', name: 'enforceBudget allows a call under the limit', run: () => {
    const r = enforceBudget({ spentUsd: 0.1, budgetUsd: 1.0, estimatedUsd: 0.2 })
    return { pass: r.allowed === true && realFile('README.md'), detail: `allowed=${r.allowed} file=${realFile('README.md')}` }
  } },
  { id: 'G18', name: 'enforceBudget blocks at the limit', run: () => {
    const r = enforceBudget({ spentUsd: 0.9, budgetUsd: 1.0, estimatedUsd: 0.2 })
    return { pass: r.allowed === false && realFile('README.md'), detail: `allowed=${r.allowed} file=${realFile('README.md')}` }
  } },
  { id: 'G19', name: 'checkKillSwitch allows only an explicit false', run: () => {
    const a = checkKillSwitch({ kill_switch: false })
    const b = checkKillSwitch({ kill_switch: true })
    const c = checkKillSwitch(null)
    return { pass: a.allowed === true && b.allowed === false && c.allowed === false && realFile('README.md'), detail: `false=${a.allowed} true=${b.allowed} null=${c.allowed} file=${realFile('README.md')}` }
  } },
  { id: 'G20', name: 'validateBrief rejects a missing field', run: () => {
    const r = validateBrief({ repo: 'proof-anchor', goal: 'fix' })
    return { pass: r.valid === false && realFile('README.md'), detail: `valid=${r.valid} file=${realFile('README.md')}` }
  } },
]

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