import assert from 'node:assert/strict'
import test from 'node:test'
import { frameStats, percentile, stepMetrics, summarize } from './stats.mjs'

test('percentile interpolates between the nearest values', () => {
  assert.equal(percentile([], 50), null)
  assert.equal(percentile([5], 95), 5)
  assert.equal(percentile([4, 1, 3, 2], 50), 2.5)
  assert.equal(percentile([0, 10], 95), 9.5)
})

test('frameStats counts the frames a long frame drops', () => {
  // Four frames on time, one of 50 ms (three budgets: two dropped), one of 100 ms (six budgets: five dropped).
  const stamps = [0, 16.7, 33.3, 50, 66.7, 116.7, 216.7]
  const stats = frameStats(stamps)
  assert.equal(stats.frames, 6)
  assert.equal(stats.droppedFrames, 7)
  assert.equal(stats.framesOver50, 2)
  assert.equal(Math.round(stats.frameMax), 100)
  // 4 + 3 + 6 frames were due; 7 of them were not shown.
  assert.equal(Math.round(stats.droppedPct), Math.round((100 * 7) / 13))
})

test('frameStats of a step with no frame', () => {
  const stats = frameStats([0])
  assert.equal(stats.frames, 0)
  assert.equal(stats.frameP95, null)
  assert.equal(stats.droppedPct, null)
})

test('stepMetrics takes the CDP counters across the step', () => {
  const page = { settled: 120, conds: [10, 80], longTasks: [60, 90], loafs: [[70, 20], [110, 60]], frames: [0, 16, 33], timedOut: false }
  const m = stepMetrics(page, { TaskDuration: 1, ScriptDuration: 0.5, LayoutCount: 3 }, { TaskDuration: 1.25, ScriptDuration: 0.6, LayoutCount: 5, Nodes: 900 })
  assert.equal(m.cond1Ms, 80)
  assert.equal(m.longTaskTotalMs, 150)
  assert.equal(m.longTaskMaxMs, 90)
  assert.equal(m.loafMaxMs, 110)
  assert.equal(m.loafBlockingMs, 80)
  assert.equal(m.taskMs, 250)
  assert.equal(Math.round(m.scriptMs), 100)
  assert.equal(m.layoutCount, 2)
  assert.equal(m.nodes, 900)
})

test('summarize compares each target with the first, pair by pair', () => {
  const run = (target, pair, settledMs) => ({ target, pair, steps: { changes: { settledMs } } })
  const records = [
    run('main', 0, 400), run('worktree', 0, 200),
    run('main', 1, 500), run('worktree', 1, 600),
    run('main', 2, 300), run('worktree', 2, 150),
    { target: 'worktree', pair: 3, failure: 'boom' },
  ]
  const { targets, rows } = summarize(records)
  assert.deepEqual(targets, ['main', 'worktree'])
  const row = rows.find((r) => r.step === 'changes' && r.metric === 'settledMs')
  assert.deepEqual(row.medians, { main: 400, worktree: 200 })
  assert.deepEqual(row.versus.worktree, { ratio: 0.5, lower: 2, higher: 1, pairs: 3 })
})

test('summarize keeps the given order when the first target failed first', () => {
  const records = [
    { target: 'main', pair: 0, failure: 'boom' },
    { target: 'worktree', pair: 0, steps: { changes: { settledMs: 100 } } },
    { target: 'main', pair: 1, steps: { changes: { settledMs: 200 } } },
    { target: 'worktree', pair: 1, steps: { changes: { settledMs: 100 } } },
  ]
  const { targets, rows } = summarize(records, ['main', 'worktree'])
  assert.deepEqual(targets, ['main', 'worktree'])
  assert.deepEqual(rows[0].versus.worktree, { ratio: 0.5, lower: 1, higher: 0, pairs: 1 })
})
