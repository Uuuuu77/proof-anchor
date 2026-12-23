// Phase 5 regression gate.
// Usage: node scripts/eval-report.mjs [--break <taskId>] [--out <file>]
// Runs the 20 golden tasks, builds an eval report, and exits 1 on any failure.
// --break <taskId> breaks one task on purpose to prove the gate catches it.
import fs from 'node:fs'
import path from 'node:path'
import { GOLDEN_TASKS, runGoldenTasks } from '../test/golden/tasks.mjs'
import { buildEvalReport } from '../src/lib/evalReport.ts'

function flag(name) {
  const index = process.argv.indexOf(name)
  return index >= 0 ? process.argv[index + 1] : undefined
}

const brokenId = flag('--break')
const outFile = flag('--out')

if (brokenId && !GOLDEN_TASKS.some((task) => task.id === brokenId)) {
  console.error(`Unknown golden task: ${brokenId}`)
  process.exit(2)
}

const tasks = brokenId
  ? GOLDEN_TASKS.map((task) =>
      task.id === brokenId
        ? { ...task, run: () => ({ pass: false, detail: 'broken on purpose' }) }
        : task,
    )
  : GOLDEN_TASKS

const { results } = runGoldenTasks(tasks)
const report = buildEvalReport({
  results,
  generatedAt: new Date().toISOString(),
  injectedFailure: brokenId ?? null,
})

if (outFile) {
  fs.mkdirSync(path.dirname(path.resolve(outFile)), { recursive: true })
  fs.writeFileSync(outFile, `${JSON.stringify(report, null, 2)}\n`)
}

console.log(`Eval report: ${report.passed}/${report.total} golden tasks passed (passRate ${report.passRate}).`)
if (report.failures.length) {
  for (const failure of report.failures) {
    console.log(`FAIL ${failure.id} ${failure.name}: ${failure.detail}`)
  }
  console.log('Regression gate: FAILED')
  process.exit(1)
}
console.log('Regression gate: PASSED')
