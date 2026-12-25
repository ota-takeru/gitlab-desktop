/**
 * Where the content of a scroll box starts on screen: its top, below what sticks over it.
 * What sticks is the box's `scroll-padding-top`, the same place `scrollIntoView` and focus scroll to.
 */
export function contentTopOf(container: HTMLElement): number {
  return container.getBoundingClientRect().top + (Number.parseFloat(getComputedStyle(container).scrollPaddingTop) || 0)
}

/** Whether one of the elements in the box is in its view. Those that skip their layout off screen are not measured, as that would lay them out. */
export function anyInView(elements: Iterable<HTMLElement> | undefined, container: HTMLElement | null | undefined): boolean {
  if (!elements || !container) return false
  const view = container.getBoundingClientRect()
  return [...elements].some((element) => {
    if (!element.checkVisibility({ contentVisibilityAuto: true })) return false
    const { bottom, top } = element.getBoundingClientRect()
    return bottom > view.top && top < view.bottom
  })
}

/** What moves the view by hand, as opposed to a scroll the app makes. */
const READER_MOVES = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const

/**
 * Calls `onMove` each time the reader moves the view by hand (or may be about to: a key, a press), within `target`.
 * Listened to on the way down, so nothing inside can keep it from being seen. Returns what stops listening.
 */
export function onReaderMove(target: EventTarget, onMove: (event: Event) => void): () => void {
  for (const type of READER_MOVES) target.addEventListener(type, onMove, { capture: true, passive: true })
  return () => {
    for (const type of READER_MOVES) target.removeEventListener(type, onMove, true)
  }
}
