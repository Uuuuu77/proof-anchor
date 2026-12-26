import test from 'node:test'
import assert from 'node:assert/strict'
import { calculateTokenCostUsd, checkEgress, checkKillSwitch, classifyRisk, denyPaths, enforceBudget, validateBrief } from '../src/server/policy/index.ts'
import { parseBudFile, validateBud, loadBuds, REQUIRED_FIELDS } from '../scripts/seed-buds.mjs'
import fs from 'node:fs'

// Table test: changed file list -> risk tier.
const riskCases = [
  { name: 'empty list cannot prove T0', files: [], tier: 'T1' },
  { name: 'README', files: ['README.md'], tier: 'T0' },
  { name: 'AGENTS.md', files: ['AGENTS.md'], tier: 'T0' },
  { name: 'docs page', files: ['docs/guide.md'], tier: 'T0' },
  { name: 'library project note', files: ['library/projects/coinbyte.md'], tier: 'T0' },
  { name: 'root test file', files: ['test/policy.test.mjs'], tier: 'T0' },
  { name: 'colocated test file', files: ['src/components/__tests__/Button.test.tsx'], tier: 'T0' },
  { name: 'app component', files: ['src/App.tsx'], tier: 'T1' },
  { name: 'assistant panel', files: ['src/components/AssistantPanel.tsx'], tier: 'T1' },
  { name: 'page route', files: ['src/app/page.tsx'], tier: 'T1' },
  { name: 'public asset', files: ['public/favicon.svg'], tier: 'T1' },
  { name: 'stylesheet', files: ['src/App.css'], tier: 'T1' },
  { name: 'leading ./ is normalized', files: ['./src/App.tsx'], tier: 'T1' },
  { name: 'package.json', files: ['package.json'], tier: 'T2' },
  { name: 'package-lock.json', files: ['package-lock.json'], tier: 'T2' },
  { name: 'bun lockfile', files: ['bun.lock'], tier: 'T2' },
  { name: 'tsconfig', files: ['tsconfig.json'], tier: 'T2' },
  { name: 'tailwind config', files: ['tailwind.config.ts'], tier: 'T2' },
  { name: 'api contract', files: ['src/app/api/buddy/chat/route.ts'], tier: 'T2' },
  { name: 'server route helper', files: ['src/lib/server/runner.ts'], tier: 'T2' },
  { name: 'seed script', files: ['scripts/seed-buds.mjs'], tier: 'T2' },
  { name: 'highest tier wins', files: ['package.json', 'src/App.tsx'], tier: 'T2' },
  { name: 'docs plus app code is T1', files: ['README.md', 'src/App.tsx'], tier: 'T1' },
  { name: 'docs plus lockfile plus app is T2', files: ['README.md', 'package-lock.json', 'src/App.tsx'], tier: 'T2' },
  { name: 'migration', files: ['supabase/migrations/20261222120000_buddy_v7_phase1_foundations.sql'], tier: 'T3' },
  { name: 'env example', files: ['.env.example'], tier: 'T3' },
  { name: 'workflow file', files: ['.github/workflows/buddy-code.yml'], tier: 'T3' },
  { name: 'policy file', files: ['src/lib/policy/risk.ts'], tier: 'T3' },
  { name: 'bud file', files: ['buds/coding/BUD.md'], tier: 'T3' },
  { name: 'policy README is still T3', files: ['src/lib/policy/README.md'], tier: 'T3' },
  { name: 'soul doc', files: ['library/soul.md'], tier: 'T3' },
  { name: 'goals doc', files: ['library/goals.md'], tier: 'T3' },
  { name: 'auth helper', files: ['src/lib/server/auth.ts'], tier: 'T3' },
  { name: 'proxy', files: ['src/proxy.ts'], tier: 'T3' },
  { name: 'vercel config', files: ['vercel.json'], tier: 'T3' },
  { name: 'next config', files: ['next.config.ts'], tier: 'T3' },
  { name: 'supabase config', files: ['supabase/config.toml'], tier: 'T3' },
  { name: 'edge gateway', files: ['supabase/functions/buddy-chat/index.ts'], tier: 'T3' },
  { name: 'settings route', files: ['src/app/api/workspace/settings/route.ts'], tier: 'T3' },
  { name: 'payment handler', files: ['src/lib/payments/x402.ts'], tier: 'T3' },
  { name: 'bud file beats test file', files: ['test/foo.test.mjs', 'buds/coding/BUD.md'], tier: 'T3' },
]

test('classifyRisk has at least 30 table cases', () => {
  assert.ok(riskCases.length >= 30, `expected at least 30 cases, got ${riskCases.length}`)
})

for (const { name, files, tier } of riskCases) {
  test(`classifyRisk: ${name} -> ${tier}`, () => {
    assert.equal(classifyRisk(files).tier, tier)
  })
}

test('classifyRisk reports the highest-tier file first in its file list', () => {
  const result = classifyRisk(['README.md', 'src/App.tsx', '.env'])
  assert.equal(result.tier, 'T3')
  const env = result.files.find((file) => file.path === '.env')
  assert.equal(env?.rule, 'secrets-and-env')
})

test('classifyRisk ignores blank entries', () => {
  assert.equal(classifyRisk(['', '  ']).tier, 'T1')
  assert.equal(classifyRisk(['README.md', '']).tier, 'T0')
})

const profile = { read: ['**'], write: ['src/**', 'docs/**', 'lib/**'], deny: ['src/lib/policy/**'] }

test('denyPaths allows writes inside the allowlist and denies the rest', () => {
  const result = denyPaths(['src/App.tsx', 'supabase/migrations/x.sql', 'package.json', '../escape.txt', '/etc/passwd', 'src/../secret.ts', '', 'docs/a.md'], profile, { action: 'push_branch' })
  assert.deepEqual(result.allowed, ['src/App.tsx', 'docs/a.md'])
  const reasons = Object.fromEntries(result.denied.map((item) => [item.path, item.reason]))
  assert.equal(reasons['package.json'], 'not in write allowlist')
  assert.equal(reasons['../escape.txt'], 'path traversal')
  assert.equal(reasons['/etc/passwd'], 'absolute path')
  assert.equal(reasons['src/../secret.ts'], 'path traversal')
})

test('denyPaths never lets a Bud write a T3 path even when the allowlist is broad', () => {
  const broad = { read: ['**'], write: ['**'] }
  const result = denyPaths(['src/lib/policy/risk.ts', '.github/workflows/ci.yml', 'supabase/functions/buddy-chat/index.ts', 'src/App.tsx'], broad, { action: 'open_draft_pr' })
  assert.deepEqual(result.allowed, ['src/App.tsx'])
  assert.equal(result.denied.length, 3)
  assert.ok(result.denied.every((item) => item.reason === 'protected path (T3)'))
})

test('denyPaths uses the deny list and read mode', () => {
  assert.deepEqual(denyPaths(['src/lib/policy/risk.ts'], { read: ['**'] }, { action: 'read_repo' }).allowed, ['src/lib/policy/risk.ts'])
  const denyList = denyPaths(['src/lib/policy/risk.ts', 'src/App.tsx'], profile, { action: 'read_repo' })
  assert.deepEqual(denyList.allowed, ['src/App.tsx'])
  assert.equal(denyList.denied[0].reason, 'denied by permission profile')
  const denied = denyPaths(['src/lib/policy/risk.ts'], profile, { action: 'push_branch' })
  assert.equal(denied.allowed.length, 0)
  assert.ok(['protected path (T3)', 'denied by permission profile'].includes(denied.denied[0].reason))
  const noRead = denyPaths(['src/App.tsx'], { write: ['src/**'] }, { action: 'read_repo' })
  assert.equal(noRead.denied[0].reason, 'not in read allowlist')
})

test('denyPaths rejects backslashes and control characters', () => {
  const result = denyPaths(['src\\App.tsx', 'src/App\u0000.tsx'], { write: ['**'] }, { action: 'push_branch' })
  assert.equal(result.allowed.length, 0)
})

test('enforceBudget allows calls under the limit and blocks at the limit', () => {
  assert.equal(enforceBudget({ spentUsd: 0.1, budgetUsd: 1, estimatedUsd: 0.001 }).allowed, true)
  assert.equal(enforceBudget({ spentUsd: 0.1, budgetUsd: 1 }).remainingUsd, 0.9)
  const blocked = enforceBudget({ spentUsd: 1, budgetUsd: 1, estimatedUsd: 0.001 })
  assert.equal(blocked.allowed, false)
  assert.equal(blocked.remainingUsd, 0)
  assert.match(blocked.reason ?? '', /budget/i)
})

test('enforceBudget fails closed on a zero budget or invalid numbers', () => {
  assert.equal(enforceBudget({ spentUsd: 0, budgetUsd: 0 }).allowed, false)
  assert.equal(enforceBudget({ spentUsd: Number.NaN, budgetUsd: 1 }).allowed, false)
  assert.equal(enforceBudget({ spentUsd: -1, budgetUsd: 1 }).allowed, false)
})

test('calculateTokenCostUsd returns the real cost rounded up to 4 decimals', () => {
  assert.equal(calculateTokenCostUsd({ inputTokens: 1_000_000, outputTokens: 1_000_000, inputUsdPerMillion: 0.33, outputUsdPerMillion: 0.71 }), 1.04)
  assert.equal(calculateTokenCostUsd({ inputTokens: 1000, outputTokens: 1000, inputUsdPerMillion: 0.33, outputUsdPerMillion: 0.71 }), 0.0011)
  assert.equal(calculateTokenCostUsd({ inputTokens: 1000, outputTokens: 0, inputUsdPerMillion: 1, outputUsdPerMillion: 1 }), 0.001)
  assert.equal(calculateTokenCostUsd({ inputTokens: 1, outputTokens: 0, inputUsdPerMillion: 0.33, outputUsdPerMillion: 0.71 }), 0.0001)
  assert.equal(calculateTokenCostUsd({ inputTokens: 0, outputTokens: 0, inputUsdPerMillion: 1, outputUsdPerMillion: 1 }), 0)
})

test('calculateTokenCostUsd returns NaN for invalid inputs', () => {
  assert.ok(Number.isNaN(calculateTokenCostUsd({ inputTokens: -1, outputTokens: 0, inputUsdPerMillion: 1, outputUsdPerMillion: 1 })))
  assert.ok(Number.isNaN(calculateTokenCostUsd({ inputTokens: Number.NaN, outputTokens: 0, inputUsdPerMillion: 1, outputUsdPerMillion: 1 })))
  assert.ok(Number.isNaN(calculateTokenCostUsd({ inputTokens: 0, outputTokens: 0, inputUsdPerMillion: Number.POSITIVE_INFINITY, outputUsdPerMillion: 1 })))
})

test('checkKillSwitch allows only an explicit false flag', () => {
  assert.equal(checkKillSwitch({ kill_switch: false }).allowed, true)
  const on = checkKillSwitch({ kill_switch: true })
  assert.equal(on.allowed, false)
  assert.equal(on.paused, true)
  assert.match(on.message, /paused/i)
  assert.equal(checkKillSwitch(null).allowed, false)
  assert.equal(checkKillSwitch({}).allowed, false)
  assert.equal(checkKillSwitch(null).reason, 'settings_unavailable')
})

const goodBrief = { goal: 'Fix the docs typo', repo: 'Uuuuu77/proof-anchor', acceptanceCriteria: ['README has no typo'], constraints: ['Docs only'] }

test('validateBrief accepts a complete brief', () => {
  assert.deepEqual(validateBrief(goodBrief, { allowedRepos: ['Uuuuu77/proof-anchor'] }), { valid: true, errors: [] })
})

test('validateBrief rejects missing fields and unknown repos', () => {
  assert.equal(validateBrief(null).valid, false)
  assert.equal(validateBrief({}).valid, false)
  assert.equal(validateBrief({ ...goodBrief, goal: '  ' }).valid, false)
  assert.equal(validateBrief({ ...goodBrief, repo: 'not-a-repo' }).valid, false)
  assert.equal(validateBrief({ ...goodBrief, repo: 'someone/else' }, { allowedRepos: ['Uuuuu77/proof-anchor'] }).valid, false)
  assert.equal(validateBrief({ ...goodBrief, acceptanceCriteria: [] }).valid, false)
  assert.equal(validateBrief({ ...goodBrief, acceptanceCriteria: ['ok', ''] }).valid, false)
  assert.equal(validateBrief({ ...goodBrief, constraints: 'nope' }).valid, false)
})

test('checkEgress allows only allowlisted https hosts', () => {
  assert.equal(checkEgress({ url: 'https://api.github.com/repos', allowedHosts: ['api.github.com'] }).allowed, true)
  assert.equal(checkEgress({ url: 'https://api.github.com/repos', allowedHosts: ['github.com'] }).allowed, true)
  assert.equal(checkEgress({ url: 'https://evil.example/x', allowedHosts: ['github.com'] }).allowed, false)
  assert.equal(checkEgress({ url: 'https://api.github.com/repos' }).allowed, false)
})

test('checkEgress blocks P2 data, plain http, private hosts, metadata, and credential URLs', () => {
  const hosts = ['api.github.com', 'localhost', '127.0.0.1', '169.254.169.254', 'metadata.google.internal']
  assert.equal(checkEgress({ url: 'https://api.github.com/x', allowedHosts: hosts, dataClass: 'P2' }).allowed, false)
  assert.equal(checkEgress({ url: 'http://api.github.com/x', allowedHosts: hosts }).allowed, false)
  assert.equal(checkEgress({ url: 'https://localhost/x', allowedHosts: hosts }).allowed, false)
  assert.equal(checkEgress({ url: 'https://127.0.0.1/x', allowedHosts: hosts }).allowed, false)
  assert.equal(checkEgress({ url: 'https://169.254.169.254/latest/meta-data', allowedHosts: hosts }).allowed, false)
  assert.equal(checkEgress({ url: 'https://metadata.google.internal/x', allowedHosts: hosts }).allowed, false)
  assert.equal(checkEgress({ url: 'https://user:pass@api.github.com/x', allowedHosts: hosts }).allowed, false)
  assert.equal(checkEgress({ url: 'https://api.github.com\\@evil.example/x', allowedHosts: hosts }).allowed, false)
  assert.equal(checkEgress({ url: 'not a url', allowedHosts: hosts }).allowed, false)
})

test('the coding Bud file has every required field and passes validation', () => {
  const buds = loadBuds(process.cwd())
  assert.equal(buds.length, 1)
  const [bud] = buds
  assert.deepEqual(bud.errors, [])
  for (const field of REQUIRED_FIELDS) assert.ok(bud.frontmatter[field] !== undefined, `missing ${field}`)
  assert.equal(bud.frontmatter.slug, 'coding')
  assert.equal(bud.frontmatter.runner, 'github-actions')
  assert.equal(bud.frontmatter.memory_namespace, 'bud:coding')
  assert.deepEqual(bud.frontmatter.data_classes, ['P0', 'P1'])
  assert.deepEqual(bud.frontmatter.rule_of_two.holds, ['A', 'C'])
  assert.ok(bud.frontmatter.rule_of_two.why.length > 20)
})

test('the coding Bud write allowlist matches its own permission profile', () => {
  const { frontmatter } = parseBudFile(fs.readFileSync('buds/coding/BUD.md', 'utf8'))
  const check = denyPaths(['src/App.tsx', 'test/x.test.mjs', 'README.md', 'package.json', '.github/workflows/buddy-code.yml', 'supabase/migrations/x.sql'], frontmatter.permission_profile, { action: 'push_branch' })
  assert.deepEqual(check.allowed, ['src/App.tsx', 'test/x.test.mjs', 'README.md'])
})

test('validateBud rejects a Bud that holds all three Rule of Two parts or P2 data', () => {
  const { frontmatter } = parseBudFile(fs.readFileSync('buds/coding/BUD.md', 'utf8'))
  const errors = validateBud({ ...frontmatter, data_classes: ['P0', 'P2'], rule_of_two: { holds: ['A', 'B', 'C'], why: 'x' }, tools: ['shell'] })
  assert.ok(errors.some((error) => error.includes('P2')))
  assert.ok(errors.some((error) => error.includes('at most two')))
  assert.ok(errors.some((error) => error.includes('Unknown tools')))
})
