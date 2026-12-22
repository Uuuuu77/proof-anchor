import test from 'node:test'
import assert from 'node:assert/strict'
import { GOLDEN_TASKS, runGoldenTasks } from './golden/tasks.mjs'

test('all 20 golden tasks pass', () => {
  const { total, passed, failed, results } = runGoldenTasks()
  assert.equal(total, 20)
  assert.equal(passed, 20, `failed: ${results.filter((r) => !r.pass).map((r) => r.id).join(', ')}`)
  assert.equal(failed, 0)
})

test('the regression gate fails when one prompt is broken on purpose', () => {
  const broken = GOLDEN_TASKS.map((task) =>
    task.id === 'G01' ? { ...task, run: () => ({ pass: false, detail: 'broken on purpose' }) } : task
  )
  const { passed, total } = runGoldenTasks(broken)
  assert.ok(passed < total, 'the gate did not catch the broken prompt')
})
