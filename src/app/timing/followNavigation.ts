import { noteNavigation, noteScreen } from '../../lib/timings/recorder'
import type { TimingScreen } from '../../lib/timings/record'
import { parseLocation, type Location } from '../router/location'
import { currentHash, subscribe } from '../router/navigation'

const mrScreens = { changes: 'mrChanges', discussion: 'mrDiscussion', overview: 'mrOverview', pipelines: 'mrPipelines' } as const

function screenOf({ mr, place }: Location): TimingScreen {
  // 'mr' when the location leaves the tab to the MR's screen; showing the content then tells which one it is.
  return mr ? mr.tab ? mrScreens[mr.tab] : 'mr' : place.kind
}

/** Tells the timings which screen is on view and which openings begin; returns what stops it. */
export function followNavigation(): () => void {
  let shown = parseLocation(currentHash())
  noteScreen(screenOf(shown))
  return subscribe(() => {
    const next = parseLocation(currentHash())
    const { mr } = next
    const before = shown.mr
    if (mr?.projectId === before?.projectId && mr?.iid === before?.iid && mr?.tab === before?.tab && next.place.kind === shown.place.kind) return
    shown = next
    const opensMr = mr && (mr.projectId !== before?.projectId || mr.iid !== before.iid)
    noteNavigation(screenOf(next), opensMr ? 'mr' : mr && (mr.tab === 'changes' || mr.tab === 'discussion') && mr.tab !== before?.tab ? mr.tab : undefined)
  })
}
