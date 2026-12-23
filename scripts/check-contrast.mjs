// WCAG AA contrast check for the design tokens.
// Usage: node scripts/check-contrast.mjs
// Exits 1 when any pair is below its target ratio.
import fs from 'node:fs'
import path from 'node:path'

const TOKENS = path.join(process.cwd(), 'src/styles/tokens.css')
const TEXT_MIN = 4.5
const UI_MIN = 3

function readTokens() {
  const css = fs.readFileSync(TOKENS, 'utf8')
  const blocks = [
    { theme: 'ink', match: css.match(/:root,\s*\[data-theme="ink"\],\s*\[data-theme="dark"\]\s*\{([\s\S]*?)\n\}/) },
    { theme: 'paper', match: css.match(/\[data-theme="paper"\],\s*\[data-theme="light"\]\s*\{([\s\S]*?)\n\}/) },
  ]
  const result = {}
  for (const { theme, match } of blocks) {
    if (!match) throw new Error(`Missing ${theme} token block`)
    const values = {}
    for (const line of match[1].matchAll(/--([\w-]+):\s*(\d+)\s+(\d+)\s+(\d+);/g)) {
      values[line[1]] = [Number(line[2]), Number(line[3]), Number(line[4])]
    }
    result[theme] = values
  }
  return result
}

function channel(value) {
  const s = value / 255
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
}

export function luminance([r, g, b]) {
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b)
}

export function contrast(a, b) {
  const la = luminance(a)
  const lb = luminance(b)
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05)
}

const TEXT_PAIRS = [
  ['text-1', 'surface-0'],
  ['text-1', 'surface-1'],
  ['text-1', 'surface-2'],
  ['text-2', 'surface-0'],
  ['text-2', 'surface-1'],
  ['text-3', 'surface-0'],
  ['text-3', 'surface-1'],
  ['accent-fg', 'accent-a'],
  ['accent-fg', 'accent-b'],
  ['danger-fg', 'danger'],
]

const UI_PAIRS = [
  ['accent-a', 'surface-1'],
  ['accent-b', 'surface-1'],
  ['danger', 'surface-1'],
  ['warn', 'surface-1'],
  ['info', 'surface-1'],
  ['border-strong', 'surface-1'],
  ['status-draft', 'surface-1'],
  ['status-planned', 'surface-1'],
  ['status-awaiting-approval', 'surface-1'],
  ['status-running', 'surface-1'],
  ['status-needs-review', 'surface-1'],
  ['status-done', 'surface-1'],
  ['status-failed', 'surface-1'],
  ['status-cancelled', 'surface-1'],
  ['risk-t0', 'surface-1'],
  ['risk-t1', 'surface-1'],
  ['risk-t2', 'surface-1'],
  ['risk-t3', 'surface-1'],
  ['trust-l0', 'surface-1'],
  ['trust-l1', 'surface-1'],
  ['trust-l2', 'surface-1'],
  ['trust-l3', 'surface-1'],
  ['data-p0', 'surface-1'],
  ['data-p1', 'surface-1'],
  ['data-p2', 'surface-1'],
]

export function checkContrast() {
  const tokens = readTokens()
  const failures = []
  const rows = []

  for (const theme of ['ink', 'paper']) {
    const values = { ...tokens[theme] }
    for (const variant of ['a', 'b']) {
      values.accent = values[`accent-${variant}`]
      values['accent-fg'] = values[`accent-${variant}-fg`]
      for (const [fg, bg] of TEXT_PAIRS) {
        const ratio = contrast(values[fg], values[bg])
        rows.push({ theme, variant, fg, bg, ratio, min: TEXT_MIN })
        if (ratio < TEXT_MIN) failures.push({ theme, variant, fg, bg, ratio, min: TEXT_MIN })
      }
      for (const [fg, bg] of UI_PAIRS) {
        const ratio = contrast(values[fg], values[bg])
        rows.push({ theme, variant, fg, bg, ratio, min: UI_MIN })
        if (ratio < UI_MIN) failures.push({ theme, variant, fg, bg, ratio, min: UI_MIN })
      }
    }
  }

  return { failures, rows }
}

if (process.argv[1] && process.argv[1].endsWith('check-contrast.mjs')) {
  const { failures, rows } = checkContrast()
  for (const failure of failures) {
    console.log(`FAIL ${failure.theme}/${failure.variant} ${failure.fg} on ${failure.bg}: ${failure.ratio.toFixed(2)} < ${failure.min}`)
  }
  console.log(`Contrast: ${rows.length - failures.length}/${rows.length} pairs pass WCAG AA.`)
  if (failures.length) process.exit(1)
}
