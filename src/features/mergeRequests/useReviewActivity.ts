import { useEffect, useEffectEvent, useRef } from 'react'
import { useT } from '../../i18n/useT'
import type { MergeRequest, Note } from '../../types/gitlab'
import { useConnection } from '../connections/connectionContext'
import { usePersonalWorkspace } from '../shared/personalWorkspace'
import { notifyWorkspace } from '../../lib/notifications'
import { useDiscussionWindow } from './useDiscussionWindow'
import { rememberComposerTarget } from '../../components/useComposerBuffer'

export function useReviewActivity(mergeRequest: MergeRequest, workspace: ReturnType<typeof usePersonalWorkspace>, commentNotes: Note[], discussionWindow: ReturnType<typeof useDiscussionWindow>) {
  const { session } = useConnection()
  const { projectId: resourceId, iid } = mergeRequest
  const t = useT()
  const previousCommentIds = useRef<{ sessionId: string; notes: Map<string, string> } | null>(null)
  // These record what is shown when the MR, the account or what is known of the MR changes, reading the latest workspace.
  const recordRecent = useEffectEvent(() => { if (session && mergeRequest) workspace.recordRecent({ projectId: resourceId, iid }) })
  const mergeRequestLoaded = Boolean(mergeRequest)
  useEffect(() => { recordRecent() }, [session?.id, resourceId, iid, mergeRequestLoaded])
  // The sidebar tab shows the title and state as last seen here.
  const tabMeta = mergeRequest ? { projectPath: mergeRequest.projectPath ?? '', state: mergeRequest.state, title: mergeRequest.title } : null
  const rememberTab = useEffectEvent(() => { if (session && tabMeta) workspace.rememberTab({ projectId: resourceId, iid }, tabMeta) })
  useEffect(() => { rememberTab() }, [session?.id, resourceId, iid, tabMeta?.title, tabMeta?.state, tabMeta?.projectPath])
  // The close confirmation names this MR if it holds unsent input.
  const rememberTarget = useEffectEvent(() => { if (tabMeta) rememberComposerTarget(session, resourceId, iid, { projectPath: tabMeta.projectPath, title: tabMeta.title }) })
  useEffect(() => { rememberTarget() }, [session, resourceId, iid, tabMeta?.title, tabMeta?.projectPath])
  // Recording reads the latest workspace without rerunning on each of its changes (its own included).
  const observeComments = useEffectEvent((notes: Note[], complete: boolean) => workspace.observe({ projectId: resourceId, iid }, notes, complete))
  useEffect(() => {
    if (!session) return
    observeComments(commentNotes, discussionWindow.ready && !discussionWindow.error)
  }, [commentNotes, session, resourceId, iid, discussionWindow.ready, discussionWindow.error])
  // Pushes, approvals and state changes are on the MR's page, so they are read while it is shown.
  const markActivityRead = useEffectEvent((updatedAt: string) => workspace.markActivityRead({ projectId: resourceId, iid }, updatedAt))
  useEffect(() => {
    if (!session || !mergeRequest?.updatedAt) return
    markActivityRead(mergeRequest.updatedAt)
  }, [session, resourceId, iid, mergeRequest?.updatedAt])
  const latestDiscussions = discussionWindow.latest
  useEffect(() => {
    if (!session || !latestDiscussions?.data || latestDiscussions.source !== 'network' || discussionWindow.error) return
    const currentNotes = latestDiscussions.data.flatMap((discussion) => discussion.notes).filter((note) => !note.system && note.author.id !== session.user.id)
    const previous = previousCommentIds.current
    if (previous?.sessionId === session.id && workspace.settings.notifyComments) {
      const added = currentNotes.filter((note) => previous.notes.has(note.id) && previous.notes.get(note.id) !== (note.updatedAt || note.createdAt) || !previous.notes.has(note.id) && Date.parse(note.createdAt) > Math.max(0, ...Array.from(previous.notes.values(), (date) => Date.parse(date))))
      // A click opens the first of them.
      const first = [...added].sort(compareNotesByTime)[0]
      if (first) void notifyWorkspace(t('mergeRequest.detail.newComments', { count: added.length }), mergeRequest?.webUrl ? `${mergeRequest.webUrl}#note_${first.id}` : undefined).catch(() => undefined)
    }
    previousCommentIds.current = { sessionId: session.id, notes: new Map([...(previous?.sessionId === session.id ? previous.notes : []), ...currentNotes.map((note) => [note.id, note.updatedAt || note.createdAt] as const)]) }
  }, [discussionWindow.error, latestDiscussions, mergeRequest?.webUrl, session, t, workspace.settings.notifyComments])
  return {
    tabMeta,
  }
}
export function compareNotesByTime(left: Note, right: Note): number {
  const leftTime = Date.parse(left.createdAt)
  const rightTime = Date.parse(right.createdAt)
  return (Number.isNaN(leftTime) ? Number.NEGATIVE_INFINITY : leftTime) - (Number.isNaN(rightTime) ? Number.NEGATIVE_INFINITY : rightTime) || left.id.localeCompare(right.id)
}

/** The MR's people for mention candidates: author, reviewers, assignees, then the latest commenters; not the current user. */
