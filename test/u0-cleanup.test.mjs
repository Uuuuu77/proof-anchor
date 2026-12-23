import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'))
// U1 moved the project picker into the shell and deleted the old App.tsx.
const shell = fs.readFileSync('src/components/shell/ProjectSwitcher.tsx', 'utf8')

test('U0 dead entries and old Proof File files are gone', () => {
  for (const path of [
    'index.html',
    'src/main.tsx',
    'vite.config.ts',
    'src/vite-env.d.ts',
    'src/legacy-pages',
    'src/components/AssistantPanel.tsx',
    'src/components/ProofCard.tsx',
    'src/data/proofData.ts',
    'src/utils/exportPdf.ts',
    'src/components/ui/chart.tsx',
    'src/lib/server/db.ts',
    '.lovable',
    '.gitlab-ci.yml',
    'bun.lock',
    'bun.lockb',
  ]) {
    assert.equal(fs.existsSync(path), false, `${path} should be removed`)
  }
})

test('U0 keeps one lockfile, renames the package and prunes unused dependencies', () => {
  assert.equal(pkg.name, 'buddy')
  assert.equal(fs.existsSync('package-lock.json'), true)
  for (const name of ['jspdf', 'recharts', 'react-router-dom', 'vite', '@vitejs/plugin-react-swc', 'lovable-tagger', 'drizzle-orm', 'drizzle-kit', '@tailwindcss/typography']) {
    assert.equal(name in pkg.dependencies || name in pkg.devDependencies, false, `${name} should be removed`)
  }
  assert.equal(fs.readFileSync('vercel.json', 'utf8').includes('bun'), false)
})

test('U0 removes window.prompt and states why project creation is disabled', () => {
  assert.equal(fs.existsSync('src/App.tsx'), false)
  assert.doesNotMatch(shell, /window\.prompt|\bprompt\(/)
  assert.match(shell, /New project <small>Coming in U5<\/small>/)
  assert.match(shell, /title="Creating a project from the UI is queued for U5\."/)
})

test('U0 uses one local check command and no GitHub workflow', () => {
  assert.equal(fs.existsSync('.github/workflows'), false)
  assert.equal(pkg.scripts.ci, 'npm test && npm run gate:regression && npm run build')
})

test('CI config runs the local check command on the free AppVeyor plan', () => {
  const config = fs.readFileSync('appveyor.yml', 'utf8')
  assert.match(config, /^image: Ubuntu2404$/m)
  assert.match(config, /^\s*-\s*npm ci$/m)
  assert.match(config, /^\s*-\s*npm run ci$/m)
})
