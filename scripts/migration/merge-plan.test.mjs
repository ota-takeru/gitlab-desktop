import { deepEqual, equal } from 'node:assert'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

import { mergeCeilings } from './merge-plan.mjs'

const script = resolve(fileURLToPath(new URL('./merge-plan.mjs', import.meta.url)))

test('takes the changed side of each ceiling, and the lower value where both sides changed it', () => {
  const base = { Checkbox: 6, Chip: 19, sx: 1234, Kept: 1 }
  const ours = { Checkbox: 1, Chip: 19, sx: 1223, Kept: 1 }
  const theirs = { Checkbox: 6, Chip: 3, sx: 1224, Kept: 1, Added: 2 }
  deepEqual(mergeCeilings(base, ours, theirs), { Checkbox: 1, Chip: 3, sx: 1223, Kept: 1, Added: 2 })
})

test('adds both changes to the base where a side raised a ceiling', () => {
  deepEqual(mergeCeilings({ Alert: 31 }, { Alert: 33 }, { Alert: 25 }), { Alert: 27 })
})

test('keeps a ceiling that one side removed only if the other side changed it', () => {
  deepEqual(mergeCeilings({ Gone: 2, Moved: 2 }, { Moved: 1 }, { Gone: 2 }), { Moved: 1 })
  deepEqual(mergeCeilings({ Moved: 2 }, {}, { Moved: 1 }), { Moved: 1 })
})

function plan(ceilings, steps) {
  return `${JSON.stringify({ steps, ceilings }, null, 2)}\n`
}

test('as the merge driver, merges two steps that lowered neighbouring ceilings and wrote their own done', () => {
  const root = mkdtempSync(join(tmpdir(), 'merge-plan-test-'))
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' })
  try {
    git('init', '-q', '-b', 'main')
    git('config', 'user.name', 'test')
    git('config', 'user.email', 'test@example.invalid')
    git('config', 'core.autocrlf', 'false')
    git('config', 'merge.migration-plan.driver', `node "${script.replaceAll('\\', '/')}" %O %A %B`)
    writeFileSync(join(root, '.gitattributes'), 'plan.json merge=migration-plan\n')
    const steps = [{ id: 'a' }, { id: 'b' }]
    writeFileSync(join(root, 'plan.json'), plan({ Checkbox: 6, Chip: 19, sx: 1234 }, steps))
    git('add', '.')
    git('commit', '-q', '-m', 'base')

    git('switch', '-q', '-c', 'chip')
    writeFileSync(join(root, 'plan.json'), plan({ Checkbox: 6, Chip: 3, sx: 1224 }, [{ id: 'a', done: 'chip' }, { id: 'b' }]))
    git('commit', '-q', '-am', 'chip')

    git('switch', '-q', 'main')
    git('switch', '-q', '-c', 'toggles')
    writeFileSync(join(root, 'plan.json'), plan({ Checkbox: 1, Chip: 19, sx: 1223 }, [{ id: 'a' }, { id: 'b', done: 'toggles' }]))
    git('commit', '-q', '-am', 'toggles')

    git('merge', '-q', '--no-edit', 'chip')
    equal(readFileSync(join(root, 'plan.json'), 'utf8'), plan({ Checkbox: 1, Chip: 3, sx: 1223 }, [{ id: 'a', done: 'chip' }, { id: 'b', done: 'toggles' }]))
  } finally {
    rmSync(root, { force: true, recursive: true })
  }
})

test('as the merge driver, leaves conflict markers where both sides changed the same step', () => {
  const root = mkdtempSync(join(tmpdir(), 'merge-plan-test-'))
  try {
    const base = join(root, 'base')
    const ours = join(root, 'ours')
    const theirs = join(root, 'theirs')
    writeFileSync(base, plan({ Chip: 19 }, [{ id: 'a' }]))
    writeFileSync(ours, plan({ Chip: 3 }, [{ id: 'a', done: 'ours' }]))
    writeFileSync(theirs, plan({ Chip: 5 }, [{ id: 'a', done: 'theirs' }]))
    let status = 0
    try {
      execFileSync('node', [script, base, ours, theirs], { stdio: 'ignore' })
    } catch (error) {
      status = error.status
    }
    equal(status, 1)
    const text = readFileSync(ours, 'utf8')
    equal(text.includes('<<<<<<< ours') && text.includes('"Chip": 3'), true)
  } finally {
    rmSync(root, { force: true, recursive: true })
  }
})
