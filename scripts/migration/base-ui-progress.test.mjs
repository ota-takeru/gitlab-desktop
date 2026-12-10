import { deepEqual, equal, match } from 'node:assert'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'

import { parseMetric, planProblems, run } from './base-ui-progress.mjs'

const PLAN = 'plan.json'

function project(files, plan, pkg = { dependencies: { '@mui/material': '9.5.0' } }) {
  const root = mkdtempSync(join(tmpdir(), 'base-ui-progress-test-'))
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true })
    writeFileSync(join(root, path), text)
  }
  writeFileSync(join(root, 'package.json'), JSON.stringify(pkg))
  writeFileSync(join(root, PLAN), JSON.stringify(plan))
  return root
}

function exec(root, argv) {
  const out = []
  const err = []
  const status = run(argv, { root, planPath: PLAN, out: (line) => out.push(line), err: (line) => err.push(line) })
  return { status, out: out.join('\n'), err: err.join('\n') }
}

const readPlan = (root) => JSON.parse(readFileSync(join(root, PLAN), 'utf8'))

const basePlan = (extra = {}) => ({
  stages: [{ id: '1', title: 'Stage 1' }],
  patterns: { sx: '\\bsx=\\{' },
  steps: [],
  baseline: {},
  ceilings: {},
  ...extra,
})

const files = {
  'src/a.tsx': "import Box from '@mui/material/Box'\nimport Tab from '@mui/material/Tab'\nimport Tabs from '@mui/material/Tabs'\nexport const A = () => <Box sx={{ p: 1 }} />\n",
  'src/ui/Tooltip.tsx': "import MuiTooltip from '@mui/material/Tooltip'\nimport Add from '@mui/icons-material/Add'\n",
  'src/pages/P.tsx': "import Tooltip from '@mui/material/Tooltip'\nexport const P = () => <div sx={{}} />\n",
  'src/types.d.ts': "import Box from '@mui/material/Box'\n",
}

test('reads a metric key with and without a scope', () => {
  deepEqual(parseMetric('import:@mui/material/Tooltip@!src/ui'), { kind: 'import', name: '@mui/material/Tooltip', scope: { prefix: 'src/ui', negate: true } })
  deepEqual(parseMetric('dep:@mui/material'), { kind: 'dep', name: '@mui/material', scope: null })
  deepEqual(parseMetric('pattern:sx@src/pages'), { kind: 'pattern', name: 'sx', scope: { prefix: 'src/pages', negate: false } })
  equal(parseMetric('count:sx'), null)
})

test('counts exact modules, prefixes, scopes, patterns and dependencies, and skips .d.ts files', () => {
  const steps = [{
    id: 'one',
    stage: '1',
    title: 'One',
    metrics: {
      'import:@mui/material/Tab': 0,
      'import:@mui/': 0,
      'import:@mui/material/Tooltip@!src/ui': 0,
      'import:@mui/material/Tooltip@src/ui': 0,
      'pattern:sx@src/pages': 0,
      'dep:@mui/material': 0,
      'dep:@emotion/react': 0,
    },
  }]
  const root = project(files, basePlan({ steps }))
  try {
    const { status, out } = exec(root, ['--json'])
    equal(status, 0)
    deepEqual(JSON.parse(out).values, {
      'import:@mui/material/Tab': 1,
      'import:@mui/': 6,
      'import:@mui/material/Tooltip@!src/ui': 1,
      'import:@mui/material/Tooltip@src/ui': 1,
      'pattern:sx@src/pages': 1,
      'dep:@mui/material': 1,
      'dep:@emotion/react': 0,
    })
  } finally {
    rmSync(root, { force: true, recursive: true })
  }
})

test('derives the state of each step and lists the ones that can start', () => {
  const steps = [
    { id: 'gone', stage: '1', title: 'Gone', after: [], metrics: { 'import:@mui/material/Select': 0 } },
    { id: 'moving', stage: '1', title: 'Moving', after: ['gone'], metrics: { 'import:@mui/material/Box': 0 } },
    { id: 'record', stage: '1', title: 'Record', after: [], evidence: 'what was decided' },
    { id: 'confirm', stage: '1', title: 'Confirm', after: [], evidence: 'what the owner confirmed', owner: 'work' },
    { id: 'accept', stage: '1', title: 'Accept', after: [], evidence: 'the screenshots looked at', owner: 'done' },
    { id: 'later', stage: '1', title: 'Later', after: ['record'], metrics: { 'import:@mui/material/Tabs': 0 } },
  ]
  const root = project(files, basePlan({ steps, baseline: { 'import:@mui/material/Box': 3, 'import:@mui/material/Select': 1 } }))
  try {
    const states = Object.fromEntries(JSON.parse(exec(root, ['--json']).out).steps.map((step) => [step.id, step.state]))
    deepEqual(states, { gone: 'done', moving: 'in progress', record: 'ready', confirm: 'ready', accept: 'ready', later: 'waiting' })
    const next = exec(root, ['--next']).out
    match(next, /moving/)
    match(next, /record: what was decided/)
    match(next, /confirm: Confirm \(owner\)\n.*\n\s+the owner does this step: an agent stops here and asks/)
    match(next, /accept: Accept \(owner\)\n.*\n\s+the owner marks this done: an agent does the work/)
    equal(next.includes('later'), false)
    equal(next.includes('gone'), false)
  } finally {
    rmSync(root, { force: true, recursive: true })
  }
})

test('the check fails on a count above its ceiling and on a module without a ceiling', () => {
  const ceilings = { 'import:@mui/icons-material/': 1, 'import:@mui/material/Box': 1, 'import:@mui/material/Tab': 1, 'import:@mui/material/Tooltip': 1, 'pattern:sx': 2 }
  const root = project(files, basePlan({ ceilings }))
  try {
    const { status, err } = exec(root, ['--check'])
    equal(status, 1)
    match(err, /import:@mui\/material\/Tooltip is 2, above its ceiling of 1/)
    match(err, /@mui\/material\/Tabs \(first in src\/a\.tsx\) has no ceiling/)
    equal(err.includes('icons-material'), false)
  } finally {
    rmSync(root, { force: true, recursive: true })
  }
})

test('the check fails on an evidence step marked done before its prerequisites', () => {
  const steps = [
    { id: 'first', stage: '1', title: 'First', evidence: 'x' },
    { id: 'second', stage: '1', title: 'Second', after: ['first'], evidence: 'y', done: 'decided on 2026-12-10' },
  ]
  const root = project({ 'src/a.ts': '' }, basePlan({ steps }))
  try {
    const { status, err } = exec(root, ['--check'])
    equal(status, 1)
    match(err, /"second" is marked done before first/)
  } finally {
    rmSync(root, { force: true, recursive: true })
  }
})

test('the ratchet lowers ceilings to the current counts and never raises one', () => {
  const ceilings = { 'import:@mui/material/Box': 4, 'import:@mui/material/Tooltip': 1 }
  const root = project(files, basePlan({ ceilings }))
  try {
    equal(exec(root, ['--ratchet']).status, 0)
    deepEqual(readPlan(root).ceilings, { 'import:@mui/material/Box': 1, 'import:@mui/material/Tooltip': 1 })
  } finally {
    rmSync(root, { force: true, recursive: true })
  }
})

test('finds broken plans: duplicate ids, unknown prerequisites, cycles, done or owner without evidence, undefined patterns', () => {
  const problems = planProblems(basePlan({
    steps: [
      { id: 'a', after: ['b'], evidence: 'x' },
      { id: 'b', after: ['a'], evidence: 'x' },
      { id: 'b', evidence: 'x' },
      { id: 'c', after: ['missing'], metrics: { 'pattern:nope': 0 }, done: 'yes' },
      { id: 'd' },
      { id: 'e', metrics: { 'pattern:sx': 0 }, owner: 'done' },
      { id: 'f', evidence: 'x', owner: true },
    ],
  }))
  match(problems.join('\n'), /"e" asks for no evidence, so the owner has nothing to mark done/)
  match(problems.join('\n'), /"f" has owner true; use "work" or "done"/)
  match(problems.join('\n'), /"b" is used twice/)
  match(problems.join('\n'), /unknown step "missing"/)
  match(problems.join('\n'), /wait for each other/)
  match(problems.join('\n'), /"c" asks for no evidence, so it cannot be marked done by hand/)
  match(problems.join('\n'), /pattern:nope" names an undefined pattern/)
  match(problems.join('\n'), /"d" has neither metrics nor evidence/)
})

test('rejects unknown options', () => {
  const root = project({ 'src/a.ts': '' }, basePlan())
  try {
    equal(exec(root, ['--nexy']).status, 2)
  } finally {
    rmSync(root, { force: true, recursive: true })
  }
})

test('counts every form that loads a module, including module augmentation, but not module names inside strings', () => {
  const source = [
    "import type { Theme } from '@mui/material/styles'",
    "export { default as Box } from '@mui/material/Box'",
    "import '@mui/material/styles'",
    'const lazy = () => import("@mui/material/Dialog")',
    'import {',
    '  alpha,',
    "} from '@mui/material/styles'",
    "export const hint = `import Add from '@mui/icons-material/Add'",
    "import Add from '@mui/icons-material/Add'`",
    "const row = { code: \"import Add from '@mui/icons-material/Add'\" }",
    "declare module '@mui/material/Button' {}",
  ].join('\n')
  const steps = [{ id: 'one', stage: '1', title: 'One', metrics: { 'import:@mui/': 0, 'import:@mui/material/styles': 0 } }]
  const root = project({ 'src/a.ts': source }, basePlan({ steps }))
  try {
    const { values } = JSON.parse(exec(root, ['--json']).out)
    deepEqual(values, { 'import:@mui/': 6, 'import:@mui/material/styles': 3 })
  } finally {
    rmSync(root, { force: true, recursive: true })
  }
})

test('a step with both counts and evidence is done only when the counts reach the targets and the evidence is written', () => {
  const steps = [
    { id: 'counted', stage: '1', title: 'Counted', metrics: { 'import:@mui/material/Select': 0 }, evidence: 'the review' },
    { id: 'recorded', stage: '1', title: 'Recorded', metrics: { 'import:@mui/material/Select': 0 }, evidence: 'the review', done: 'PR 70' },
    { id: 'early', stage: '1', title: 'Early', metrics: { 'import:@mui/material/Box': 0 }, evidence: 'the review', done: 'PR 71' },
  ]
  const root = project(files, basePlan({ steps }))
  try {
    const states = Object.fromEntries(JSON.parse(exec(root, ['--json']).out).steps.map((step) => [step.id, step.state]))
    deepEqual(states, { counted: 'ready', recorded: 'done', early: 'ready' })
  } finally {
    rmSync(root, { force: true, recursive: true })
  }
})

test('the strict check also fails on a count below its ceiling, and the plain check does not', () => {
  const ceilings = { 'import:@mui/icons-material/': 1, 'import:@mui/material/Box': 3, 'import:@mui/material/Tab': 1, 'import:@mui/material/Tabs': 1, 'import:@mui/material/Tooltip': 2, 'pattern:sx': 2 }
  const root = project(files, basePlan({ ceilings }))
  try {
    equal(exec(root, ['--check']).status, 0)
    const strict = exec(root, ['--check', '--strict'])
    equal(strict.status, 1)
    match(strict.err, /import:@mui\/material\/Box is 1, below its ceiling of 3: run npm run migration:progress -- --ratchet/)
  } finally {
    rmSync(root, { force: true, recursive: true })
  }
})

test('shows the codemod named after a step when it exists', () => {
  const steps = [
    { id: 'with', stage: '1', title: 'With', metrics: { 'import:@mui/material/Box': 0 } },
    { id: 'without', stage: '1', title: 'Without', metrics: { 'import:@mui/material/Tab': 0 } },
  ]
  const root = project({ ...files, 'scripts/migration/codemods/with.mjs': '' }, basePlan({ steps }))
  try {
    const next = exec(root, ['--next']).out
    match(next, /with: With\n.*\n\s+codemod: node scripts\/migration\/codemods\/with\.mjs/)
    equal(JSON.parse(exec(root, ['--json']).out).steps[1].codemod, null)
  } finally {
    rmSync(root, { force: true, recursive: true })
  }
})
