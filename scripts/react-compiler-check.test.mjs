import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'

import { reactCompilerCheck } from './react-compiler-check.ts'

test('requires the compiler to have run', () => {
  assert.throws(reactCompilerCheck().verify, /did not compile/)
})

test('only the function with an explicit directive may skip optimization', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'compiler-check-'))
  t.after(() => rmSync(dir, { recursive: true }))
  const file = join(dir, 'sample.ts')
  writeFileSync(file, "export function useReading() { 'use no memo'; return read() }\nfunction Viewer() { return null }")
  const { logger, verify } = reactCompilerCheck()
  const report = (line, kind) => logger.logEvent(file, {
    kind, fnLoc: { start: { line } }, detail: { reason: 'cannot optimize' }, reason: 'skipped',
  })
  report(2, 'CompileSuccess')
  report(1, 'CompileSkip')
  report(1, 'CompileError')
  assert.match(verify(), /1 compiled, 1 explicit opt-outs/)
  report(2, 'CompileError')
  assert.throws(verify, /sample.ts:2 CompileError: cannot optimize/)
  report(2, 'CompileSkip')
  assert.throws(verify, /sample.ts:2 CompileSkip/)
})

test('pipeline errors fail the build even without a location', () => {
  const { logger, verify } = reactCompilerCheck()
  logger.logEvent(null, { kind: 'PipelineError', fnLoc: null, data: 'failed' })
  assert.throws(verify, /PipelineError: failed/)
})
