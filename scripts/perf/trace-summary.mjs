// Summarizes Chromium traces saved by `npm run perf -- --trace`: where the renderer's main thread
// spent its time (self time by trace event, such as Layout or UpdateLayoutTree) and which
// JavaScript functions took it (self and total time from the CPU samples).
//
//   node scripts/perf/trace-summary.mjs <trace.json>... [--top 25] [--timeline 15]
//
// With several traces, the times are the mean per trace. --timeline <ms> lists instead, for one
// trace, each main thread task of at least that many ms: when it started (from the first task),
// how long it took, and the events and functions that took most of it.
import fs from 'node:fs'
import path from 'node:path'
import { parseArgs } from 'node:util'

const { values: args, positionals: files } = parseArgs({ allowPositionals: true, options: { top: { type: 'string', default: '25' }, timeline: { type: 'string' } } })
const top = Number(args.top)

const events = new Map()
const selfFns = new Map()
const totalFns = new Map()
let mainBusy = 0
const add = (map, key, ms) => map.set(key, (map.get(key) ?? 0) + ms)

for (const file of files) {
  const { traceEvents } = JSON.parse(fs.readFileSync(file, 'utf8'))
  // The page's main thread: the renderer main thread with the most events.
  const mains = traceEvents.filter((e) => e.ph === 'M' && e.name === 'thread_name' && e.args?.name === 'CrRendererMain').map((e) => `${e.pid}:${e.tid}`)
  const counts = new Map(mains.map((k) => [k, 0]))
  for (const e of traceEvents) { const k = `${e.pid}:${e.tid}`; if (counts.has(k)) counts.set(k, counts.get(k) + 1) }
  const main = [...counts].sort((a, b) => b[1] - a[1])[0]?.[0]
  if (!main) continue
  const [pid, tid] = main.split(':').map(Number)
  if (args.timeline) { timeline(traceEvents, pid, tid, Number(args.timeline)); process.exit(0) }

  // Self time of the complete events on the main thread, nested by time.
  const xs = traceEvents.filter((e) => e.pid === pid && e.tid === tid && e.ph === 'X' && e.dur !== undefined).sort((a, b) => a.ts - b.ts || b.dur - a.dur)
  const stack = []
  const self = new Map()
  for (const e of xs) {
    while (stack.length && stack.at(-1).ts + stack.at(-1).dur <= e.ts) stack.pop()
    const parent = stack.at(-1)
    if (parent) self.set(parent, (self.get(parent) ?? parent.dur) - e.dur)
    else if (e.name === 'RunTask' || e.name === 'ThreadControllerImpl::RunTask') mainBusy += e.dur / 1000
    stack.push(e)
  }
  for (const e of xs) add(events, e.name, Math.max(0, self.get(e) ?? e.dur) / 1000)

  // CPU samples of the page's thread.
  const nodes = new Map()
  for (const e of traceEvents) {
    if (e.name !== 'ProfileChunk' || e.pid !== pid) continue
    const profile = e.args?.data?.cpuProfile
    if (!profile) continue
    for (const node of profile.nodes ?? []) nodes.set(node.id, node)
    const deltas = e.args.data.timeDeltas ?? []
    ;(profile.samples ?? []).forEach((id, i) => {
      const ms = (deltas[i + 1] ?? deltas[i] ?? 0) / 1000
      const node = nodes.get(id)
      if (!node) return
      add(selfFns, label(node), ms)
      const seen = new Set()
      for (let n = node; n; n = nodes.get(n.parent)) {
        const key = label(n)
        if (!seen.has(key)) { seen.add(key); add(totalFns, key, ms) }
      }
    })
  }
}

function label(node) {
  const { functionName, url, lineNumber } = node.callFrame
  const file = url ? path.basename(url.split('?')[0]) : ''
  return `${functionName || '(anonymous)'}${file ? ` ${file}:${lineNumber + 1}` : ''}`
}

const n = files.length || 1
const table = (title, map) => {
  console.log(`\n${title}`)
  for (const [key, ms] of [...map].sort((a, b) => b[1] - a[1]).slice(0, top)) console.log(`${(ms / n).toFixed(1).padStart(9)} ms  ${key}`)
}
console.log(`traces: ${files.length}, main thread busy (top-level tasks): ${(mainBusy / n).toFixed(1)} ms per trace`)
table('Main thread self time by trace event', events)
table('JS self time by function', selfFns)
table('JS total time by function', new Map([...totalFns].filter(([k]) => !/^\((root|program|idle)\)/.test(k))))

/** The main thread's tasks of at least `minMs`, with what took most of each. */
function timeline(traceEvents, pid, tid, minMs) {
  const xs = traceEvents.filter((e) => e.pid === pid && e.tid === tid && e.ph === 'X' && e.dur !== undefined).sort((a, b) => a.ts - b.ts || b.dur - a.dur)
  const tasks = xs.filter((e) => e.name === 'RunTask' || e.name === 'ThreadControllerImpl::RunTask')
  const top = []
  let end = 0
  for (const task of tasks) if (task.ts >= end) { top.push(task); end = task.ts + task.dur }
  const t0 = top[0]?.ts ?? 0
  // CPU samples with their times, to name the functions inside each task.
  const nodes = new Map()
  const samples = []
  for (const e of traceEvents) {
    if (e.name === 'Profile' && e.pid === pid) samples.start = e.args?.data?.startTime
    if (e.name !== 'ProfileChunk' || e.pid !== pid) continue
    const profile = e.args?.data?.cpuProfile
    if (!profile) continue
    for (const node of profile.nodes ?? []) nodes.set(node.id, node)
    let ts = samples.length ? samples.at(-1).ts : samples.start ?? 0
    ;(profile.samples ?? []).forEach((id, i) => { ts += e.args.data.timeDeltas?.[i] ?? 0; samples.push({ id, ts }) })
  }
  for (const task of top) {
    if (task.dur / 1000 < minMs) continue
    const inside = xs.filter((e) => e !== task && e.ts >= task.ts && e.ts + e.dur <= task.ts + task.dur)
    const byName = new Map()
    for (const e of inside) if (['Layout', 'UpdateLayoutTree', 'Paint', 'PrePaint', 'Commit', 'Layerize', 'FunctionCall', 'EventDispatch', 'FireAnimationFrame', 'FireIdleCallback', 'TimerFire', 'ParseHTML', 'EvaluateScript', 'v8.compile', 'MajorGC', 'MinorGC'].includes(e.name)) add(byName, e.name, e.dur / 1000)
    const fns = new Map()
    for (const sample of samples) if (sample.ts >= task.ts && sample.ts <= task.ts + task.dur) { const node = nodes.get(sample.id); if (node) add(fns, label(node), 1) }
    const named = [...byName].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k, v]) => `${k} ${v.toFixed(0)}`).join(', ')
    const hot = [...fns].filter(([k]) => !/^\((idle|program|root)\)/.test(k)).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, v]) => `${k} ×${v}`).join(', ')
    console.log(`${((task.ts - t0) / 1000).toFixed(0).padStart(6)} ms  ${(task.dur / 1000).toFixed(0).padStart(5)} ms  ${named}  | ${hot}`)
  }
}
