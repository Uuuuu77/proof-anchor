// CI auto-fix for Buddy's own T0 and T1 PRs. Maximum 2 fix attempts.
// Requires GROQ_API_KEY. Runs npm test; on failure asks the model for small
// edits, applies them, and retries. Gives up after 2 attempts.
import { execSync } from 'node:child_process'
import fs from 'node:fs'

const MAX_ATTEMPTS = 2

function runTests() {
  try {
    execSync('npm test', { stdio: 'pipe', encoding: 'utf8' })
    return { ok: true, output: '' }
  } catch (error) {
    return { ok: false, output: `${error.stdout ?? ''}\n${error.stderr ?? ''}`.trim() }
  }
}

async function askForFix(failureOutput) {
  const apiKey = process.env.GROQ_API_KEY
  if (!apiKey) throw new Error('GROQ_API_KEY is required for CI auto-fix.')
  const fileList = execSync('git ls-files', { encoding: 'utf8' }).trim().split('\n').slice(0, 200).join('\n')
  const prompt = [
    'You are fixing a failing test suite in a small Next.js/Node project.',
    'Return ONLY a JSON array of edits: [{"path":"...","old":"exact text to replace","new":"replacement text"}].',
    'Edit only files under src/. Never edit tests or files outside src/.',
    'Make the smallest change that makes the tests pass. Do not change tests to make them pass.',
    '',
    'Changed files in this PR are T0/T1 only. Repository files:',
    fileList,
    '',
    'Failing test output:',
    failureOutput.slice(0, 8000),
  ].join('\n')

  const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: 'llama-3.3-70b-versatile', temperature: 0, messages: [{ role: 'user', content: prompt }] }),
  })
  const data = await response.json()
  const text = data?.choices?.[0]?.message?.content ?? ''
  const match = text.match(/\[[\s\S]*\]/)
  if (!match) return []
  try { return JSON.parse(match[0]) } catch { return [] }
}

const TEST_PATH = /(^|\/)(test|tests|__tests__)(\/|$)|\.(test|spec)\.[a-z]+$/i

function isTestFile(path) {
  return TEST_PATH.test(path)
}

function isAllowedPath(path) {
  return typeof path === 'string' && path.startsWith('src/') && !path.includes('..')
}

function applyEdits(edits) {
  for (const edit of edits) {
    if (typeof edit?.path !== 'string' || typeof edit?.old !== 'string' || typeof edit?.new !== 'string') continue
    if (!isAllowedPath(edit.path)) {
      console.log(`Skipping edit outside src/: ${edit.path}`)
      continue
    }
    if (isTestFile(edit.path)) {
      console.log(`Skipping test file edit: ${edit.path}`)
      continue
    }
    if (!fs.existsSync(edit.path)) continue
    const content = fs.readFileSync(edit.path, 'utf8')
    if (!content.includes(edit.old)) continue
    fs.writeFileSync(edit.path, content.replace(edit.old, edit.new))
  }
}

let attempt = 0
while (attempt <= MAX_ATTEMPTS) {
  const result = runTests()
  if (result.ok) {
    console.log(`Tests pass after ${attempt} fix attempt(s).`)
    process.exit(0)
  }
  if (attempt === MAX_ATTEMPTS) {
    console.error('Tests still failing after 2 attempts. Giving up.')
    console.error(result.output.slice(0, 4000))
    process.exit(1)
  }
  console.log(`Attempt ${attempt + 1}: tests failing, asking for a fix...`)
  const edits = await askForFix(result.output)
  console.log(`Applying ${edits.length} edit(s).`)
  applyEdits(edits)
  attempt += 1
}