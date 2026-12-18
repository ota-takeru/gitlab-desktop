import { scrollController, type ScrollAnchor as ItemAnchor } from '../../ui/scrollController'
/**
 * Scroll helpers for the discussion view. Every position is set directly
 * (no smooth scrolling) and before paint by the callers' layout effects, so
 * the reader never sees an intermediate position.
 *
 * The tab scrolls below the MR header. Its scroll padding sets where `scrollIntoView` stops,
 * and positions here are measured from the same place (`contentTopOf`).
 */

import { contentTopOf, onReaderMove } from '../../components/scrolling'

export function findNote(root: ParentNode, noteId: string | null | undefined): HTMLElement | null {
  if (!noteId) return null
  return Array.from(root.querySelectorAll<HTMLElement>('[data-note-id]')).find((element) => element.dataset.noteId === noteId) ?? null
}

/**
 * Opening position: the first unread comment when there is one, otherwise the
 * newest comment's thread with its end at the bottom of the view (or its top
 * under the header when the thread is taller than the view). Returns what it placed.
 */
export function positionAtLatest(host: HTMLElement, root: ParentNode, unreadNoteId: string | null, latestNoteId: string | null): HTMLElement | null {
  const unread = findNote(root, unreadNoteId)
  if (unread) {
    unread.scrollIntoView?.({ block: 'start' })
    return unread
  }
  const latest = findNote(root, latestNoteId)
  const thread = latest?.closest<HTMLElement>('[data-discussion-id]') ?? Array.from(root.querySelectorAll<HTMLElement>('[data-discussion-id]')).at(-1) ?? null
  if (!thread) return null
  const tall = thread.getBoundingClientRect().height > host.getBoundingClientRect().bottom - contentTopOf(host)
  thread.scrollIntoView?.({ block: tall ? 'start' : 'end' })
  return thread
}

/** A thread or comment with its current offset, to keep it still whatever else is in view. */
export function anchorAt(host: HTMLElement, element: HTMLElement): ScrollAnchor | null {
  const id = element.closest<HTMLElement>('[data-discussion-id]')?.dataset.discussionId
  return id ? { ...scrollController(host).anchorAt(id, element), noteId: element.dataset.noteId } : null
}

export type ScrollAnchor = ItemAnchor & { noteId?: string }

/**
 * The first thread whose bottom is below the header, with its current offset; used to keep it still.
 * Within an open thread the first such comment is kept instead, so growth above it in the same
 * thread (a late image, an expanded comment) does not move what is being read.
 */
export function captureAnchor(host: HTMLElement, root: ParentNode): ScrollAnchor | null {
  const top = contentTopOf(host)
  for (const element of root.querySelectorAll<HTMLElement>('[data-discussion-id]')) {
    const rect = element.getBoundingClientRect()
    if (rect.bottom <= top) continue
    const id = element.dataset.discussionId ?? ''
    for (const note of element.querySelectorAll<HTMLElement>('[data-note-id]')) {
      const noteRect = note.getBoundingClientRect()
      if (noteRect.bottom > top) return { ...scrollController(host).anchorAt(id, note), noteId: note.dataset.noteId }
    }
    return scrollController(host).anchorAt(id, element)
  }
  return null
}

/** The discussion of the first thread under a diff line that is on screen, below the header. */
export function firstDiffThreadInView(host: HTMLElement, root: ParentNode): string | null {
  const top = contentTopOf(host)
  const bottom = host.getBoundingClientRect().bottom
  for (const element of root.querySelectorAll<HTMLElement>('[data-diff-thread]')) {
    const rect = element.getBoundingClientRect()
    if (rect.bottom > top && rect.top < bottom) return element.dataset.diffThread ?? null
  }
  return null
}

/** Whether the comment is on screen, below the header. */
export function noteInView(host: HTMLElement, root: ParentNode, noteId: string): boolean {
  const element = findNote(root, noteId)
  if (!element) return false
  const rect = element.getBoundingClientRect()
  return rect.height > 0 && rect.bottom > contentTopOf(host) && rect.top < host.getBoundingClientRect().bottom
}

export function restoreAnchor(host: HTMLElement, root: ParentNode, anchor: ScrollAnchor): void {
  const thread = Array.from(root.querySelectorAll<HTMLElement>('[data-discussion-id]')).find((item) => item.dataset.discussionId === anchor.id)
  if (!thread) return
  // A comment folded away since leaves its thread as the anchor (not exact, but close).
  const element = (anchor.noteId ? findNote(thread, anchor.noteId) : null) ?? thread
  scrollController(host).restoreElement(element, anchor)
}

export function pinComposer(host: HTMLElement, composer: HTMLElement, releaseComposer: () => void) {
  const controller = scrollController(host)
  const anchor = controller.anchorAt('composer', composer)
  const align = () => controller.restoreElement(composer, anchor)
  const stop = onReaderMove(host, releaseComposer)
  // Rendering the new thread can resize it again after React's layout effects.
  // Release the pin after a frame with no further layout change.
  let frame = 0
  const settle = () => {
    cancelAnimationFrame(frame)
    frame = requestAnimationFrame(() => { frame = requestAnimationFrame(releaseComposer) })
  }
  const observer = new ResizeObserver(() => {
    align()
    if (frame) settle()
  })
  const layout = composer.closest('[data-discussion-layout]')
  if (layout) observer?.observe(layout)
  return {
    align, settle,
    release: () => {
      stop()
      observer?.disconnect()
      cancelAnimationFrame(frame)
    },
  }
}
