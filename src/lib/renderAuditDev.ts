// In development, the render audit is at window.__renderAudit. With ?renderAudit in the address it
// records from the start; from the console, __renderAudit.start() records from then on. While it
// records, each commit with wasted renders is written to the console, and __renderAudit.stop()
// gives the totals per component.
import { installRenderAudit, type RenderRecord } from './renderAudit'

const logCommit = (records: RenderRecord[]) => {
  const wasted = records.filter((r) => r.origin !== null)
  if (!wasted.length) return
  const ms = wasted.reduce((total, r) => total + (r.selfMs ?? 0), 0)
  console.groupCollapsed(`render audit: ${wasted.length} of ${records.length} renders wasted (${ms.toFixed(1)} ms)`)
  console.table(wasted.map((r) => ({ component: r.name, cause: r.cause, props: r.keys.join(', '), ms: r.selfMs === null ? null : Number(r.selfMs.toFixed(2)), where: r.path, 'started at': r.origin })))
  console.groupEnd()
}

if (import.meta.env.DEV) {
  const audit = installRenderAudit(window, { onCommit: logCommit })
  if (new URLSearchParams(window.location.search).has('renderAudit')) audit.start()
}
