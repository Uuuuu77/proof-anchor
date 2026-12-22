// Seed `buddy_buds` from versioned `buds/<slug>/BUD.md` files.
// Usage: node scripts/seed-buds.mjs [--dry-run]
// Needs POSTGRES_URL (or POSTGRES_PRISMA_URL) in the environment, except for --dry-run.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const REQUIRED_FIELDS = ['slug', 'charter', 'tools', 'permission_profile', 'model_policy', 'runner', 'memory_namespace', 'data_classes', 'rule_of_two']
export const VALID_TOOLS = ['read_repo', 'search_repo', 'write_patch', 'run_tests', 'open_draft_pr', 'comment_on_pr']
const RULE_OF_TWO_PARTS = ['A', 'B', 'C']

function parseValue(raw) {
  const value = raw.trim()
  if (!value) return ''
  if (value.startsWith('[') || value.startsWith('{')) {
    return JSON.parse(value)
  }
  if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
    return value.slice(1, -1)
  }
  if (value === 'true') return true
  if (value === 'false') return false
  if (/^-?\d+(\.\d+)?$/.test(value)) return Number(value)
  return value
}

// Minimal frontmatter parser. Each line is `key: value`. Lists and objects use inline JSON.
export function parseBudFile(text) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(text)
  if (!match) throw new Error('BUD.md must start with a frontmatter block between --- lines.')
  const frontmatter = {}
  for (const line of match[1].split(/\r?\n/)) {
    if (!line.trim() || line.trim().startsWith('#')) continue
    const separator = line.indexOf(':')
    if (separator === -1) throw new Error(`Frontmatter line has no colon: ${line}`)
    const key = line.slice(0, separator).trim()
    frontmatter[key] = parseValue(line.slice(separator + 1))
  }
  return { frontmatter, body: match[2].trim() }
}

export function validateBud(frontmatter) {
  const errors = []
  for (const field of REQUIRED_FIELDS) {
    const value = frontmatter[field]
    if (value === undefined || value === null || value === '' || (Array.isArray(value) && value.length === 0)) {
      errors.push(`Missing required field: ${field}`)
    }
  }
  if (frontmatter.slug !== undefined && !/^[a-z][a-z0-9-]*$/.test(String(frontmatter.slug))) errors.push('slug must use lowercase letters, digits, and dashes.')
  if (frontmatter.tools !== undefined) {
    if (!Array.isArray(frontmatter.tools)) errors.push('tools must be a list.')
    else {
      const unknown = frontmatter.tools.filter((tool) => !VALID_TOOLS.includes(tool))
      if (unknown.length) errors.push(`Unknown tools: ${unknown.join(', ')}`)
    }
  }
  if (frontmatter.permission_profile !== undefined) {
    const profile = frontmatter.permission_profile
    if (!profile || typeof profile !== 'object' || Array.isArray(profile)) errors.push('permission_profile must be an object.')
    else {
      for (const key of ['read', 'write', 'deny']) {
        if (profile[key] !== undefined && !Array.isArray(profile[key])) errors.push(`permission_profile.${key} must be a list.`)
      }
      if (!Array.isArray(profile.write) || profile.write.length === 0) errors.push('permission_profile.write must list at least one glob.')
    }
  }
  if (frontmatter.model_policy !== undefined) {
    const policy = frontmatter.model_policy
    if (!policy || typeof policy !== 'object' || Array.isArray(policy)) errors.push('model_policy must be an object.')
    else if (Array.isArray(policy.providers) && policy.providers.some((provider) => !['groq', 'google'].includes(provider))) errors.push('model_policy.providers may only list groq and google.')
  }
  if (frontmatter.memory_namespace !== undefined && !/^bud:[a-z0-9-]+$/.test(String(frontmatter.memory_namespace))) errors.push('memory_namespace must look like bud:<slug>.')
  if (frontmatter.data_classes !== undefined) {
    if (!Array.isArray(frontmatter.data_classes) || frontmatter.data_classes.length === 0) errors.push('data_classes must be a non-empty list.')
    else if (frontmatter.data_classes.includes('P2')) errors.push('data_classes must not include P2. P2 is never given to a Bud.')
  }
  if (frontmatter.rule_of_two !== undefined) {
    const rot = frontmatter.rule_of_two
    if (!rot || typeof rot !== 'object' || !Array.isArray(rot.holds)) errors.push('rule_of_two must be an object with a holds list.')
    else {
      if (rot.holds.length > 2) errors.push('rule_of_two.holds may list at most two of A, B, C.')
      if (rot.holds.some((part) => !RULE_OF_TWO_PARTS.includes(part))) errors.push('rule_of_two.holds may only contain A, B, or C.')
      if (typeof rot.why !== 'string' || !rot.why.trim()) errors.push('rule_of_two.why is required.')
    }
  }
  return errors
}

export function loadBuds(rootDir = process.cwd()) {
  const budsDir = path.join(rootDir, 'buds')
  if (!fs.existsSync(budsDir)) return []
  const buds = []
  for (const entry of fs.readdirSync(budsDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue
    const file = path.join(budsDir, entry.name, 'BUD.md')
    if (!fs.existsSync(file)) continue
    const { frontmatter, body } = parseBudFile(fs.readFileSync(file, 'utf8'))
    const errors = validateBud(frontmatter)
    if (frontmatter.slug && frontmatter.slug !== entry.name) errors.push(`Folder ${entry.name} does not match slug ${frontmatter.slug}.`)
    buds.push({ file: path.relative(rootDir, file), frontmatter, body, errors })
  }
  return buds.sort((a, b) => a.file.localeCompare(b.file))
}

export const UPSERT_SQL = `
insert into buddy_buds (owner_id, slug, charter_md, tools, permission_profile, model_policy, runner, memory_namespace, data_classes, rule_of_two, enabled)
select m.user_id, $1, $2, $3::jsonb, $4::jsonb, $5::jsonb, $6, $7, $8::jsonb, $9::jsonb, true
from buddy_workspace_members m
on conflict (owner_id, slug) do update set
  charter_md = excluded.charter_md,
  tools = excluded.tools,
  permission_profile = excluded.permission_profile,
  model_policy = excluded.model_policy,
  runner = excluded.runner,
  memory_namespace = excluded.memory_namespace,
  data_classes = excluded.data_classes,
  rule_of_two = excluded.rule_of_two,
  version = buddy_buds.version + 1,
  updated_at = now()
`

async function main() {
  const dryRun = process.argv.includes('--dry-run')
  const buds = loadBuds(process.cwd())
  if (buds.length === 0) {
    console.error('No buds/*/BUD.md files found.')
    process.exitCode = 1
    return
  }
  const invalid = buds.filter((bud) => bud.errors.length > 0)
  for (const bud of buds) {
    console.log(`${bud.errors.length ? 'INVALID' : 'ok'} ${bud.file} (${bud.frontmatter.slug})`)
    for (const error of bud.errors) console.error(`  - ${error}`)
  }
  if (invalid.length) {
    process.exitCode = 1
    return
  }
  if (dryRun) {
    console.log(`Dry run: ${buds.length} Bud file(s) valid. No database changes made.`)
    return
  }
  const connectionString = process.env.POSTGRES_URL ?? process.env.POSTGRES_PRISMA_URL
  if (!connectionString) {
    console.error('POSTGRES_URL or POSTGRES_PRISMA_URL is required unless --dry-run is set.')
    process.exitCode = 1
    return
  }
  const { default: pg } = await import('pg')
  const pool = new pg.Pool({ connectionString })
  try {
    for (const { frontmatter, body } of buds) {
      const charter = body ? `${frontmatter.charter}\n\n${body}` : frontmatter.charter
      const result = await pool.query(UPSERT_SQL, [
        frontmatter.slug,
        charter,
        JSON.stringify(frontmatter.tools),
        JSON.stringify(frontmatter.permission_profile),
        JSON.stringify(frontmatter.model_policy),
        String(frontmatter.runner),
        frontmatter.memory_namespace,
        JSON.stringify(frontmatter.data_classes),
        JSON.stringify(frontmatter.rule_of_two),
      ])
      console.log(`Seeded ${frontmatter.slug} for ${result.rowCount} workspace member(s).`)
    }
  } finally {
    await pool.end()
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error)
    process.exitCode = 1
  })
}
