import { deepEqual, throws } from 'node:assert'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

import { changedBaselines, retry, waitForRun } from './ui-rebaseline.mjs'

test('takes only the rebuilt baselines that are new or differ, ignoring other files', () => {
  const root = mkdtempSync(join(tmpdir(), 'ui-rebaseline-test-'))
  const rebuilt = join(root, 'rebuilt')
  const committed = join(root, 'committed')
  mkdirSync(rebuilt)
  mkdirSync(committed)
  try {
    writeFileSync(join(rebuilt, 'same.png'), 'a')
    writeFileSync(join(committed, 'same.png'), 'a')
    writeFileSync(join(rebuilt, 'moved.png'), 'b')
    writeFileSync(join(committed, 'moved.png'), 'c')
    writeFileSync(join(rebuilt, 'new.png'), 'd')
    writeFileSync(join(committed, 'kept-only-here.png'), 'e')
    writeFileSync(join(rebuilt, 'notes.txt'), 'f')
    deepEqual(changedBaselines(rebuilt, committed), ['moved.png', 'new.png'])
  } finally {
    rmSync(root, { force: true, recursive: true })
  }
})

test('waits for the run to complete and returns its conclusion, asking again after a passing error', () => {
  const answers = [{ status: 'in_progress' }, new Error('HTTP 504'), new Error('HTTP 504'), { status: 'completed', conclusion: 'failure' }]
  const waits = []
  const view = () => {
    const answer = answers.shift()
    if (answer instanceof Error) throw answer
    return answer
  }
  deepEqual(waitForRun('1', { view, wait: (ms) => waits.push(ms), intervalMs: 20, maxErrors: 3 }), 'failure')
  deepEqual(waits, [20, 20, 20])
})

test('stops waiting after too many errors in a row', () => {
  const view = () => { throw new Error('HTTP 504') }
  throws(() => waitForRun('1', { view, wait: () => undefined, maxErrors: 3 }), /3 times in a row/u)
})

test('retries a failing action and gives up after the last attempt', () => {
  let calls = 0
  deepEqual(retry(() => { calls += 1; if (calls < 3) throw new Error('flaky'); return 'ok' }, { wait: () => undefined }), 'ok')
  deepEqual(calls, 3)
  throws(() => retry(() => { throw new Error('down') }, { attempts: 2, wait: () => undefined }), /down/u)
})
