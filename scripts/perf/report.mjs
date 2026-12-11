// Writes report.md for a folder made by run.mjs, from its meta.json and results.jsonl.
//   node scripts/perf/report.mjs <folder>
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { median, summarize } from './stats.mjs'

// What each step's numbers mean, and which numbers the report shows. results.jsonl has them all.
const STEPS = {
  load: 'Page load (cond0: the MR list shows; settled: no long task for 1.5 s after it). Main thread and DOM numbers count from the start.',
  openMr: 'Click on the MR in the list (cond0: its title shows)',
  changes: 'Click on the Changes tab (cond0: tab selected, cond1: first rows, cond2: first file highlighted from its first row to its last rendered row; – on older commits that cannot tell)',
  scrollDiff: 'Scrolling the diff down 20 × 900 px, one step every 50 ms',
  discussion: 'Click on the Discussion tab (cond0: its content shows)',
  scrollDiscussion: 'Scrolling the discussion up 20 × 900 px, one step every 50 ms',
  returnChanges: 'Click back to the Changes tab (cond0: tab selected, cond1: first rows)',
  returnDiscussion: 'Click back to the Discussion tab, shown before (cond0: its content shows)',
  changesAgain: 'Click back to the Changes tab once more (cond0: tab selected, cond1: first rows)',
  backToList: 'Back from the MR to the list (cond0: the list shows)',
  openOtherMr: 'Click on a second MR in the list (cond0: its title shows)',
  switchMr: 'Click on the first MR in the sidebar, kept since it was shown (cond0: its title, cond1: Changes tab selected, cond2: first rows)',
  switchOtherMr: 'Click on the second MR in the sidebar (cond0: its title shows)',
  switchMrAgain: 'Click on the first MR in the sidebar once more (as switchMr)',
  end: 'Left on the page after a forced garbage collection',
}
const SHOWN = {
  settledMs: 'settled (ms)',
  cond0Ms: 'cond0 (ms)',
  cond1Ms: 'cond1 (ms)',
  cond2Ms: 'cond2 (ms)',
  frameP95: 'frame p95 (ms)',
  frameP99: 'frame p99 (ms)',
  frameMax: 'longest frame (ms)',
  droppedPct: 'dropped frames (%)',
  longTaskTotalMs: 'long tasks, total (ms)',
  loafBlockingMs: 'LoAF blocking (ms)',
  speedCheckMs: 'speed check just before (ms)',
  taskMs: 'main thread busy (ms)',
  threadMs: 'main thread CPU (ms)',
  processMs: 'renderer CPU (ms)',
  scriptMs: 'script (ms)',
  layoutMs: 'layout (ms)',
  styleMs: 'style (ms)',
  nodes: 'DOM nodes',
  heapMB: 'JS heap (MB)',
}
// Steps whose numbers are about smoothness show frame times; the others show response times.
const SCROLL_STEPS = new Set(['scrollDiff', 'scrollDiscussion'])
const skip = (step, metric) =>
  (SCROLL_STEPS.has(step) && /^(settledMs|cond\dMs)$/.test(metric))
  || (!SCROLL_STEPS.has(step) && step !== 'end' && /^frameP(95|99)$/.test(metric))
  // Frames are not recorded during page load.
  || (step === 'load' && /^(frame|dropped)/.test(metric))

const format = (v) => (v === null || v === undefined ? '–' : Math.abs(v) >= 100 ? Math.round(v).toLocaleString('en-US') : Number(v.toFixed(1)).toString())

/**
 * The steps that began while the page ran much slower than usual: their speed check, the same
 * computation run just before every step, took over SLOW_CHECK times its median for that step.
 */
const SLOW_CHECK = 1.5
function speedCheckLines(ran) {
  const checks = ran.flatMap((r) => Object.entries(r.steps).filter(([, s]) => typeof s?.speedCheckMs === 'number').map(([step, s]) => ({ r, step, ms: s.speedCheckMs })))
  if (!checks.length) return ['No speed check was recorded.']
  const medianOf = {}
  for (const step of new Set(checks.map((c) => c.step))) medianOf[step] = median(checks.filter((c) => c.step === step).map((c) => c.ms))
  const slow = checks.filter((c) => c.ms > SLOW_CHECK * medianOf[c.step])
  const all = checks.map((c) => c.ms)
  const head = `Speed check before each step: ${format(Math.min(...all))}–${format(Math.max(...all))} ms (median ${format(median(all))} ms).`
  if (!slow.length) return [`${head} No step began while the page ran over ${SLOW_CHECK}× slower than usual.`]
  const list = slow.slice(0, 12).map((c) => `${c.r.target} #${c.r.pair} ${c.step} (${(c.ms / medianOf[c.step]).toFixed(1)}×)`).join(', ')
  return [`${head} **${slow.length} step(s) began while the page ran over ${SLOW_CHECK}× slower than usual** for that step: ${list}${slow.length > 12 ? ', …' : ''}. Their numbers may be high because of other work on the PC or an uneven CPU slowdown; when a comparison depends on them, measure again.`]
}

/**
 * With --render-audit: for each target, where the wasted renders of a step started and which
 * components rendered for nothing, per run on average. Each run keeps its 20 origins and 40
 * components with the most wasted time (run.mjs).
 */
const AUDIT_SHOWN = 12
const ORIGINS_SHOWN = 8
const HEAVY_SHOWN = 8
function renderLines(step, ran, targets, label) {
  const lines = []
  for (const target of targets) {
    const audits = ran.filter((r) => r.target === target).map((r) => r.steps[step]?.renders).filter(Boolean)
    if (!audits.length) continue
    const n = audits.length
    const mean = (pick) => format(audits.reduce((total, a) => total + pick(a), 0) / n)
    const byName = new Map()
    for (const a of audits) {
      for (const c of a.components) {
        const s = byName.get(c.name) ?? { name: c.name, renders: 0, parent: 0, identity: 0, wasted: 0, wastedMs: 0, keys: {}, path: c.path }
        for (const key of ['renders', 'parent', 'identity', 'wasted', 'wastedMs']) s[key] += c[key]
        for (const [key, count] of Object.entries(c.identityKeys)) s.keys[key] = (s.keys[key] ?? 0) + count
        byName.set(c.name, s)
      }
    }
    const wasted = [...byName.values()].filter((s) => s.wasted > 0).sort((a, b) => b.wastedMs - a.wastedMs || b.wasted - a.wasted).slice(0, AUDIT_SHOWN)
    lines.push('', `**Renders on ${label(target)}**, per run (${n} runs): ${mean((a) => a.commits)} commits, ${mean((a) => a.rendered)} renders and ${mean((a) => a.mounts)} mounts, of which ${mean((a) => a.wasted)} renders were wasted.${audits.some((a) => !a.timed) ? ' Renders were not timed in this build.' : ''}`)
    const kinds = new Map()
    for (const a of audits) {
      for (const [kind, k] of Object.entries(a.discarded?.kinds ?? {})) {
        const s = kinds.get(kind) ?? { count: 0, ms: 0 }
        s.count += k.count
        s.ms += k.ms
        kinds.set(kind, s)
      }
    }
    const thrown = [...kinds].sort((a, b) => b[1].ms - a[1].ms).map(([kind, k]) => `${kind} ${format(k.count / n)} (${format(k.ms / n)} ms)`)
    lines.push('', `Renders React threw away before a commit, per run: ${thrown.length ? thrown.join(', ') : 'none'}.`)
    const heavyByName = new Map()
    for (const a of audits) {
      for (const c of a.heavy ?? []) {
        const s = heavyByName.get(c.name) ?? { name: c.name, renders: 0, mounts: 0, neededMs: 0, selfMs: 0, path: c.path }
        for (const key of ['renders', 'mounts', 'neededMs', 'selfMs']) s[key] += c[key]
        heavyByName.set(c.name, s)
      }
    }
    const heavy = [...heavyByName.values()].sort((a, b) => b.neededMs - a.neededMs).slice(0, HEAVY_SHOWN)
    if (heavy.length) {
      lines.push('', 'Needed renders that took the most time: renders that were not wasted, and mounts.', '', '| component | renders | mounts | needed (ms) | all (ms) | where |', '| --- | --- | --- | --- | --- | --- |')
      for (const s of heavy) lines.push(`| ${s.name} | ${format(s.renders / n)} | ${format(s.mounts / n)} | ${format(s.neededMs / n)} | ${format(s.selfMs / n)} | ${s.path || '–'} |`)
    }
    if (!wasted.length) continue
    const byOrigin = new Map()
    for (const a of audits) {
      for (const o of a.origins ?? []) {
        const s = byOrigin.get(o.origin) ?? { origin: o.origin, wasted: 0, wastedMs: 0 }
        s.wasted += o.wasted
        s.wastedMs += o.wastedMs
        byOrigin.set(o.origin, s)
      }
    }
    const origins = [...byOrigin.values()].sort((a, b) => b.wastedMs - a.wastedMs || b.wasted - a.wasted).slice(0, ORIGINS_SHOWN)
    if (origins.length) {
      lines.push('', 'Where they started: the nearest component above that rendered for a reason (its own state, a context, a prop with a new value, or appearing).', '', '| started at | wasted renders below | wasted (ms) |', '| --- | --- | --- |')
      for (const o of origins) lines.push(`| ${o.origin} | ${format(o.wasted / n)} | ${format(o.wastedMs / n)} |`)
    }
    lines.push('', '| component | renders | wasted: parent rendered | wasted: same content | wasted (ms) | props passed as new objects with the same content | where |', '| --- | --- | --- | --- | --- | --- | --- |')
    for (const s of wasted) {
      const keys = Object.entries(s.keys).sort((a, b) => b[1] - a[1]).map(([key, count]) => `${key} ${format(count / n)}`).join(', ')
      lines.push(`| ${s.name} | ${format(s.renders / n)} | ${format(s.parent / n)} | ${format(s.identity / n)} | ${format(s.wastedMs / n)} | ${keys || '–'} | ${s.path || '–'} |`)
    }
  }
  return lines
}

export function writeReport(folder) {
  const meta = JSON.parse(fs.readFileSync(path.join(folder, 'meta.json'), 'utf8'))
  const records = fs.readFileSync(path.join(folder, 'results.jsonl'), 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line))
  const { targets, rows } = summarize(records, meta.targets.map((t) => t.target))
  const label = (target) => {
    const sha = meta.targets.find((t) => t.target === target)?.sha
    return sha ? `${target} (${sha})` : target
  }
  const lines = [
    '# Screen performance',
    '',
    `${meta.startedAt}. Fixture client on generated data (${meta.data.diffLines}-line first file, ${meta.data.files} more files, ${meta.data.threads} threads), production build without minifying, headless Microsoft Edge at 1280×840, CPU slowed ${meta.cpu}×${meta.lowMemory ? ', memory pressure simulated (`&lowMemory`)' : ''}${meta.highPriority ? ', test browser at High priority without power throttling (`--high-priority`)' : ''}${meta.switchSteps === false ? ', without the switching steps (`--no-switch`)' : ''}. ${meta.runs} runs per target; medians. Targets: ${meta.targets.map((t) => (t.sha ? `${t.target} (${t.sha})` : `${t.target} (HEAD ${meta.head}${meta.dirty ? ' with uncommitted changes' : ''})`)).join(', ')}.`,
    '',
  ]
  const failures = records.filter((r) => r.failure)
  const busy = records.map((r) => r.machineBusyPct)
  lines.push(`Machine busy during runs: ${Math.min(...busy)}–${Math.max(...busy)}% (median ${median(busy)}%). ${failures.length ? `**${failures.length} run(s) failed**; see results.jsonl.` : 'No run failed.'}`)
  const ran = records.filter((r) => !r.failure)
  if (meta.renderAudit) lines.push('', '**Render audit on (`--render-audit`)**: React\'s profiling build, and the audit going through the rendered components after each commit. The times include both and are not comparable with a run without it. Each step lists the renders React threw away before a commit, the needed renders that took the most time, and the components with wasted renders: those that rendered while nothing they receive changed, or with only new objects or functions of the same content.')
  if (meta.autoRefresh) lines.push('', '自動更新 (auto refresh) was left on: open reviews are read again every 60 s, which may fall inside a step.')
  else if (ran.length) {
    const off = ran.filter((r) => r.autoRefreshOffReads > 0).length
    lines.push('', off === ran.length ? `自動更新 (auto refresh) was off in every run.` : `**自動更新 (auto refresh) could not be switched off in ${ran.length - off} of ${ran.length} runs**: their builds store the setting elsewhere, so reads every 60 s may fall inside a step.`)
  }
  const modes = (m) => (!m ? 'not read' : m.error ? `not read (${m.error})` : `web ${m.web ? 'on' : 'off'}, native ${m.native ? 'on' : 'off'}`)
  const a11y = meta.accessibility
  if (a11y) {
    const on = a11y.before?.web || a11y.after?.web
    lines.push('', `Accessibility (edge://accessibility) before the runs: ${modes(a11y.before)}; after them: ${modes(a11y.after)}.${on ? ' **Web accessibility was on at least part of the time: the numbers include updating the accessibility tree.**' : ''}`)
  }
  lines.push('', ...speedCheckLines(ran))
  const errors = records.flatMap((r) => r.errors ?? [])
  if (errors.length) lines.push('', `Page errors: ${[...new Set(errors)].slice(0, 5).map((e) => `\`${e.split('\n')[0]}\``).join(', ')}`)
  const others = targets.slice(1)
  for (const step of Object.keys(STEPS).filter((s) => rows.some((r) => r.step === s))) {
    lines.push('', `## ${step}`, '', STEPS[step], '')
    const header = ['', ...targets.map(label), ...others.map((t) => `${t} ÷ ${targets[0]} (lower/higher/pairs)`)]
    lines.push(`| ${header.join(' | ')} |`, `| ${header.map(() => '---').join(' | ')} |`)
    for (const [metric, name] of Object.entries(SHOWN)) {
      const row = rows.find((r) => r.step === step && r.metric === metric)
      if (!row || skip(step, metric)) continue
      const versus = others.map((t) => {
        const v = row.versus?.[t]
        return v && v.ratio !== null ? `${v.ratio.toFixed(2)} (${v.lower}/${v.higher}/${v.pairs})` : '–'
      })
      lines.push(`| ${name} | ${targets.map((t) => format(row.medians[t])).join(' | ')}${versus.length ? ` | ${versus.join(' | ')}` : ''} |`)
    }
    if (meta.renderAudit) lines.push(...renderLines(step, ran, targets, label))
  }
  const text = lines.join('\n') + '\n'
  fs.writeFileSync(path.join(folder, 'report.md'), text)
  return text
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const folder = process.argv[2]
  if (!folder) throw new Error('usage: node scripts/perf/report.mjs <folder>')
  console.log(writeReport(path.resolve(folder)))
}
