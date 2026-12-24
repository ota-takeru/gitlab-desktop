import { scrollController, type ScrollAnchor as ItemAnchor } from '../../ui/scrollController'
import { contentTopOf } from '../../ui/scrolling'

export type ScrollAnchor = ItemAnchor & { threadId: string; noteId?: string }

function documentOrder([, a]: [string, HTMLElement], [, b]: [string, HTMLElement]) {
  return a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1
}

export function threadsInOrder(host: HTMLElement, inDiff = false) {
  // Slots stay in document order and can be observed even while their articles are unmounted.
  if (inDiff) return orderedItems(host, 'diff-thread:')
  const slots = orderedItems(host, 'thread-slot:')
  return slots.length ? slots : orderedItems(host, 'thread:')
}

function orderedItems(host: HTMLElement, prefix: string) {
  return [...scrollController(host).entries()]
    .filter(([key]) => key.startsWith(prefix))
    .sort(documentOrder)
    .map(([key, element]) => ({ id: key.slice(prefix.length), element }))
}

export function revealThread(host: HTMLElement, id: string, inDiff = false) {
  const controller = scrollController(host)
  const key = (inDiff ? 'diff-thread:' : 'thread:') + id
  if (!controller.element(key) && (inDiff || !controller.element('thread-slot:' + id))) return false
  controller.reveal(key, {
    align: 'start', margin: true,
    focus: inDiff ? true : thread => [...controller.entries()]
      .filter(([key, el]) => key.startsWith('note:') && thread.contains(el))
      .sort(documentOrder)[0]?.[1] ?? thread,
  })
  return true
}

export function positionAtLatest(host: HTMLElement, unreadNoteId: string | null, latestNoteId: string | null) {
  const controller = scrollController(host)
  const unread = unreadNoteId && controller.element('note:' + unreadNoteId)
  if (unread) {
    controller.reveal('note:' + unreadNoteId, { align: 'start', margin: true })
    return unread
  }
  const latest = latestNoteId && controller.element('note:' + latestNoteId)
  const threads = orderedItems(host, 'thread:')
  const thread = threads.find(item => latest && item.element.contains(latest)) ?? threads.at(-1)
  if (!thread) return null
  const tall = thread.element.getBoundingClientRect().height > host.getBoundingClientRect().bottom - contentTopOf(host)
  controller.reveal('thread:' + thread.id, { align: tall ? 'start' : 'end', margin: true })
  return thread.element
}

export function anchorAt(host: HTMLElement, element: HTMLElement): ScrollAnchor | null {
  const controller = scrollController(host)
  const thread = orderedItems(host, 'thread:').find(item => item.element.contains(element))
  if (!thread) return null
  const id = [...controller.entries()].find(([, item]) => item === element)?.[0]
  if (!id) return null
  return { ...controller.anchorAt(id, element), threadId: thread.id, noteId: id.startsWith('note:') ? id.slice(5) : undefined }
}

export function captureAnchor(host: HTMLElement): ScrollAnchor | null {
  const controller = scrollController(host)
  const thread = controller.edgeItem('top', id => id.startsWith('thread:'))
  if (!thread) return null
  const element = controller.element(thread.id)!
  const note = controller.edgeItem('top', id => id.startsWith('note:') && element.contains(controller.element(id)))
  return { ...(note ?? thread), threadId: thread.id.slice(7), noteId: note?.id.slice(5) }
}

/** How far the start of the list has moved above the view: negative while what comes before the list is still on screen. */
export function scrolledIntoList(host: HTMLElement, list: HTMLElement): number {
  return contentTopOf(host) - list.getBoundingClientRect().top
}

export function firstDiffThreadInView(host: HTMLElement): string | null {
  return scrollController(host).edgeItem('top', id => id.startsWith('diff-thread:'))?.id.slice(12) ?? null
}

/** A comment's author and its first line: less of it on screen is not read. */
const READABLE_NOTE = 56

/** The comments a reader can see now, in the discussion or in the threads of the diff. */
export function notesInView(host: HTMLElement): string[] {
  const controller = scrollController(host)
  return [...controller.entries()].filter(([key, note]) => key.startsWith('note:') && controller.isVisible(note, READABLE_NOTE)).map(([key]) => key.slice('note:'.length))
}

export function restoreAnchor(host: HTMLElement, anchor: ScrollAnchor) {
  const controller = scrollController(host)
  if (controller.holding) return
  const thread = 'thread:' + anchor.threadId
  if (controller.element(anchor.id)) controller.restore(anchor)
  else if (controller.element(thread)) controller.restore({ ...anchor, id: thread })
  else if (controller.element('thread-slot:' + anchor.threadId)) controller.restore(anchor)
}
