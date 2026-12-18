import { useQueryClient } from '@tanstack/react-query'
import { createContext, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef } from 'react'
import { useWriteSafety } from '../../components/useAction'
import type { ComponentProps } from 'react'
import type { MergePanel } from './MergePanel'
import type { Discussion, Note, Position, GitLabUser, ApprovalsQuery, MergeRequest, MergeRequestQuery } from '../../types/gitlab'
import { useConnection } from '../connections/connectionContext'
import { useQueryRefreshAllowed } from '../shared/QueryRefreshPolicy'
import { useGitLabMutation } from '../shared/useGitLabMutation'
import { useGitLabQuery } from '../shared/useGitLabQuery'

export function useMergeRequestController(initialMergeRequest: MergeRequest) {
  const { session } = useConnection()
  const { projectId: resourceId, iid } = initialMergeRequest
  const queryClient = useQueryClient()
  // Opening the MR, or showing it again from the kept screens, reads what it shows from GitLab at once:
  // data read under half a minute ago is otherwise shown as it is, and a hidden screen reads nothing,
  // so a comment posted meanwhile (the one a notification tells of) would wait for the next poll.
  const refreshAllowed = useQueryRefreshAllowed()
  const openedSessionId = session?.id
  useEffect(() => {
    if (!refreshAllowed || !openedSessionId) return
    // Every read of the MR: its details, discussions, approvals...
    void queryClient.refetchQueries({ queryKey: ['gitlab', openedSessionId, { iid, projectId: resourceId }], type: 'active' }, { cancelRefetch: false })
  }, [iid, openedSessionId, queryClient, refreshAllowed, resourceId])

  const currentQuery = useMemo(() => ({ iid, kind: 'mr' as const, projectId: resourceId }), [iid, resourceId])
  const currentResult = useGitLabQuery<MergeRequestQuery>(session?.id ?? null, currentQuery)
  const approvalsQuery = useMemo<ApprovalsQuery | null>(() => ({ iid, kind: 'approvals', projectId: resourceId } as ApprovalsQuery), [iid, resourceId])
  const approvalsResult = useGitLabQuery<ApprovalsQuery>(session?.id ?? null, approvalsQuery)
  const mutationInstanceId = useId()
  const setReviewUnsafe = useWriteSafety(`review:${session?.id ?? 'none'}:${resourceId}:${iid}:${mutationInstanceId}`)
  const mutationResourceKey = useMemo(() => JSON.stringify({ iid, projectId: resourceId }), [iid, resourceId])
  const mutation = useGitLabMutation(session?.id ?? null, mutationResourceKey, setReviewUnsafe)
  // A thread opened from the diff, shown once the discussion tab has settled.
  const pendingThreadRef = useRef<string | null>(null)
  // The diff line button that opened the line comment editor.
  const lineOpenerRef = useRef<HTMLElement | null>(null)
  // A diff thread in another file reached with N / P, focused once its file is shown.
  const pendingDiffThreadRef = useRef<{ id: string; path: string } | null>(null)

  return {
    currentQuery, currentResult, approvalsQuery, approvalsResult, mutation,
    pendingThreadRef, pendingDiffThreadRef, lineOpenerRef,
  }
}

export const MergeRequestController = createContext<ReturnType<typeof useMergeRequestController> | null>(null)

export function useReview() {
  const controller = useContext(MergeRequestController)
  if (!controller) throw new Error('Missing MergeRequestController')
  return controller
}

type MergePanelProps = ComponentProps<typeof MergePanel>
interface ReviewCommands {
  onMarkRead: (notes: Note[]) => void
  onOpenPosition: (position: Position) => void
  onDeleteNote: (note: Note) => Promise<boolean>
  onEditNote: (note: Note, body: string) => Promise<boolean>
  onResolve: (discussion: Discussion, resolved: boolean) => Promise<boolean>
  onFocusNoteDone: () => void
  onLoadOlder: () => void
  onRetryOlder: () => void
  onApplySuggestion: (ids: string[], message?: string) => Promise<boolean>
  onOpenSuggestion: () => void
  onToggleNoteReaction: (note: Note, name: string, add: boolean) => Promise<boolean>
  onCopyLink: () => void
  onOpenInGitLab: () => void
  onRefresh: () => void
  onRetryApprovals: () => void
  onToggleApproval: () => void
  onTogglePin: () => void
  onCancelAutoMerge: () => void
  onCancelEdit: () => void
  onChangeEdit: (body: string) => void
  onMerge: MergePanelProps['onMerge']
  onMergeFocused: () => void
  onRerequestReview: (user: GitLabUser) => void
  onResolveMerge: MergePanelProps['onResolve']
  onSaveEdit: () => void
  onStartEdit: () => void
  onToggleReaction: (name: string, add: boolean) => void
  onUploadAttachment: (file: File) => Promise<string | null>
}

export const ReviewCommandsContext = createContext<ReviewCommands | null>(null)

export function useReviewCommands() {
  const commands = useContext(ReviewCommandsContext)
  if (!commands) throw new Error('Missing review commands')
  return commands
}

// Event handlers always operate on the last committed screen, even during a tab transition.
// Updating the selected file or refreshing a page must not invalidate all toolbar buttons.
export function useCommandBindings(handlers: ReviewCommands) {
  const latestRef = useRef(handlers)
  useLayoutEffect(() => { latestRef.current = handlers }, [handlers])
  return useMemo<ReviewCommands>(() => ({
    onMarkRead: (...args) => latestRef.current.onMarkRead(...args),
    onOpenPosition: (...args) => latestRef.current.onOpenPosition(...args),
    onDeleteNote: (...args) => latestRef.current.onDeleteNote(...args),
    onEditNote: (...args) => latestRef.current.onEditNote(...args),
    onResolve: (...args) => latestRef.current.onResolve(...args),
    onFocusNoteDone: (...args) => latestRef.current.onFocusNoteDone(...args),
    onLoadOlder: (...args) => latestRef.current.onLoadOlder(...args),
    onRetryOlder: (...args) => latestRef.current.onRetryOlder(...args),
    onApplySuggestion: (...args) => latestRef.current.onApplySuggestion(...args),
    onOpenSuggestion: (...args) => latestRef.current.onOpenSuggestion(...args),
    onToggleNoteReaction: (...args) => latestRef.current.onToggleNoteReaction(...args),
    onCopyLink: (...args) => latestRef.current.onCopyLink(...args),
    onOpenInGitLab: (...args) => latestRef.current.onOpenInGitLab(...args),
    onRefresh: (...args) => latestRef.current.onRefresh(...args),
    onRetryApprovals: (...args) => latestRef.current.onRetryApprovals(...args),
    onToggleApproval: (...args) => latestRef.current.onToggleApproval(...args),
    onTogglePin: (...args) => latestRef.current.onTogglePin(...args),
    onCancelAutoMerge: (...args) => latestRef.current.onCancelAutoMerge(...args),
    onCancelEdit: (...args) => latestRef.current.onCancelEdit(...args),
    onChangeEdit: (...args) => latestRef.current.onChangeEdit(...args),
    onMerge: (...args) => latestRef.current.onMerge(...args),
    onMergeFocused: (...args) => latestRef.current.onMergeFocused(...args),
    onRerequestReview: (...args) => latestRef.current.onRerequestReview(...args),
    onResolveMerge: (...args) => latestRef.current.onResolveMerge(...args),
    onSaveEdit: (...args) => latestRef.current.onSaveEdit(...args),
    onStartEdit: (...args) => latestRef.current.onStartEdit(...args),
    onToggleReaction: (...args) => latestRef.current.onToggleReaction(...args),
    onUploadAttachment: (...args) => latestRef.current.onUploadAttachment(...args),
  }), [])
}
