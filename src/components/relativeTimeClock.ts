const TICK = 60_000
/** Data arriving in a burst re-measures the times once. */
const MIN_REMEASURE = 1_000

/**
 * The one moment every relative time on screen is measured from. Each time used to read the clock when it rendered,
 * so a comment that appeared later was measured from a later moment than the memoized comments above it, and could
 * read older than them until the next tick.
 */
let now = Date.now()
const listeners = new Set<() => void>()
let timer: ReturnType<typeof setInterval>

function refresh() {
  now = Date.now()
  for (const notify of listeners) notify()
}

/** Timers can stop while the window is hidden or the computer sleeps, so the times catch up when it shows again. */
function refreshWhenShown() {
  if (document.visibilityState === 'visible') refresh()
}

/**
 * Measures every shown time again from now. Called when GitLab data arrives, so a refresh shows current times: the
 * comments it fetched again are often unchanged, and their memoized rows do not render again by themselves.
 */
export function remeasureRelativeTimes() {
  if (listeners.size && Date.now() - now >= MIN_REMEASURE) refresh()
}

export function subscribeToRelativeTimeClock(listener: () => void) {
  listeners.add(listener)
  if (listeners.size === 1) {
    timer = setInterval(refresh, TICK)
    document.addEventListener('visibilitychange', refreshWhenShown)
    window.addEventListener('focus', refresh)
  }
  return () => {
    listeners.delete(listener)
    if (listeners.size) return
    clearInterval(timer)
    document.removeEventListener('visibilitychange', refreshWhenShown)
    window.removeEventListener('focus', refresh)
  }
}

export function readRelativeTimeClock() {
  // Nothing keeps the moment current while no time is shown, so the first ones read the clock.
  if (!listeners.size) now = Date.now()
  return now
}
