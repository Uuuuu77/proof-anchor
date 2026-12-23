import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { checkContrast } from '../scripts/check-contrast.mjs'

// A raw value is a hex constant, or rgb()/hsl() with a number as the first
// argument. rgb(var(--token) / <alpha-value>) is a token reference, not a value.
const RAW_COLOR = /#[0-9a-fA-F]{3,8}\b|\brgba?\(\s*\d|\bhsla?\(\s*\d/
const RAW_FIELD = /<(input|textarea)[\s>]/

function walk(dir) {
  const out = []
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) out.push(...walk(full))
    else out.push(full)
  }
  return out
}

const sourceFiles = walk('src').filter((file) => /\.(css|ts|tsx)$/.test(file))

test('U1 keeps every color value inside src/styles/tokens.css', () => {
  const offenders = sourceFiles
    .filter((file) => file !== path.join('src', 'styles', 'tokens.css'))
    .filter((file) => RAW_COLOR.test(fs.readFileSync(file, 'utf8')))
  const tailwind = fs.readFileSync('tailwind.config.ts', 'utf8')
  if (RAW_COLOR.test(tailwind)) offenders.push('tailwind.config.ts')
  assert.deepEqual(offenders, [])
})

test('U1 uses the shared Input and Textarea components outside the UI folder', () => {
  const offenders = sourceFiles
    .filter((file) => file.endsWith('.tsx'))
    .filter((file) => !file.startsWith(path.join('src', 'components', 'ui')))
    .filter((file) => RAW_FIELD.test(fs.readFileSync(file, 'utf8')))
  assert.deepEqual(offenders, [])
})

test('U1 ships the six destinations and redirects the root to /today', () => {
  for (const route of ['today', 'chat', 'work', 'code', 'library', 'settings']) {
    assert.equal(fs.existsSync(path.join('src', 'app', '(app)', route, 'page.tsx')), true, `${route} page is missing`)
  }
  assert.match(fs.readFileSync('src/app/page.tsx', 'utf8'), /redirect\('\/today'\)/)
  assert.equal(fs.existsSync('src/App.tsx'), false, 'the old single client App must be gone')
  assert.equal(fs.existsSync('src/app/page-client.tsx'), false, 'the old client entry must be gone')
  assert.equal(fs.existsSync('src/App.css'), false, 'App.css must be gone')
})

test('U1 declares the manifest, viewport, icon files and maskable icon', () => {
  const manifest = fs.readFileSync('src/app/manifest.ts', 'utf8')
  assert.match(manifest, /start_url: '\/today'/)
  assert.match(manifest, /display: 'standalone'/)
  for (const icon of ['/icons/icon-192.png', '/icons/icon-512.png', '/icons/icon-maskable-512.png']) {
    assert.match(manifest, new RegExp(icon.replace(/[/.]/g, '\\$&')))
    assert.equal(fs.existsSync(path.join('public', icon)), true, `${icon} is missing`)
  }
  const layout = fs.readFileSync('src/app/layout.tsx', 'utf8')
  assert.match(layout, /export const viewport: Viewport/)
  assert.match(layout, /viewportFit: 'cover'/)
  assert.match(layout, /interactiveWidget: 'resizes-content'/)
  assert.match(layout, /next\/font\/google/)
  assert.equal(fs.existsSync('src/app/icon.svg'), true)
  assert.equal(fs.existsSync('src/app/apple-icon.png'), true)
})

test('U1 draws the brand mark and the tab icon from the same path', () => {
  const mark = fs.readFileSync('src/components/brand/BuddyMark.tsx', 'utf8')
  const icon = fs.readFileSync('src/app/icon.svg', 'utf8')
  const path = mark.match(/BUDDY_B_PATH\s*=\s*\n?\s*'([^']+)'/)?.[1]
  assert.ok(path, 'BuddyMark must export the B path')
  assert.ok(icon.includes(path), 'icon.svg must use the same B path as BuddyMark')
  assert.doesNotMatch(mark, /<text/)
})

test('U1 tokens pass WCAG AA contrast in both themes and both variants', () => {
  const { failures } = checkContrast()
  assert.deepEqual(failures, [])
})
