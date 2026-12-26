// Verifies each configured model ID against the provider's live model list.
// Usage:
//   node scripts/verify-models.mjs                 strict: fails if a key is missing
//   node scripts/verify-models.mjs --if-configured skips when provider keys are absent
// Provider keys come from the environment (or .env.local when present). Keys
// are never printed.
import { existsSync } from 'node:fs'
import { API_KEY_ENV, MODEL_PROVIDERS, MODEL_OVERRIDE_ENV, resolveModel } from '../src/server/models/config.ts'

if (existsSync('.env.local')) {
  try {
    process.loadEnvFile('.env.local')
  } catch {
    // Ignore an unreadable local env file; real deployments use process env.
  }
}

const ifConfigured = process.argv.includes('--if-configured')
const timeoutMs = 8000

async function fetchJson(url, init) {
  const response = await fetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs) })
  const data = await response.json().catch(() => null)
  return { response, data }
}

async function checkGroq(key, model) {
  const { response, data } = await fetchJson('https://api.groq.com/openai/v1/models', {
    headers: { Authorization: `Bearer ${key}` },
  })
  if (!response.ok) return `Groq returned HTTP ${response.status}.`
  const ids = Array.isArray(data?.data)
    ? data.data.map((item) => item?.id).filter((id) => typeof id === 'string')
    : []
  return ids.includes(model) ? null : `The model \`${model}\` is not in the Groq model list.`
}

async function checkGoogle(key, model) {
  const { response, data } = await fetchJson('https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000', {
    headers: { 'x-goog-api-key': key },
  })
  if (!response.ok) return `Google returned HTTP ${response.status}.`
  const names = Array.isArray(data?.models)
    ? data.models.map((item) => item?.name).filter((name) => typeof name === 'string')
    : []
  return names.includes(model) || names.includes(`models/${model}`)
    ? null
    : `The model \`${model}\` is not in the Google model list.`
}

const results = []
let missingKeys = 0

for (const provider of MODEL_PROVIDERS) {
  const key = process.env[API_KEY_ENV[provider]]?.trim()
  const model = resolveModel(provider, process.env)
  const overridden = Boolean(process.env[MODEL_OVERRIDE_ENV[provider]]?.trim())
  if (!key) {
    missingKeys += 1
    results.push({ provider, model, overridden, ok: false, error: `${API_KEY_ENV[provider]} is not set.` })
    continue
  }
  try {
    const error = provider === 'groq' ? await checkGroq(key, model) : await checkGoogle(key, model)
    results.push({ provider, model, overridden, ok: error === null, error })
  } catch {
    results.push({ provider, model, overridden, ok: false, error: `${provider === 'groq' ? 'Groq' : 'Google'} request failed.` })
  }
}

for (const result of results) {
  const note = result.overridden ? ' (env override)' : ''
  console.log(`${result.ok ? 'ok' : 'FAIL'} ${result.provider} ${result.model}${note}${result.error ? ` — ${result.error}` : ''}`)
}

if (missingKeys > 0 && ifConfigured) {
  console.log('verify:models skipped: provider keys are not configured in this build.')
  process.exit(0)
}

if (results.some((result) => !result.ok)) {
  console.error('verify:models FAILED')
  process.exit(1)
}
console.log('verify:models PASSED')
