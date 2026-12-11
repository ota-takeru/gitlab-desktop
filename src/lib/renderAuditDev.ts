// In development, the render audit is at window.__renderAudit. With ?renderAudit in the address it
// records from the start; from the console, __renderAudit.start() records from then on. While it
// records, the console gets each commit with wasted renders or needed renders of 1 ms or more, and
// each render React threw away; __renderAudit.stop() gives the totals per component.
import { exportedComponents, installRenderAudit, LIBRARY_NAMES, LIBRARY_PREFIXES, type RenderRecord } from './renderAudit'

// A needed render this long is listed. Development builds render several times slower than production.
const SLOW_MS = 1

const msOf = (r: RenderRecord) => (r.selfMs === null ? null : Number(r.selfMs.toFixed(2)))
const sum = (list: RenderRecord[]) => list.reduce((total, r) => total + (r.selfMs ?? 0), 0).toFixed(1)

const logCommit = (records: RenderRecord[]) => {
  const wasted = records.filter((r) => r.origin !== null)
  const slow = records.filter((r) => r.origin === null && (r.selfMs ?? 0) >= SLOW_MS).sort((a, b) => (b.selfMs ?? 0) - (a.selfMs ?? 0))
  if (!wasted.length && !slow.length) return
  console.groupCollapsed(`render audit: ${wasted.length} of ${records.length} renders wasted (${sum(wasted)} ms), ${slow.length} needed renders of ${SLOW_MS} ms or more (${sum(slow)} ms)`)
  if (wasted.length) console.table(wasted.map((r) => ({ component: r.name, cause: r.cause, props: r.keys.join(', '), ms: msOf(r), where: r.path, 'started at': r.origin })))
  if (slow.length) console.table(slow.map((r) => ({ component: r.name, cause: r.cause, keys: r.keys.join(', '), ms: msOf(r), where: r.path })))
  console.groupEnd()
}

const logDiscard = (kind: string, ms: number) => console.info(`render audit: React threw a render away (${kind}, ${ms.toFixed(1)} ms)`)

if (import.meta.env.DEV) {
  const audit = installRenderAudit(window, { onCommit: logCommit, onDiscard: logDiscard })
  // Paths name the app's components, not MUI's.
  void import('@mui/material').then((mui) => audit.setLibrary([...exportedComponents(mui), ...LIBRARY_NAMES], LIBRARY_PREFIXES))
  if (new URLSearchParams(window.location.search).has('renderAudit')) audit.start()
}
