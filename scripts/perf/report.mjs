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
    `${meta.startedAt}. Fixture client on generated data (${meta.data.diffLines}-line first file, ${meta.data.files} more files, ${meta.data.threads} threads), production build without minifying, headless Microsoft Edge at 1280×840, CPU slowed ${meta.cpu}×${meta.lowMemory ? ', memory pressure simulated (`&lowMemory`)' : ''}. ${meta.runs} runs per target; medians. Targets: ${meta.targets.map((t) => (t.sha ? `${t.target} (${t.sha})` : `${t.target} (HEAD ${meta.head}${meta.dirty ? ' with uncommitted changes' : ''})`)).join(', ')}.`,
    '',
  ]
  const failures = records.filter((r) => r.failure)
  const busy = records.map((r) => r.machineBusyPct)
  lines.push(`Machine busy during runs: ${Math.min(...busy)}–${Math.max(...busy)}% (median ${median(busy)}%). ${failures.length ? `**${failures.length} run(s) failed**; see results.jsonl.` : 'No run failed.'}`)
  const ran = records.filter((r) => !r.failure)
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
