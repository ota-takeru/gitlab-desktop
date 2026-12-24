import { useQueryClient } from '@tanstack/react-query'
import { memo, useEffect, useEffectEvent, useRef, type RefObject } from 'react'

import { useScreenActive } from '../../app/stack/context'
import { useNotify } from '../../components/feedbackContext'
import { scrollController } from '../../ui/scrollController'
import type { MergeRequest, Note } from '../../types/gitlab'
import { useConnection } from '../connections/connectionContext'
import { usePersonalWorkspace } from '../shared/personalWorkspace'
import { todoNoteId } from './activityFeed'
import { notesInView } from './discussionScroll'
import { readTodos, useLoadedMergeRequestNotifications } from './todoCache'

/** How long a comment stays on screen until it counts as read, so one passed while scrolling does not. */
const READ_MS = 1000
/** How often the comments on screen are looked at until then. */
const LOOK_MS = 250

interface Props {
  mergeRequest: MergeRequest
  /** The scroll box of the tab shown. */
  scrollRef: RefObject<HTMLElement | null>
  /** The comments loaded. */
  notes: Note[]
  unreadNoteIds: string[]
  /** The description is pulled down over the tab, and hides comments under it. */
  covered: boolean
  onRead: (notes: Note[]) => void
  /** The reader went on to another screen. */
  onLeave: () => void
}

/** Whether someone can be reading the window: it has the focus and is not minimized. */
function isLookedAt(): boolean {
  return document.hasFocus() && document.visibilityState === 'visible'
}

/** Calls `onChange` whenever the window may have begun or stopped being looked at. */
function watchLooking(onChange: () => void): () => void {
  window.addEventListener('focus', onChange)
  window.addEventListener('blur', onChange)
  document.addEventListener('visibilitychange', onChange)
  return () => {
    window.removeEventListener('focus', onChange)
    window.removeEventListener('blur', onChange)
    document.removeEventListener('visibilitychange', onChange)
  }
}

/**
 * Reads the notifications of the MR shown, while the window has the focus. A comment is read once it has been on
 * screen for a moment, and a To-Do about it (a mention) is marked done in GitLab with it. What the MR's page says by
 * itself (a push, a failed pipeline, a request to review) is read as the MR shows, on this device only: its To-Do may
 * be work still to do, so GitLab keeps it. It is a component of its own, so the MR does not render again for it.
 */
export const ReadShownNotifications = memo(function ReadShownNotifications({ covered, mergeRequest, notes, onLeave, onRead, scrollRef, unreadNoteIds }: Props) {
  const { iid, projectId, updatedAt } = mergeRequest
  const active = useScreenActive()
  const { session } = useConnection()
  const sessionId = session?.id ?? null
  const workspace = usePersonalWorkspace(session, () => '')
  const queryClient = useQueryClient()
  const notify = useNotify()
  const todos = useLoadedMergeRequestNotifications(sessionId, projectId, iid)
  /** When each comment on screen came there. */
  const seen = useRef(new Map<string, number>())
  /** Comments read here once: where the device cannot store that, they are not read over and over. */
  const told = useRef(new Set<string>())
  /** To-Dos marked done here once: one GitLab refused is left to the reader. */
  const sent = useRef(new Set<string>())

  const isWaiting = useEffectEvent((id: string) => unreadNoteIds.includes(id) && !told.current.has(id) || todos.some((todo) => todoNoteId(todo) === id && !sent.current.has(todo.id)))
  const read = useEffectEvent((ids: string[]) => {
    const unread = notes.filter((note) => ids.includes(note.id) && unreadNoteIds.includes(note.id) && !told.current.has(note.id))
    for (const note of unread) told.current.add(note.id)
    if (unread.length) onRead(unread)
    const about = todos.filter((todo) => ids.includes(todoNoteId(todo) ?? '') && !sent.current.has(todo.id))
    for (const todo of about) sent.current.add(todo.id)
    if (sessionId) void readTodos(queryClient, notify, sessionId, about)
  })
  const waiting = [...unreadNoteIds, ...todos.map(todoNoteId)].filter(Boolean).join(' ')
  useEffect(() => {
    const host = scrollRef.current
    const since = seen.current
    if (covered) since.clear()
    if (!active || covered || !waiting || !host) return
    let timer: number | undefined
    const look = () => {
      timer = undefined
      if (!isLookedAt()) { since.clear(); return }
      const now = Date.now()
      const shown = notesInView(host).filter(isWaiting)
      for (const id of since.keys()) if (!shown.includes(id)) since.delete(id)
      for (const id of shown) if (!since.has(id)) since.set(id, now)
      const done = shown.filter((id) => now - (since.get(id) ?? now) >= READ_MS)
      for (const id of done) since.delete(id)
      if (done.length) read(done)
      if (since.size) schedule()
    }
    const schedule = () => { if (timer === undefined) timer = window.setTimeout(look, LOOK_MS) }
    const stopWatching = scrollController(host).subscribe(schedule)
    const stopLooking = watchLooking(() => { since.clear(); schedule() })
    schedule()
    return () => { window.clearTimeout(timer); stopWatching(); stopLooking() }
  }, [active, covered, scrollRef, waiting])

  const until = [updatedAt, ...todos.filter((todo) => todoNoteId(todo) === null).map((todo) => todo.createdAt)]
    .reduce((latest, date) => Date.parse(date) > Date.parse(latest) ? date : latest)
  const readEvents = useEffectEvent(() => { if (sessionId && isLookedAt()) workspace.markActivityRead({ iid, projectId }, until) })
  useEffect(() => {
    if (!active) return
    readEvents()
    return watchLooking(() => readEvents())
  }, [active, iid, projectId, sessionId, until])

  const leave = useEffectEvent(() => { seen.current.clear(); told.current.clear(); onLeave() })
  useEffect(() => { if (!active) leave() }, [active])
  return null
})
