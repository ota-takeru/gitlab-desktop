import { useEffect, useEffectEvent } from 'react'
import type { MergeRequest, Note } from '../../types/gitlab'
import { useConnection } from '../connections/connectionContext'
import { usePersonalWorkspace } from '../shared/personalWorkspace'
import { useDiscussionWindow } from './useDiscussionWindow'
import { rememberComposerTarget } from '../../components/useComposerBuffer'

export function useReviewActivity(mergeRequest: MergeRequest, workspace: ReturnType<typeof usePersonalWorkspace>, commentNotes: Note[], discussionWindow: ReturnType<typeof useDiscussionWindow>) {
  const { session } = useConnection()
  const { projectId: resourceId, iid } = mergeRequest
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
