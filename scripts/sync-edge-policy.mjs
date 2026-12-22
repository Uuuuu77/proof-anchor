// Copy the policy engine into the buddy-chat function folder so Supabase deploy
// only bundles files inside its own function directory.
// Usage: node scripts/sync-edge-policy.mjs
import fs from 'node:fs'
import path from 'node:path'

const sourceDir = path.join(process.cwd(), 'src', 'lib', 'policy')
const targetDir = path.join(process.cwd(), 'supabase', 'functions', 'buddy-chat', 'policy')

fs.mkdirSync(targetDir, { recursive: true })
const sources = fs.readdirSync(sourceDir).filter((name) => name.endsWith('.ts'))
for (const stale of fs.readdirSync(targetDir)) {
  if (!sources.includes(stale)) fs.rmSync(path.join(targetDir, stale))
}
for (const name of sources) {
  fs.copyFileSync(path.join(sourceDir, name), path.join(targetDir, name))
}
console.log(`Synced ${sources.length} policy file(s) to supabase/functions/buddy-chat/policy`)
