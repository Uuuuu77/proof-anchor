import fs from 'node:fs'
import path from 'node:path'

// Reads color values from src/styles/tokens.css so the manifest and the
// viewport theme-color stay in step with the token file. Server/build use only.
function readCss(): string {
  return fs.readFileSync(path.join(process.cwd(), 'src/styles/tokens.css'), 'utf8')
}

function block(css: string, selector: RegExp): string {
  const match = css.match(selector)
  if (!match) throw new Error('Token block not found in src/styles/tokens.css')
  return match[1]
}

export function tokenChannels(name: string, theme: 'ink' | 'paper' = 'ink'): [number, number, number] {
  const css = readCss()
  const source = theme === 'paper'
    ? block(css, /\[data-theme="paper"\],\s*\[data-theme="light"\]\s*\{([\s\S]*?)\n\}/)
    : block(css, /:root,\s*\[data-theme="ink"\],\s*\[data-theme="dark"\]\s*\{([\s\S]*?)\n\}/)
  const line = source.match(new RegExp(`--${name}:\\s*(\\d+)\\s+(\\d+)\\s+(\\d+);`))
  if (!line) throw new Error(`Token --${name} not found for theme ${theme}`)
  return [Number(line[1]), Number(line[2]), Number(line[3])]
}

export function tokenHex(name: string, theme: 'ink' | 'paper' = 'ink'): string {
  const hex = tokenChannels(name, theme).map((value) => value.toString(16).padStart(2, '0')).join('')
  return `#${hex}`
}

export function tokenRgb(name: string, theme: 'ink' | 'paper' = 'ink'): string {
  return `rgb(${tokenChannels(name, theme).join(' ')})`
}
