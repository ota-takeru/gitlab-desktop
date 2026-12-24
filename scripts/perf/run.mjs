// Measures how the client's screens respond, with the fixture client on large generated data, in
// headless Microsoft Edge driven by Playwright. Builds each target, runs the scenario on them in
// turn with a fresh browser context per run, and writes results.jsonl and report.md.
//
//   npm run perf -- [--target <git ref>]... [--runs 5] [--cpu 4] [--low-memory] [--render-audit]
//                   [--diff-lines 3000] [--files 40] [--threads 60] [--out output/perf/<name>]
//
// A target is a git ref, or `worktree` for this checkout as it is, uncommitted changes included.
// With no --target, the worktree alone is measured. Give two to compare, for example
// `--target main --target worktree`: the first is the base the others are compared with.
// `<target>+untimed` runs the same build with the app's own record of operation times switched off.
// See docs/performance.md.
/* global window, document */ // in the callbacks run in the page
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { parseArgs } from 'node:util'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'
import { metricsObject, stepMetrics } from './stats.mjs'
import { writeReport } from './report.mjs'
import { installRenderAudit, LIBRARY_NAMES, LIBRARY_PREFIXES } from '../../src/lib/renderAudit.ts'

const here = path.dirname(fileURLToPath(import.meta.url))
const repo = path.resolve(here, '../..')

const { values: args } = parseArgs({
  options: {
    target: { type: 'string', multiple: true, default: ['worktree'] },
    runs: { type: 'string', default: '5' },
    cpu: { type: 'string', default: '4' },
    'low-memory': { type: 'boolean', default: false },
    'auto-refresh': { type: 'boolean', default: false },
    'render-audit': { type: 'boolean', default: false },
    'no-switch': { type: 'boolean', default: false },
    trace: { type: 'boolean', default: false },
    'high-priority': { type: 'boolean', default: false },
    'diff-lines': { type: 'string', default: '3000' },
    files: { type: 'string', default: '40' },
    threads: { type: 'string', default: '60' },
    out: { type: 'string' },
  },
})

const data = { diffLines: Number(args['diff-lines']), files: Number(args.files), threads: Number(args.threads) }
const runs = Number(args.runs)
const cpu = Number(args.cpu)
const lowMemory = args['low-memory']
const autoRefresh = args['auto-refresh']
// Records why each component rendered in each step, in a build with React's profiling timers. Going
// through the rendered components after each commit takes time, so the steps' times are not
// comparable with those of a run without it.
const renderAudit = args['render-audit']
// Steps after returnChanges that switch tabs again and switch between two MRs in the sidebar.
const switchSteps = !args['no-switch']
// Saves a Chromium trace of each step, with CPU samples, to <out>/traces; see scripts/perf/trace-summary.mjs.
const tracing = args.trace
// On Windows, runs the test browser's processes at High priority and without power throttling, so other programs on the PC take less of its CPU.
const highPriority = args['high-priority']
const TRACE_CATEGORIES = ['devtools.timeline', 'disabled-by-default-devtools.timeline', 'v8.execute', 'disabled-by-default-v8.cpu_profiler', 'blink.user_timing']
const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)
const out = path.resolve(args.out ?? path.join(repo, 'output/perf', stamp))
const buildsDir = path.join(repo, 'output/perf/builds')
const worktreesDir = path.join(repo, 'output/perf/worktrees')
const dataKey = `d${data.diffLines}-f${data.files}-t${data.threads}${renderAudit ? '-profiling' : ''}`

// The MR the scenario opens, and its tabs counted from the end: commits up to v0.44.0 have an Overview tab before them.
const MR = '101-42'
// A second MR of the fixture, opened from the list to switch between the two in the sidebar.
const OTHER_MR = '101-39'
const DISCUSSION_TAB = -3
const CHANGES_TAB = -2

const git = (...gitArgs) => {
  const result = spawnSync('git', gitArgs, { cwd: repo, encoding: 'utf8' })
  if (result.status !== 0) throw new Error(`git ${gitArgs.join(' ')}: ${result.stderr.trim()}`)
  return result.stdout.trim()
}

/** Builds a target into its own folder and returns the folder. A commit's build is reused. */
function build(target) {
  const worktree = target === 'worktree'
  const sha = worktree ? null : git('rev-parse', '--short=10', `${target}^{commit}`)
  const dist = path.join(buildsDir, worktree ? `worktree-${dataKey}` : `${sha}-${dataKey}`)
  if (!worktree && fs.existsSync(path.join(dist, 'index.html'))) return { dist, sha }
  let root = repo
  let checkout = null
  if (!worktree) {
    checkout = path.join(worktreesDir, sha)
    if (!fs.existsSync(checkout)) {
      fs.mkdirSync(worktreesDir, { recursive: true })
      git('worktree', 'add', '--detach', checkout, sha)
      // This checkout's packages stand in for the commit's: a commit with other dependencies needs its own install.
      fs.symlinkSync(path.join(repo, 'node_modules'), path.join(checkout, 'node_modules'), 'junction')
    }
    root = checkout
  }
  console.log(`build ${target}${sha ? ` (${sha})` : ''} -> ${path.relative(repo, dist)}`)
  const result = spawnSync(process.execPath, [path.join(repo, 'node_modules/vite/bin/vite.js'), 'build', '-c', path.join(here, 'vite.perf.config.mjs')], {
    cwd: root,
    stdio: 'inherit',
    env: { ...process.env, PERF_ROOT: root, PERF_OUT: dist, PERF_DIFF_LINES: String(data.diffLines), PERF_FILES: String(data.files), PERF_THREADS: String(data.threads), PERF_PROFILING: renderAudit ? '1' : '' },
  })
  if (checkout) removeWorktree(checkout)
  if (result.status !== 0) throw new Error(`build of ${target} failed`)
  return { dist, sha }
}

function removeWorktree(checkout) {
  // Remove the junction first, so nothing below it is deleted with the worktree.
  fs.rmdirSync(path.join(checkout, 'node_modules'))
  git('worktree', 'remove', '--force', checkout)
}

const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json', '.woff2': 'font/woff2', '.png': 'image/png', '.wasm': 'application/wasm' }

/** Serves a build on a free port. */
function serve(dist) {
  const server = http.createServer((request, response) => {
    const name = decodeURIComponent(new URL(request.url, 'http://localhost').pathname)
    let file = path.join(dist, name)
    if (!file.startsWith(dist) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(dist, 'index.html')
    response.writeHead(200, { 'content-type': types[path.extname(file)] ?? 'application/octet-stream' })
    fs.createReadStream(file).pipe(response)
  })
  return new Promise((resolve) => server.listen(0, 'localhost', () => resolve({ server, url: `http://localhost:${server.address().port}` })))
}

const cpuTimes = () => os.cpus().map((c) => c.times)
function busyPct(start, end) {
  let busy = 0
  let total = 0
  end.forEach((t, i) => {
    const s = start[i]
    const b = (t.user - s.user) + (t.sys - s.sys) + (t.irq - s.irq)
    busy += b
    total += b + (t.idle - s.idle)
  })
  return Math.round((100 * busy) / total)
}

const firstFileRows = data.diffLines + Math.ceil(data.diffLines / 5)
const inpage = fs.readFileSync(path.join(here, 'inpage.js'), 'utf8')
const perfConfig = { mr: MR, changesTab: CHANGES_TAB, firstFile: 'src/gen/file0.ts', firstFileRows, autoRefresh }
// Installed before the app loads, so the audit sees react-dom start; it records from then on for the load step.
// Paths name the app's components, not the libraries'. mui-components.json keeps the names @mui/material
// 9.5.0 exported, which the audit left out while the app used MUI, so the paths stay comparable with the
// runs from before MUI was removed.
const library = renderAudit ? [...JSON.parse(fs.readFileSync(path.join(here, 'mui-components.json'), 'utf8')), ...LIBRARY_NAMES] : []
const auditScript = renderAudit
  ? `(${installRenderAudit.toString()})(window);\nwindow.__renderAudit.setLibrary(${JSON.stringify(library)}, ${JSON.stringify(LIBRARY_PREFIXES)});\nwindow.__renderAudit.start();\n`
  : ''
// The components and origins kept for each step; the others count in the totals only.
const AUDIT_COMPONENTS = 40
const AUDIT_ORIGINS = 20
const AUDIT_HEAVY = 20
const renders = async (page) => {
  if (!renderAudit) return {}
  const summary = await page.evaluate(() => window.__renderAudit.stop())
  return { renders: { ...summary, components: summary.components.slice(0, AUDIT_COMPONENTS), origins: summary.origins.slice(0, AUDIT_ORIGINS), heavy: summary.heavy.slice(0, AUDIT_HEAVY) } }
}

/**
 * The browser's accessibility modes, from edge://accessibility. When web accessibility is on,
 * Blink keeps an accessibility tree and updates it as the page changes, which takes time in the
 * steps; Edge may switch it on by itself, as it did on the PC these scripts were written on.
 */
async function accessibilityModes(browser) {
  const context = await browser.newContext()
  try {
    const page = await context.newPage()
    await page.goto('edge://accessibility')
    await page.waitForSelector('input#web', { timeout: 10000 })
    return await page.evaluate(() => Object.fromEntries([...document.querySelectorAll('input[type=checkbox]')].map((box) => [box.id, box.checked])))
  } catch (e) {
    return { error: String(e).split('\n')[0] }
  } finally {
    await context.close()
  }
}

/**
 * Sets the processes of the browsers Playwright started (by their profile folder) to High priority, and turns off
 * Windows power throttling (EcoQoS) for them, which can move a process without a visible window to the slower
 * efficiency cores. Windows only.
 */
function raisePriority() {
  if (process.platform !== 'win32') return
  const script = `
Add-Type -Namespace Perf -Name Power -MemberDefinition '[DllImport("kernel32.dll")] public static extern bool SetProcessInformation(IntPtr process, int infoClass, int[] info, int size);'
Get-CimInstance Win32_Process -Filter "Name='msedge.exe'" | Where-Object { $_.CommandLine -like '*playwright*' } | ForEach-Object {
  try {
    $p = Get-Process -Id $_.ProcessId
    $p.PriorityClass = 'High'
    # PROCESS_POWER_THROTTLING_STATE: version 1, control execution speed (1), state 0 = not throttled.
    [void][Perf.Power]::SetProcessInformation($p.Handle, 4, @(1, 1, 0), 12)
  } catch {}
}`
  spawnSync('powershell', ['-NoProfile', '-NonInteractive', '-Command', script], { stdio: 'ignore' })
}

/** One run of the scenario on a fresh browser context. */
async function runOnce(browser, url, label, untimed) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 840 }, locale: 'ja-JP', timezoneId: 'Asia/Tokyo' })
  try {
    const page = await context.newPage()
    // Each context starts its own renderer process, so the priority is set again for every run.
    if (highPriority) raisePriority()
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message.slice(0, 300)))
    // The key of src/app/timing/timingPreference.ts.
    if (untimed) await page.addInitScript(() => localStorage.setItem('gitlab-desktop:device:record-timings', 'false'))
    await page.addInitScript(`${auditScript}window.__perfConfig = ${JSON.stringify(perfConfig)};\n${inpage}`)
    const cdp = await context.newCDPSession(page)
    await cdp.send('Performance.enable')
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: cpu })
    const metrics = async () => metricsObject(await cdp.send('Performance.getMetrics'))
    const steps = {}
    const step = async (name, action, arg, conds, opts) => {
      const speedCheckMs = await page.evaluate(() => window.__speedCheck())
      const before = await metrics()
      if (renderAudit) await page.evaluate(() => window.__renderAudit.start())
      // The audit makes a step that mounts every diff row take over the usual 60 s at times.
      const measureOpts = renderAudit ? { timeout: 180000, ...opts } : opts ?? {}
      if (tracing) {
        fs.mkdirSync(path.join(out, 'traces'), { recursive: true })
        await browser.startTracing(page, { path: path.join(out, 'traces', `${label}-${name}.json`), categories: TRACE_CATEGORIES })
      }
      const record = await page.evaluate(([a, g, c, o]) => window.__measure(a, g, c, o), [action, arg, conds, measureOpts])
      if (tracing) await browser.stopTracing()
      steps[name] = { ...stepMetrics(record, before, await metrics()), speedCheckMs, ...await renders(page) }
      if (record.timedOut) throw new Error(`step ${name} timed out`)
    }

    await page.goto(`${url}/?fixture=ready${lowMemory ? '&lowMemory' : ''}`)
    await page.waitForFunction((id) => window.__conds?.listShown(id), MR, { timeout: 120000 })
    // Page load counts from the start of navigation, which is 0 in the page's clock.
    const settle = await page.evaluate((id) => window.__measure('none', null, [['listShown', id]], { quiet: 1500 }), MR)
    const loaded = settle.t0 + settle.settled
    const early = await page.evaluate((end) => ({
      listAt: window.__listAt,
      longTasks: window.__lt.filter(([s]) => s < end).map(([, d]) => d),
      loafs: window.__loaf.filter(([s]) => s < end).map(([, d, b]) => [d, b]),
    }), loaded)
    steps.load = { ...stepMetrics({ ...settle, conds: [early.listAt], settled: loaded, longTasks: early.longTasks, loafs: early.loafs, frames: [] }, {}, await metrics()), ...await renders(page) }
    await step('openMr', 'clickMr', MR, [['mrShown']])
    await step('changes', 'tab', CHANGES_TAB, [['tabSelected', CHANGES_TAB], ['changesShown'], ['firstFileColored']])
    await step('scrollDiff', 'scroll', { steps: 20, px: 900, interval: 50 }, [['scrollDone']])
    await step('discussion', 'tab', DISCUSSION_TAB, [['tabContent', DISCUSSION_TAB]])
    // The discussion opens at its top, so it is scrolled down: scrolled up, as before 2026-12-12, it did not move.
    await step('scrollDiscussion', 'scroll', { steps: 20, px: 900, interval: 50 }, [['scrollDone']])
    await step('returnChanges', 'tab', CHANGES_TAB, [['tabSelected', CHANGES_TAB], ['changesShown']])
    if (switchSteps) {
      // Tabs of an MR already shown, and switching between MRs kept in the sidebar.
      await step('returnDiscussion', 'tab', DISCUSSION_TAB, [['tabContent', DISCUSSION_TAB]])
      await step('changesAgain', 'tab', CHANGES_TAB, [['tabSelected', CHANGES_TAB], ['changesShown']])
      const title = await page.evaluate(() => document.querySelector('main[data-screen-active="true"] h1').textContent)
      await step('backToList', 'back', null, [['listShown', OTHER_MR]])
      await step('openOtherMr', 'clickMr', OTHER_MR, [['mrShown']])
      const otherTitle = await page.evaluate(() => document.querySelector('main[data-screen-active="true"] h1').textContent)
      await step('switchMr', 'sidebarTab', MR.split('-')[1], [['mrTitled', title], ['tabSelected', CHANGES_TAB], ['changesShown']])
      await step('switchOtherMr', 'sidebarTab', OTHER_MR.split('-')[1], [['mrTitled', otherTitle]])
      await step('switchMrAgain', 'sidebarTab', MR.split('-')[1], [['mrTitled', title], ['tabSelected', CHANGES_TAB], ['changesShown']])
    }

    await cdp.send('HeapProfiler.collectGarbage')
    const end = await metrics()
    // Whether 自動更新 was really off: the reads of the stored setting that were changed.
    const autoRefreshOffReads = await page.evaluate(() => window.__autoRefreshOff)
    return { steps, memory: { heapMB: end.JSHeapUsedSize / 2 ** 20, nodes: end.Nodes }, autoRefreshOffReads, errors }
  } finally {
    await context.close()
  }
}

const targets = args.target
const UNTIMED = '+untimed'
const builds = new Map()
const built = targets.map((target) => {
  const untimed = target.endsWith(UNTIMED)
  const source = untimed ? target.slice(0, -UNTIMED.length) : target
  if (!builds.has(source)) builds.set(source, build(source))
  return { target, untimed, ...builds.get(source) }
})
fs.mkdirSync(out, { recursive: true })
const resultsFile = path.join(out, 'results.jsonl')
const meta = {
  startedAt: new Date().toISOString(), targets: built.map(({ target, sha }) => ({ target, sha })), runs, cpu, lowMemory, autoRefresh, renderAudit, switchSteps, highPriority, data,
  head: git('rev-parse', '--short=10', 'HEAD'), dirty: git('status', '--porcelain').length > 0,
  machine: { cpus: os.cpus().length, model: os.cpus()[0]?.model, memoryGB: Math.round(os.totalmem() / 2 ** 30) },
}
fs.writeFileSync(path.join(out, 'meta.json'), JSON.stringify(meta, null, 2))

const servers = await Promise.all(built.map(({ dist }) => serve(dist)))
const browser = await chromium.launch({ channel: 'msedge', headless: true })
// Edge may switch accessibility on during the runs, so it is read before and after them.
meta.accessibility = { before: await accessibilityModes(browser) }
fs.writeFileSync(path.join(out, 'meta.json'), JSON.stringify(meta, null, 2))
try {
  for (let pair = 0; pair < runs; pair += 1) {
    // The order rotates each round and turns around every other cycle, so no target always goes first.
    const k = pair % built.length
    let order = [...built.keys()].slice(k).concat([...built.keys()].slice(0, k))
    if (Math.floor(pair / built.length) % 2 === 1) order = order.reverse()
    for (const index of order) {
      const { target, untimed } = built[index]
      const started = Date.now()
      const cpuStart = cpuTimes()
      const record = { target, pair }
      try {
        Object.assign(record, await runOnce(browser, servers[index].url, `${target.replace(/[^\w.-]/g, '_')}-${pair}`, untimed))
        // The memory left on the page at the end counts as a step of its own in the report.
        record.steps.end = record.memory
        delete record.memory
      } catch (e) {
        record.failure = String(e?.stack ?? e).slice(0, 800)
      }
      record.machineBusyPct = busyPct(cpuStart, cpuTimes())
      record.wallMs = Date.now() - started
      fs.appendFileSync(resultsFile, JSON.stringify(record) + '\n')
      const s = record.steps
      console.log(`${target} #${pair} ${record.failure ? `FAILED ${record.failure.split('\n')[0]}` : `changes ${Math.round(s.changes.settledMs)} ms, scroll p95 ${Math.round(s.scrollDiff.frameP95)} ms, discussion ${Math.round(s.discussion.settledMs)} ms`} (machine busy ${record.machineBusyPct}%)`)
    }
  }
} finally {
  meta.accessibility.after = await accessibilityModes(browser)
  fs.writeFileSync(path.join(out, 'meta.json'), JSON.stringify(meta, null, 2))
  await browser.close()
  servers.forEach(({ server }) => server.close())
}

const report = writeReport(out)
console.log(`\n${report}\nresults: ${path.relative(repo, out)}`)
