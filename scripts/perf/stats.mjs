// Turns the raw record of one measured step into numbers, and summarizes runs.

/** One frame at 60 Hz. */
export const FRAME_BUDGET_MS = 1000 / 60

/** The p-th percentile (0–100) by linear interpolation, or null for no values. */
export function percentile(values, p) {
  if (values.length === 0) return null
  const sorted = [...values].sort((a, b) => a - b)
  const rank = (p / 100) * (sorted.length - 1)
  const low = Math.floor(rank)
  const high = Math.ceil(rank)
  return sorted[low] + (sorted[high] - sorted[low]) * (rank - low)
}

export const median = (values) => percentile(values, 50)

/**
 * Frame times from frame timestamps. A frame that took n budgets drops n − 1 frames: a 50 ms frame
 * at 60 Hz shows one picture where three were due.
 */
export function frameStats(timestamps) {
  const times = timestamps.slice(1).map((t, i) => t - timestamps[i])
  const dropped = times.reduce((sum, t) => sum + Math.max(0, Math.round(t / FRAME_BUDGET_MS) - 1), 0)
  const due = times.reduce((sum, t) => sum + Math.max(1, Math.round(t / FRAME_BUDGET_MS)), 0)
  return {
    frames: times.length,
    frameP50: percentile(times, 50),
    frameP95: percentile(times, 95),
    frameP99: percentile(times, 99),
    frameMax: times.length ? Math.max(...times) : null,
    droppedFrames: dropped,
    droppedPct: due ? (100 * dropped) / due : null,
    framesOver50: times.filter((t) => t >= 50).length,
  }
}

const sum = (values) => values.reduce((total, v) => total + v, 0)

/**
 * The numbers of one step: the in-page record (`__measure`) and the change in the CDP
 * Performance.getMetrics counters across the step, `before` and `after`.
 */
export function stepMetrics(page, before, after) {
  const delta = (name) => (after[name] ?? 0) - (before[name] ?? 0)
  return {
    settledMs: page.settled,
    ...Object.fromEntries(page.conds.map((t, i) => [`cond${i}Ms`, t])),
    longTaskCount: page.longTasks.length,
    longTaskTotalMs: sum(page.longTasks),
    longTaskMaxMs: page.longTasks.length ? Math.max(...page.longTasks) : 0,
    loafMaxMs: page.loafs.length ? Math.max(...page.loafs.map(([d]) => d)) : 0,
    loafBlockingMs: sum(page.loafs.map(([, b]) => b)),
    ...frameStats(page.frames),
    // CDP gives seconds; work done in the page's main thread during the step.
    taskMs: delta('TaskDuration') * 1000,
    // CPU time of the page's main thread and of its whole renderer process. Unlike the times above, these hardly
    // grow when other programs take the CPU: the thread waiting for a core does not count.
    threadMs: delta('ThreadTime') * 1000,
    processMs: delta('ProcessTime') * 1000,
    scriptMs: delta('ScriptDuration') * 1000,
    layoutMs: delta('LayoutDuration') * 1000,
    styleMs: delta('RecalcStyleDuration') * 1000,
    layoutCount: delta('LayoutCount'),
    styleCount: delta('RecalcStyleCount'),
    nodes: after.Nodes ?? null,
    timedOut: page.timedOut,
  }
}

/** CDP Performance.getMetrics as a name → value object. */
export const metricsObject = (result) => Object.fromEntries(result.metrics.map(({ name, value }) => [name, value]))

/**
 * Per step and metric: the median of each target and, against the first target, the median of the
 * per-round ratios and how many rounds came out lower and higher (equal values count as neither). `order` gives the targets as they were given,
 * so a failed run of the first target does not make another one the base.
 */
export function summarize(records, order) {
  const ok = records.filter((r) => !r.failure)
  const seen = new Set(ok.map((r) => r.target))
  const targets = (order ?? [...seen]).filter((t) => seen.has(t))
  const steps = [...new Set(ok.flatMap((r) => Object.keys(r.steps)))]
  const rows = []
  for (const step of steps) {
    const metrics = [...new Set(ok.flatMap((r) => Object.keys(r.steps[step] ?? {})))].filter((m) => m !== 'timedOut')
    for (const metric of metrics) {
      const valuesOf = (target) => ok.filter((r) => r.target === target).map((r) => r.steps[step]?.[metric]).filter((v) => typeof v === 'number')
      const row = { step, metric, medians: Object.fromEntries(targets.map((t) => [t, median(valuesOf(t))])) }
      if (targets.length > 1) {
        const base = targets[0]
        row.versus = {}
        for (const target of targets.slice(1)) {
          const pairs = [...new Set(ok.map((r) => r.pair))].map((pair) => {
            const a = ok.find((r) => r.pair === pair && r.target === base)?.steps[step]?.[metric]
            const b = ok.find((r) => r.pair === pair && r.target === target)?.steps[step]?.[metric]
            return typeof a === 'number' && typeof b === 'number' ? [a, b] : null
          }).filter(Boolean)
          const ratios = pairs.filter(([a]) => a > 0).map(([a, b]) => b / a)
          row.versus[target] = { ratio: median(ratios), lower: pairs.filter(([a, b]) => b < a).length, higher: pairs.filter(([a, b]) => b > a).length, pairs: pairs.length }
        }
      }
      rows.push(row)
    }
  }
  return { targets, rows }
}
