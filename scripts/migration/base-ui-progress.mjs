import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

import ts from 'typescript'

// Tracks the MUI → Base UI migration from the code. See docs/base-ui-migration.md "Tracking progress".
// The plan file holds the steps, the baseline and the ceilings; every count is measured here, never typed in.

const SOURCE = /\.(?:ts|tsx)$/
const TRACKED_MODULE = /^@(?:mui|emotion)\//
const METRIC = /^(import|pattern|dep):(.+?)(?:@(!?)(src(?:\/[^@]*)?))?$/

export function parseMetric(key) {
  const match = METRIC.exec(key)
  if (!match) return null
  const [, kind, name, negate, prefix] = match
  return { kind, name, scope: prefix ? { prefix: prefix.replace(/\/$/, ''), negate: negate === '!' } : null }
}

function inScope(file, scope) {
  if (!scope) return true
  const inside = file === scope.prefix || file.startsWith(`${scope.prefix}/`)
  return scope.negate ? !inside : inside
}

function moduleMatches(module, name) {
  return name.endsWith('/') ? module.startsWith(name) : module === name
}

// TypeScript's own scanner finds every statement that loads a module (import, import type, export … from, a bare
// import, a dynamic import()) and skips module names inside strings and template strings, such as fixture text.
const importsOf = (text) => ts.preProcessFile(text, true, true).importedFiles.map((file) => file.fileName)

export function scanSources(root, dir = 'src') {
  const files = []
  const walk = (absolute) => {
    for (const entry of readdirSync(absolute, { withFileTypes: true })) {
      const path = join(absolute, entry.name)
      if (entry.isDirectory()) walk(path)
      else if (SOURCE.test(entry.name) && !entry.name.endsWith('.d.ts')) {
        const text = readFileSync(path, 'utf8')
        files.push({ path: relative(root, path).split(sep).join('/'), imports: importsOf(text), text })
      }
    }
  }
  walk(join(root, dir))
  return files.sort((a, b) => a.path.localeCompare(b.path))
}

export function readPackage(root) {
  return JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
}

export function measure(key, { files, plan, pkg }) {
  const metric = parseMetric(key)
  if (!metric) throw new Error(`Unreadable metric "${key}"`)
  if (metric.kind === 'dep') {
    return pkg.dependencies?.[metric.name] || pkg.devDependencies?.[metric.name] ? 1 : 0
  }
  const scoped = files.filter((file) => inScope(file.path, metric.scope))
  if (metric.kind === 'import') {
    return scoped.reduce((sum, file) => sum + file.imports.filter((module) => moduleMatches(module, metric.name)).length, 0)
  }
  const source = plan.patterns?.[metric.name]
  if (source === undefined) throw new Error(`Metric "${key}" names a pattern the plan does not define`)
  const pattern = new RegExp(source, 'g')
  return scoped.reduce((sum, file) => sum + (file.text.match(pattern)?.length ?? 0), 0)
}

function metricKeys(plan) {
  const keys = new Set(Object.keys(plan.ceilings ?? {}))
  for (const step of plan.steps ?? []) for (const key of Object.keys(step.metrics ?? {})) keys.add(key)
  return [...keys]
}

// Problems in the plan file itself. A plan with problems is not evaluated further.
export function planProblems(plan) {
  const problems = []
  const ids = new Set()
  for (const step of plan.steps ?? []) {
    if (!step.id) problems.push(`A step has no id: ${JSON.stringify(step).slice(0, 80)}`)
    else if (ids.has(step.id)) problems.push(`Step id "${step.id}" is used twice`)
    ids.add(step.id)
    const measured = step.metrics && Object.keys(step.metrics).length > 0
    if (!measured && !step.evidence) problems.push(`Step "${step.id}" has neither metrics nor evidence`)
    if (!step.evidence && step.done !== undefined) problems.push(`Step "${step.id}" asks for no evidence, so it cannot be marked done by hand`)
    if (!step.evidence && step.owner) problems.push(`Step "${step.id}" asks for no evidence, so the owner has nothing to mark done`)
    if (step.owner !== undefined && !OWNER_NOTES[step.owner]) problems.push(`Step "${step.id}" has owner ${JSON.stringify(step.owner)}; use "work" or "done"`)
  }
  for (const step of plan.steps ?? []) {
    for (const before of step.after ?? []) if (!ids.has(before)) problems.push(`Step "${step.id}" waits for unknown step "${before}"`)
  }
  for (const key of metricKeys(plan)) {
    const metric = parseMetric(key)
    if (!metric) problems.push(`Unreadable metric "${key}"`)
    else if (metric.kind === 'pattern' && plan.patterns?.[metric.name] === undefined) problems.push(`Metric "${key}" names an undefined pattern`)
  }
  const byId = new Map()
  for (const step of plan.steps ?? []) if (!byId.has(step.id)) byId.set(step.id, step)
  const state = new Map()
  const visit = (id, trail) => {
    if (state.get(id) === 'done') return
    if (state.get(id) === 'open') {
      problems.push(`Steps wait for each other: ${[...trail, id].join(' → ')}`)
      return
    }
    state.set(id, 'open')
    for (const before of byId.get(id)?.after ?? []) if (byId.has(before)) visit(before, [...trail, id])
    state.set(id, 'done')
  }
  for (const id of byId.keys()) visit(id, [])
  return problems
}

export function evaluate(plan, context) {
  const values = new Map(metricKeys(plan).map((key) => [key, measure(key, context)]))
  const done = new Map()
  for (const step of plan.steps) {
    const measured = Object.entries(step.metrics ?? {})
    const reached = measured.every(([key, target]) => values.get(key) <= target)
    const recorded = !step.evidence || (typeof step.done === 'string' && step.done.trim() !== '')
    done.set(step.id, reached && recorded)
  }
  const steps = plan.steps.map((step) => {
    const metrics = Object.entries(step.metrics ?? {}).map(([key, target]) => ({
      key,
      baseline: plan.baseline?.[key] ?? null,
      current: values.get(key),
      target,
    }))
    const waitingFor = (step.after ?? []).filter((id) => !done.get(id))
    const moved = metrics.some((metric) => metric.baseline !== null && metric.current < metric.baseline)
    const state = done.get(step.id) ? 'done' : waitingFor.length > 0 ? 'waiting' : moved ? 'in progress' : 'ready'
    const codemod = `scripts/migration/codemods/${step.id}.mjs`
    return {
      id: step.id,
      stage: step.stage,
      title: step.title,
      owner: step.owner ?? null,
      state,
      waitingFor,
      metrics,
      evidence: step.evidence ?? null,
      done: step.done ?? null,
      codemod: existsSync(join(context.root, codemod)) ? codemod : null,
    }
  })
  return { values, steps }
}

// strict: also fail on a count below its ceiling, so a step cannot be committed without --ratchet.
// CI runs without it, because two merged branches can leave a count below a ceiling that neither of them saw.
export function checkProblems(plan, context, report, { strict = false } = {}) {
  const problems = []
  for (const [key, ceiling] of Object.entries(plan.ceilings ?? {})) {
    const current = report.values.get(key)
    if (current > ceiling) problems.push(`${key} is ${current}, above its ceiling of ${ceiling}`)
    else if (strict && current < ceiling) problems.push(`${key} is ${current}, below its ceiling of ${ceiling}: run npm run migration:progress -- --ratchet`)
  }
  const importCeilings = Object.keys(plan.ceilings ?? {}).map(parseMetric).filter((metric) => metric?.kind === 'import')
  const untracked = new Map()
  for (const file of context.files) {
    for (const module of file.imports) {
      if (TRACKED_MODULE.test(module) && !importCeilings.some((metric) => moduleMatches(module, metric.name))) {
        if (!untracked.has(module)) untracked.set(module, file.path)
      }
    }
  }
  for (const [module, file] of untracked) problems.push(`${module} (first in ${file}) has no ceiling in the plan`)
  for (const step of report.steps) {
    if (step.state === 'done' && step.metrics.length === 0 && step.waitingFor.length > 0) {
      problems.push(`Step "${step.id}" is marked done before ${step.waitingFor.join(', ')}`)
    }
  }
  return problems
}

export function ratchet(plan, report) {
  const lowered = []
  for (const [key, ceiling] of Object.entries(plan.ceilings ?? {})) {
    const current = report.values.get(key)
    if (current < ceiling) {
      plan.ceilings[key] = current
      lowered.push(`${key}: ${ceiling} → ${current}`)
    }
  }
  return lowered
}

// Records the baseline of metrics that have none, such as those of a step added later. Never overwrites one.
export function fillBaseline(plan, report) {
  plan.baseline ??= {}
  const added = []
  for (const [key, value] of report.values) {
    if (plan.baseline[key] === undefined) {
      plan.baseline[key] = value
      added.push(`${key}: ${value}`)
    }
  }
  return added
}

// owner "work": the step itself is the owner's. owner "done": an agent does the work, the owner records the acceptance.
const OWNER_NOTES = {
  work: 'the owner does this step: an agent stops here and asks',
  done: 'the owner marks this done: an agent does the work and the gates, leaves done empty and hands over',
}

const MARK = { done: '[x]', 'in progress': '[~]', ready: '[ ]', waiting: '[-]' }

export function formatReport(plan, report, { onlyNext = false } = {}) {
  const lines = []
  const steps = onlyNext ? report.steps.filter((step) => step.state === 'ready' || step.state === 'in progress') : report.steps
  if (!onlyNext) {
    const finished = report.steps.filter((step) => step.state === 'done').length
    lines.push(`Steps done: ${finished} of ${report.steps.length}`)
    const total = 'import:@mui/'
    if (report.values.has(total)) lines.push(`MUI imports: ${plan.baseline?.[total] ?? '?'} at the start, ${report.values.get(total)} now`)
    lines.push('Marks: [x] done, [~] in progress, [ ] can start, [-] waiting for another step, (owner) only the owner marks it done')
  }
  for (const stage of plan.stages ?? []) {
    const inStage = steps.filter((step) => step.stage === stage.id)
    if (inStage.length === 0) continue
    const finished = inStage.filter((step) => step.state === 'done').length
    lines.push('', onlyNext ? stage.title : `${stage.title} (${finished}/${inStage.length})`)
    for (const step of inStage) {
      lines.push(`  ${MARK[step.state]} ${step.id}: ${step.title}${step.owner ? ' (owner)' : ''}`)
      if (step.state === 'waiting' && !onlyNext) lines.push(`      waits for ${step.waitingFor.join(', ')}`)
      if (step.state === 'done') continue
      for (const metric of step.metrics) {
        if (metric.current <= metric.target) continue
        lines.push(`      ${metric.key}: ${metric.baseline ?? '?'} at the start, ${metric.current} now, target ${metric.target}`)
      }
      if (step.codemod && onlyNext) lines.push(`      codemod: node ${step.codemod}`)
      if (step.evidence && onlyNext) lines.push(`      record: ${step.evidence}`)
      if (step.owner && onlyNext) lines.push(`      ${OWNER_NOTES[step.owner]}`)
    }
  }
  if (onlyNext && steps.length === 0) lines.push('No step can start now.')
  return lines.join('\n')
}

const DEFAULT_PLAN = 'scripts/migration/base-ui-plan.json'
const USAGE = `Usage: node scripts/migration/base-ui-progress.mjs [--next | --check [--strict] | --ratchet | --baseline] [--json]
  (no option)  every step with its state and remaining counts
  --next       the steps that can start now
  --check      fail on a count above its ceiling, an untracked MUI or Emotion module, or a broken plan
  --strict     with --check, also fail on a count below its ceiling (a step not yet ratcheted)
  --ratchet    lower each ceiling to its current count (never raises one)
  --baseline   record the starting count of metrics that have none
  --json       print the report as JSON`

export function run(argv, { root, planPath = DEFAULT_PLAN, out = console.log, err = console.error } = {}) {
  const flags = new Set(argv)
  const known = ['--next', '--check', '--strict', '--ratchet', '--baseline', '--json', '--help']
  const unknown = argv.filter((arg) => !known.includes(arg))
  if (unknown.length > 0 || flags.has('--help')) {
    ;(unknown.length > 0 ? err : out)(USAGE)
    return unknown.length > 0 ? 2 : 0
  }
  const planFile = resolve(root, planPath)
  const plan = JSON.parse(readFileSync(planFile, 'utf8'))
  const save = () => writeFileSync(planFile, `${JSON.stringify(plan, null, 2)}\n`)
  const problems = planProblems(plan)
  if (problems.length > 0) {
    err(`The plan file ${planPath} has problems:\n${problems.map((problem) => `  - ${problem}`).join('\n')}`)
    return 1
  }
  const context = { root, files: scanSources(root), pkg: readPackage(root), plan }
  const report = evaluate(plan, context)
  if (flags.has('--baseline')) {
    const added = fillBaseline(plan, report)
    save()
    out(added.length > 0 ? `Recorded the baseline of:\n${added.map((line) => `  ${line}`).join('\n')}` : 'Every metric already has a baseline.')
    return 0
  }
  if (flags.has('--ratchet')) {
    const lowered = ratchet(plan, report)
    if (lowered.length > 0) save()
    out(lowered.length > 0 ? `Lowered:\n${lowered.map((line) => `  ${line}`).join('\n')}` : 'No count went below its ceiling.')
    return 0
  }
  if (flags.has('--check')) {
    const found = checkProblems(plan, context, report, { strict: flags.has('--strict') })
    if (found.length > 0) {
      err(`Migration check failed (docs/base-ui-migration.md, D8):\n${found.map((problem) => `  - ${problem}`).join('\n')}`)
      return 1
    }
    out('Migration check passed.')
    return 0
  }
  if (flags.has('--json')) {
    const steps = flags.has('--next') ? report.steps.filter((step) => step.state === 'ready' || step.state === 'in progress') : report.steps
    out(JSON.stringify({ values: Object.fromEntries(report.values), steps }, null, 2))
    return 0
  }
  out(formatReport(plan, report, { onlyNext: flags.has('--next') }))
  return 0
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
  process.exit(run(process.argv.slice(2), { root }))
}
