/**
 * The box that scrolls `node`: its nearest ancestor whose content scrolls (`overflow-y: auto` or `scroll`).
 * With `overflowing`, one that cannot scroll now, its content fitting, is passed over for the next one out:
 * moving it would move nothing.
 */
export function scrollContainerOf(node: Element | null | undefined, { overflowing = false } = {}): HTMLElement | null {
  for (let parent = node?.parentElement ?? null; parent; parent = parent.parentElement) {
    const overflowY = getComputedStyle(parent).overflowY
    if ((overflowY === 'auto' || overflowY === 'scroll') && (!overflowing || parent.scrollHeight > parent.clientHeight)) return parent
  }
  return null
}

/**
 * Where the content of a scroll box starts on screen: its top, below what sticks over it.
 * What sticks is the box's `scroll-padding-top`, the same place `scrollIntoView` and focus scroll to.
 */
export function contentTopOf(container: HTMLElement): number {
  return container.getBoundingClientRect().top + (Number.parseFloat(getComputedStyle(container).scrollPaddingTop) || 0)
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
