import { returnFocus } from '../../app/commands/returnFocus'
import ArrowBackRoundedIcon from '../../ui/icons/ArrowBackRounded'
import { Alert } from '../../ui/Alert'
import { Button } from '../../ui/Button'
import { createRef, startTransition, useCallback, useDeferredValue, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { ConfirmScope, type ConfirmOptions } from '../../components/Feedback'
import { useConfirm, useNotify, type NotifyOptions } from '../../components/feedbackContext'
import { DiffScreen } from '../../app/shell/AppFrame'
import { Screen } from '../../app/shell/Screen'
import { ScreenStack } from '../../app/stack/ScreenStack'
import { ScreenShown } from '../../app/timing/ScreenShown'
import { useMemoryPressure } from '../shared/MemoryPressure'
import { MarkdownLinkProvider } from '../../components/MarkdownLinks'
import { ReactionBar } from '../../components/ReactionBar'
import { applyOwnReaction } from '../../lib/awardEmoji'
import { useT } from '../../i18n/useT'
import { useCommands } from '../../app/commands/useCommands'
import { UnsentLineComment } from './ReplyField'
import { shortSha } from '../../lib/format'
import { uploadGitLabAttachment } from '../../lib/attachments'
import { createRequestId, normalizeGitLabError, openGitLabUrl, queryGitLab } from '../../lib/gitlab'
import { projectUrlOf } from '../../lib/markdownLinks'
import type { Approvals, AwardEmoji, Discussion, Draft, GitLabUser, GitLabAction, GitLabQuery, GitLabSnapshot, MergeRequest, MrApprovalsQuery, MrAwardsQuery, MrVersion, Note, NoteAwardsQuery, NoteDiscussionQuery, Position, ReviewResourceQuery } from '../../types/gitlab'
import { useConnection } from '../connections/connectionContext'
import { mrRefKey, usePersonalWorkspace } from '../shared/personalWorkspace'
import { useDiscussionWindow } from './useDiscussionWindow'
import { ReviewCommandsContext, useCommandBindings, MergeRequestController, useMergeRequestController, useReview } from './MergeRequestController'
import { useDescriptionEdit } from '../../components/editorSession'
import { Freshness, ReadView } from '../../components/ReadView'
import { useMergeActions } from './useMergeActions'
import { mergeView } from './mergeActions'
import { DiffViewportContext } from './diffViewPrefs'
import { createDescriptionView, useDescriptionView } from './descriptionView'
import { captureAnchor, firstDiffThreadInView, positionAtLatest, revealThread, threadsInOrder } from './discussionScroll'
import { registerScrollItem, scrollController } from '../../ui/scrollController'
import { useScreenReady } from '../../app/stack/context'
import { applyConfirmedGitLabChange, gitLabQueryKey, useGitLabQuery } from '../shared/useGitLabQuery'
import { renderDiscussionCode } from './renderDiscussionCode'
import { listMissesFiles } from './omittedDiff'
import { diffFileOrder } from './diffFileOrder'
import { LocalChanges, LocalStatusBadge } from './LocalChanges'
import { prefetchLocalChanges } from './localChangesQuery'
import { lineKey, positionLabel, threadsByLine } from './diffLineThreads'
import { useStableCallback } from '../shared/useStableCallback'
import { isMissingOlder, isUnresolvedDiscussion } from './discussionStatus'
import { hasQuickAction, plainExcerpt } from './discussionText'
import { MergeRequestPeopleDialog } from './MergeRequestPeopleDialog'
import { PipelinesTab } from './PipelinesTab'
import type { MergeResolution } from './mergeActions'
import type { SuggestionActions } from './SuggestionBlock'
import { suggestionSourceLines } from './suggestions'
import { ReadShownNotifications } from './ReadShownNotifications'
import { clearComposerBuffer, composerBufferText, createComposerBackendKey, createComposerBufferKey, discardSavedComposerBuffer, moveComposerBuffer, moveSavedComposerBuffer, flushComposerBuffers, type LineCommentText } from '../../components/useComposerBuffer'
import { ChangesTab } from './MergeRequestChangesTab'
import { type DraftStatus } from './DraftList'
import { usePagedRead } from '../shared/usePagedRead'
import { DescriptionSheet, type EditableDetail } from './MergeRequestDescription'
import { LabelsDialog, MilestoneDialog } from './MergeRequestDetailDialogs'
import { diffFileAnchor, diffPageUrl, discussionPageUrl, pipelinesPageUrl } from './mergeRequestLocation'
import { executeAction, useAction } from '../../components/useAction'
import { actionLabel } from './reviewActions'
import { Divider, Surface } from '../../ui/Surface'
import styles from './MergeRequestDetail.module.css'
import { BufferedReviewComposer } from './BufferedReviewComposer'
import { DiscussionTab } from './DiscussionTab'
import { HeaderBar, TabBar, MergeRequestSummary } from './ReviewHeader'
import { ReviewDescription } from './ReviewDescription'
import { MergeDialog } from './MergeDialog'
import { useChangesState } from './useChangesState'
import { useReviewActivity, compareNotesByTime } from './useReviewActivity'
import { useReviewerOffer } from './useReviewerOffer'
import { useWriteVerification } from './useWriteVerification'
import { findCurrentLine, type CurrentLine } from './currentLine'
import { UnsentRepliesProvider } from './UnsentRepliesProvider'
import { useOutdatedLineComments } from './useOutdatedLineComments'

export type ReviewTab = 'discussion' | 'changes' | 'pipelines'
type DraftsQuery = ReviewResourceQuery & { kind: 'drafts' }
/** 「すべて公開」 reads at most this many pages of drafts before publishing. */
const MAX_DRAFT_PAGES = 50

export interface MergeRequestDetailProps {
  initialMergeRequest: MergeRequest
  /** Returns to the list the MR was opened from, when the MR can no longer be shown. */
  onBack?: () => void
  /** Where onBack returns to, such as 「レビュー依頼に戻る」. */
  backLabel?: string
  onOpenProject?: () => void
  /** The tab, when the caller keeps it (in the window location, so Back returns to the previous tab). */
  tab?: ReviewTab
  onTabChange?: (tab: ReviewTab) => void
  /** The discussion starts at its top, with the description, instead of where the reader has to go on. */
  startAtDescription?: boolean
  /** A comment a link named, shown on the discussion tab once its threads have loaded. */
  focusNote?: { noteId: string } | null
  /** The named comment was shown, or is not among the comments. */
  onNoteFocused?: () => void
}

/** Whether an approvals batch key names the MR; without a project path every batch may. */
function holdsMergeRequest(query: MrApprovalsQuery, projectPath: string | null | undefined, iid: string): boolean {
  return !projectPath || query.items.some((item) => item.iid === iid && item.projectPath === projectPath)
}

export function MergeRequestDetail(props: MergeRequestDetailProps) {
  const { initialMergeRequest, onBack } = props
  const controller = useMergeRequestController(initialMergeRequest)
  const { currentResult } = controller
  const t = useT()
  const backLabel = props.backLabel ?? t('mergeRequest.detail.back')
  const accessDenied = currentResult.error?.code === 'AUTH_REQUIRED' || currentResult.error?.code === 'FORBIDDEN' || currentResult.error?.code === 'NOT_FOUND'
  const mergeRequest = accessDenied ? null : currentResult.data ?? initialMergeRequest
  if (!mergeRequest) {
    return <div className={styles.accessDenied}>{onBack ? <Button onClick={onBack} icon={<ArrowBackRoundedIcon />} className={styles.alignStart}>{backLabel}</Button> : null}<Alert tone="danger">{t('mergeRequest.detail.accessDenied')}</Alert></div>
  }
  return <MergeRequestController value={controller}>
    <ReviewScreen {...props} mergeRequest={mergeRequest} />
  </MergeRequestController>
}

function ReviewScreen({ mergeRequest, focusNote, initialMergeRequest, onNoteFocused, onOpenProject, onTabChange, startAtDescription = false, tab }: MergeRequestDetailProps & { mergeRequest: MergeRequest }) {
  const { projectId: resourceId, iid } = initialMergeRequest
  const { currentQuery, currentResult, approvalsQuery, approvalsResult, mutation, pendingThreadRef, pendingDiffThreadRef, lineOpenerRef } = useReview()
  const t = useT()
  const { session } = useConnection()
  // The review reads this MR's read comments and its pin; other writes do not render it again.
  const workspace = usePersonalWorkspace(session, (data) => {
    const refKey = mrRefKey(initialMergeRequest)
    return JSON.stringify([data.reading[refKey]?.read, data.pinned.some((item) => mrRefKey(item) === refKey)])
  })
  const sectionRef = useRef<HTMLElement | null>(null)
  const queryClient = useQueryClient()
  const [localTab, setLocalTab] = useState<ReviewTab>('discussion')
  const selectedTab = tab ?? localTab
  // The tab renders in a transition, as the location does, so another click can interrupt it; the strip follows the
  // click at once (TabRow).
  const activeTab = selectedTab
  const [tabs] = useState(() => {
    const tabScroll = () => ({ scrollRef: createRef<HTMLDivElement>(), position: createRef<number>() })
    return { discussion: tabScroll(), changes: tabScroll(), pipelines: tabScroll() }
  })
  const { scrollRef } = tabs[activeTab]
  const memoryConstrained = useMemoryPressure()
  const setActiveTab = (next: ReviewTab) => { if (onTabChange) onTabChange(next); else setLocalTab(next) }
  // Whether the discussion is where the reader starts in it, and the comment it opened at.
  const [placeSaved, setPlaceSaved] = useState(startAtDescription)
  const openingRef = useRef<HTMLElement | null>(null)
  // Opened at the description, the MR shows it first: the threads and the comment box under it are drawn once it is on
  // screen. Drawn before, they and what they read would hold it back.
  const heldBack = useScreenReady() !== null
  const [threadsDue, setThreadsDue] = useState(!startAtDescription)
  if (!threadsDue && !heldBack) setThreadsDue(true)
  const threadsDrawn = useDeferredValue(threadsDue)
  const [mergeOpen, setMergeOpen] = useState(false)
  // The same across renders for the memoized header.
  const openMerge = useCallback(() => setMergeOpen(true), [])
  // The pipeline or job the pipelines tab shows; only the "open in GitLab" button reads it.
  const shownPipelineUrl = useRef<string | null>(null)
  const setShownPipelineUrl = useCallback((url: string | null) => { shownPipelineUrl.current = url }, [])
  const [descriptionEdit, setDescriptionEdit] = useDescriptionEdit(session, resourceId, iid)
  const [replyDiscussion, setReplyDiscussion] = useState<Discussion | null>(null)
  // The description is at the top of the discussion; elsewhere it is pulled down over the tab, which stays where it is.
  // Another tab puts it away. Asked for while a tab is still to come, it waits for that tab.
  const [descriptionTab, setDescriptionTab] = useState<ReviewTab | null>(null)
  const descriptionOpen = descriptionTab === activeTab
  const closeDescription = useCallback(() => setDescriptionTab(null), [])
  const [descriptionView] = useState(() => createDescriptionView(startAtDescription))
  const descriptionRef = useRef<HTMLDivElement | null>(null)
  const descriptionPosition = useRef<number | null>(null)
  const pendingDescriptionRef = useRef(false)
  useDescriptionView(descriptionView, activeTab === 'discussion', descriptionRef, tabs.discussion.scrollRef, closeDescription)
  // Any tab change, including Back, closes the reply; its text stays in the composer buffer.
  const [replyTab, setReplyTab] = useState(activeTab)
  if (replyTab !== activeTab) { setReplyTab(activeTab); setReplyDiscussion(null); if (!descriptionOpen) setDescriptionTab(null) }
  const {
    viewPosition, setViewPosition, pendingFileTarget, setPendingFileTarget, selectedFile, shownFile,
    setSelectedFile, chosenCommit, setSelectedCommit, chosenCompareVersion, setCompareVersion,
    chosenCompareTo, setCompareTo, chosenLocalChanges, setLocalChanges, chosenLocalFrom,
    setLocalFrom, selectedCommit, compareVersion, compareTo, localFrom,
    localScope, setLocalScope, setFileView, position,
    setPosition, movingLine, runMovingLine, positionError, setPositionError,
    mergeRequestHeadSha, comparing, showingLocal, readOnlyChanges, diffsResult,
    commitDiffResult, versionCompareResult, versionsResult, commitsResult, changesResult,
    diffs, commits, selectedDiff, selectionPending, resolvedFileView,
    fileSha, beforeFileSha, fileResult,
  } = useChangesState(mergeRequest, activeTab)
  const prefetchLocal = useCallback(() => {
    if (session && mergeRequestHeadSha && !chosenLocalChanges) {
      prefetchLocalChanges(queryClient, { sessionId: session.id, projectId: resourceId, headSha: mergeRequestHeadSha, sourceBranch: mergeRequest.sourceBranch })
    }
  }, [chosenLocalChanges, mergeRequest.sourceBranch, mergeRequestHeadSha, queryClient, resourceId, session])
  const [draftPage, setDraftPage] = usePagedRead()
  const [selectedDrafts, setSelectedDrafts] = useState<string[]>([])
  const [draftStatuses, setDraftStatuses] = useState<Record<string, DraftStatus>>({})
  // The draft being edited; its text is kept in the composer buffer.
  const [draftEditId, setDraftEditId] = useState<string | null>(null)
  // Kept here, not in the discussion list, so an edit stays open across tab changes.
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null)
  const { busy: publishingAll, run: runPublishingAll } = useAction()
  const { active: approvalWriting, run: runApproval } = useAction()
  const { busy: retryingApprovals, run: runRetryingApprovals } = useAction()
  const [dismissedError, setDismissedError] = useState<unknown>(null)
  const confirm = useConfirm()
  const notify = useNotify()
  const [peopleEditor, setPeopleEditor] = useState<'assignees' | 'reviewers' | null>(null)
  const [detailEditor, setDetailEditor] = useState<EditableDetail | null>(null)
  /** The people a comment mentioned, chosen as the reviewer editor opens from its notice. */
  const [suggestedReviewers, setSuggestedReviewers] = useState<GitLabUser[]>()

  // The changes tab shows pending line comments under their lines too.
  const draftQuery = useMemo<DraftsQuery | null>(() => activeTab === 'discussion' || activeTab === 'changes' ? ({ iid, kind: 'drafts', page: draftPage, projectId: resourceId } as DraftsQuery) : null, [activeTab, draftPage, iid, resourceId])

  // The changes tab shows line comments too, so it keeps the discussions loaded. The editor of assignees and
  // reviewers offers the people who commented, on any tab.
  const discussionWindow = useDiscussionWindow(session?.id ?? null, resourceId, iid, activeTab === 'discussion' || activeTab === 'changes' || peopleEditor !== null)
  const draftsResult = useGitLabQuery<DraftsQuery>(session?.id ?? null, draftQuery)

  const discussionAccessDenied = ['AUTH_REQUIRED', 'FORBIDDEN', 'NOT_FOUND'].includes(discussionWindow.error?.code ?? '')
  const windowDiscussions = useMemo(() => discussionAccessDenied ? [] : discussionWindow.discussions, [discussionAccessDenied, discussionWindow.discussions])
  // A linked comment not read yet (often a reply filed under an old thread's page) has its thread read on its own,
  // beside the pages. That thread shows first, apart above the threads read, until the older pages reach it;
  // only while it is older than all of them, so the list keeps GitLab's order.
  const [linkedNoteId, setLinkedNoteId] = useState<string | null>(null)
  if (focusNote && linkedNoteId !== focusNote.noteId && !windowDiscussions.some((discussion) => discussion.notes.some((note) => note.id === focusNote.noteId))) setLinkedNoteId(focusNote.noteId)
  const linkedQuery = useMemo<NoteDiscussionQuery | null>(() => linkedNoteId ? { iid, kind: 'noteDiscussion', noteId: linkedNoteId, projectId: resourceId } : null, [iid, linkedNoteId, resourceId])
  const linkedResult = useGitLabQuery<NoteDiscussionQuery>(session?.id ?? null, linkedQuery)
  const linkedSettled = !linkedQuery || linkedResult.snapshot !== null || linkedResult.error !== null
  const detachedDiscussion = useMemo(() => {
    const linked = linkedResult.data
    if (!linked?.notes.length || !discussionWindow.ready || windowDiscussions.some((discussion) => discussion.id === linked.id)) return null
    const oldest = windowDiscussions[0]?.notes[0]
    return !oldest || compareNotesByTime(linked.notes[0], oldest) < 0 ? linked : null
  }, [discussionWindow.ready, linkedResult.data, windowDiscussions])
  const discussions = useMemo(() => detachedDiscussion ? [detachedDiscussion, ...windowDiscussions] : windowDiscussions, [detachedDiscussion, windowDiscussions])
  // One function: what each excerpt shows reaches it from the DiscussionCodeProvider in the Discussion tab.
  const renderCodeContext = session ? renderDiscussionCode : undefined
  const drafts = (draftsResult.data ?? []) as Draft[]
  const approvals = approvalsResult.data as Approvals | null
  const commentNotes = useMemo(() => discussions.flatMap((discussion) => discussion.notes).filter((note) => !note.system), [discussions])
  const mentionParticipants = useMemo(() => mergeRequestParticipants(mergeRequest, commentNotes, session?.user.id), [commentNotes, mergeRequest, session?.user.id])
  // The same unread comments keep the same list, so what is worked out from it (the opening place, the
  // outline, each thread's unread mark) is not worked out again whenever anything else renders the MR.
  const unreadKey = workspace.unreadIds({ projectId: resourceId, iid }, commentNotes).join('\n')
  const unreadNoteIds = useMemo(() => unreadKey ? unreadKey.split('\n') : [], [unreadKey])
  // Comments are read as they are shown. Until the reader leaves the MR they keep their mark and their place, so what
  // is new can still be told, and no reply folds away while it is read.
  const [readHere, setReadHere] = useState<readonly string[]>(noNoteIds)
  const newKey = commentNotes.filter((note) => unreadNoteIds.includes(note.id) || readHere.includes(note.id)).map((note) => note.id).join('\n')
  const newNoteIds = useMemo(() => newKey ? newKey.split('\n') : [], [newKey])
  const markShownRead = (notes: Note[]) => {
    startTransition(() => setReadHere((current) => [...current, ...notes.map((note) => note.id)]))
    workspace.markRead({ projectId: resourceId, iid }, notes)
  }
  // Without any read there is nothing to forget, and leaving the MR renders it no further time.
  const forgetReadHere = () => { if (readHere.length) setReadHere(noNoteIds) }
  // Reactions on the comments shown, read back to the oldest one in a single GraphQL request.
  const projectPath = mergeRequest?.projectPath ?? null
  const sinceNoteId = useMemo(() => oldestNoteId(commentNotes), [commentNotes])
  const noteAwardsQuery = useMemo<NoteAwardsQuery | null>(() => (activeTab === 'discussion' || activeTab === 'changes') && projectPath && sinceNoteId ? { iid, kind: 'noteAwards', projectPath, sinceNoteId } : null, [activeTab, iid, projectPath, sinceNoteId])
  const noteAwardsResult = useGitLabQuery<NoteAwardsQuery>(session?.id ?? null, noteAwardsQuery)
  const awardsByNote = useMemo(() => new Map((noteAwardsResult.data ?? []).map((entry) => [entry.noteId, entry.awards])), [noteAwardsResult.data])
  // Read with the reactions, as GitLab's REST notes have no edit time of their own.
  const editedAtByNote = useMemo(() => noteAwardsResult.data ? new Map(noteAwardsResult.data.map((entry) => [entry.noteId, entry.lastEditedAt ?? null])) : undefined, [noteAwardsResult.data])
  const mrAwardsQuery = useMemo<MrAwardsQuery | null>(() => activeTab === 'discussion' ? { iid, kind: 'mrAwards', projectId: resourceId } : null, [activeTab, iid, resourceId])
  const mrAwardsResult = useGitLabQuery<MrAwardsQuery>(session?.id ?? null, mrAwardsQuery)
  // The discussion shows the reactions of both reads. When both are only out of date, the warning above it speaks for both.
  const reactionsWarned = Boolean(noteAwardsQuery && noteAwardsResult.error && noteAwardsResult.data && mrAwardsResult.error && mrAwardsResult.data)
  const {
    tabMeta,
  } = useReviewActivity(mergeRequest, workspace, commentNotes, discussionWindow)
  // The first time an MR opens, the discussion starts at its top, with the description. After that it opens at the
  // first unread comment, or the newest thread when everything is read. The position is applied before paint, and
  // only once the view's content (threads and drafts) has settled, so the
  // reader never sees the list jump. Returning from another tab restores the
  // previous position of this MR view.
  const discussionViewSettled = activeTab === 'discussion' && (discussionWindow.ready || Boolean(discussionWindow.error)) && !draftsResult.loading
  // A linked comment (from a notification, often just posted) is looked for once the loaded pages
  // were read again, since those shown from the cache or read a while ago may not have it yet.
  // One already shown, or in its thread read on its own, is gone to at once, and the pages are read again behind it.
  const refreshAllDiscussions = useEffectEvent(discussionWindow.refreshAll)
  const focusReadStarted = useRef<object | null>(null)
  const [focusRead, setFocusRead] = useState<object | null>(null)
  useEffect(() => {
    if (!focusNote || !discussionViewSettled || focusReadStarted.current === focusNote) return
    focusReadStarted.current = focusNote
    void refreshAllDiscussions().then(() => setFocusRead(focusNote))
  }, [discussionViewSettled, focusNote])
  const focusNoteShown = useMemo(() => Boolean(focusNote && discussions.some((discussion) => discussion.notes.some((note) => note.id === focusNote.noteId))), [discussions, focusNote])
  const currentUserId = session?.user.id
  const earliestUnreadNoteId = useMemo(() => {
    const unread = new Set(unreadNoteIds)
    const unreadNotes = commentNotes.filter((note) => unread.has(note.id))
    // When nothing by others has been read yet (a first visit), the newest comment is the useful start.
    const othersNotes = commentNotes.filter((note) => note.author.id !== currentUserId)
    if (unreadNotes.length === othersNotes.length) return null
    return unreadNotes.sort(compareNotesByTime)[0]?.id ?? null
  }, [commentNotes, currentUserId, unreadNoteIds])
  const latestNoteId = useMemo(() => [...commentNotes].sort(compareNotesByTime).at(-1)?.id ?? null, [commentNotes])
  // The place is set once the discussion settles; later unread changes must not move it.
  const waitingAtThreadsRef = useRef(false)
  const placeAtLatest = useEffectEvent((host: HTMLElement) => {
    // Threads that took a while leave a reader who has gone on by themself, up to the description or down, where they are.
    if (!waitingAtThreadsRef.current || scrollController(host).holding) {
      openingRef.current = positionAtLatest(host, earliestUnreadNoteId, latestNoteId)
      // With nothing said yet, the description is what there is to read.
      if (!openingRef.current && !discussionWindow.error) scrollController(host).reveal('description', { margin: true })
    }
    setPlaceSaved(true)
  })
  useLayoutEffect(() => {
    const host = scrollRef.current
    if (host && sectionRef.current && discussionViewSettled && !placeSaved) placeAtLatest(host)
  }, [discussionViewSettled, placeSaved, scrollRef])
  // Until the threads are read, their place is shown: the description above it would only pass by.
  useLayoutEffect(() => {
    const host = scrollRef.current
    if (activeTab !== 'discussion' || discussionViewSettled || placeSaved || waitingAtThreadsRef.current || !host) return
    const controller = scrollController(host)
    const threads = controller.element('discussion')
    if (!threads) return
    waitingAtThreadsRef.current = true
    controller.reveal('discussion')
    controller.hold(controller.anchorAt('discussion', threads))
  }, [activeTab, discussionViewSettled, placeSaved, scrollRef])
  // Editing the description from where it was pulled down goes to its place at the top of the discussion.
  useLayoutEffect(() => {
    const host = tabs.discussion.scrollRef.current
    if (!pendingDescriptionRef.current || activeTab !== 'discussion' || !host) return
    pendingDescriptionRef.current = false
    scrollController(host).reveal('description', { margin: true })
  })
  useLayoutEffect(() => {
    const target = pendingThreadRef.current
    if (!target || !discussionViewSettled) return
    pendingThreadRef.current = null
    if (scrollRef.current) revealThread(scrollRef.current, target)
  }, [discussionViewSettled, pendingThreadRef, scrollRef])
  useEffect(() => {
    if (!pendingFileTarget || activeTab !== 'changes' || diffsResult.loading || diffsResult.refreshing || !diffsResult.data) return
    const timer = globalThis.setTimeout(() => {
      if (diffsResult.data!.some((diff) => diff.newPath === pendingFileTarget || diff.oldPath === pendingFileTarget)) { setPendingFileTarget(null); return }
      setPendingFileTarget(null); setViewPosition(undefined); setPositionError(t('mergeRequest.position.fileNotFound'))
    }, 0)
    return () => globalThis.clearTimeout(timer)
  }, [activeTab, diffsResult.data, diffsResult.loading, diffsResult.refreshing, pendingFileTarget, setPendingFileTarget, setPositionError, setViewPosition, t])

  useLayoutEffect(() => {
    const pending = pendingDiffThreadRef.current
    if (!pending) return
    if (activeTab !== 'changes') { pendingDiffThreadRef.current = null; return }
    const body = scrollRef.current
    if (body && revealThread(body, pending.id, true)) {
      pendingDiffThreadRef.current = null
      return
    }
    // The file is shown without the thread under its lines, so there is nothing left to wait for.
    if (!pendingFileTarget && !diffsResult.loading && selectedDiff && (selectedDiff.newPath || selectedDiff.oldPath) === pending.path) pendingDiffThreadRef.current = null
  })

  // A followed comment's file that was read already is shown at once.
  const waitingForTarget = pendingFileTarget !== null && (readOnlyChanges || !diffs.some((diff) => diff.newPath === pendingFileTarget || diff.oldPath === pendingFileTarget))
  const olderDiscussions = { error: discussionWindow.olderError?.message ?? null, hasOlder: discussionWindow.hasOlder, limitReached: discussionWindow.limitReached, loading: discussionWindow.loadingOlder }
  // Read right here: called further down, React Compiler would make these anew with each render.
  const olderMissing = isMissingOlder(olderDiscussions)
  // Held, so the tab row and the diff do not render again with each render of the MR.
  const loadAllOlder = useStableCallback(discussionWindow.loadAllOlder)
  const retryOlder = useStableCallback(discussionWindow.retryOlder)
  const olderNamed = useRef(false)
  /** With no thread to go on to among the loaded ones, says that there may be more, and returns whether it did. */
  const nameOlderDiscussions = (always: boolean) => {
    const { error, hasOlder, loading } = olderDiscussions
    if (!olderMissing || (olderNamed.current && !always)) return false
    olderNamed.current = true
    if (loading) notify({ message: t('review.discussion.older.loading') })
    else if (error) notify({ actionLabel: t('review.discussion.older.retry'), message: t('review.discussion.older.error', { message: error }), onAction: retryOlder })
    else if (hasOlder) notify({ actionLabel: t('review.discussion.older.loadAll'), message: t('mergeRequest.detail.olderMayBeUnresolved'), onAction: loadAllOlder })
    else notify({ message: t('review.discussion.older.limit') })
    return true
  }
  // N / P move through the unresolved threads shown in the discussion list or under the diff lines.
  const stepUnresolved = (direction: 1 | -1) => {
    // N / P pressed while another tab is still rendering would move the tab being left.
    if (selectedTab !== activeTab) return
    const unresolvedDiscussions = discussions.filter(isUnresolvedDiscussion)
    const unresolved = new Set(unresolvedDiscussions.map((discussion) => discussion.id))
    const inDiff = activeTab === 'changes'
    const host = scrollRef.current
    const threads = host ? threadsInOrder(host, inDiff).filter(thread => unresolved.has(thread.id)) : []
    const controller = host && scrollController(host)
    const offsets = threads.map(({ id, element }) => controller!.anchorAt(id, element).offset)
    // Near the end of the page a thread cannot reach that place, so the one just reached and still on screen counts as reached.
    const reached = threads.findIndex(({ element }) => element.contains(document.activeElement) && controller?.isVisible(element))
    let index = reached >= 0
      ? reached + direction < threads.length ? reached + direction : -1
      : direction === 1 ? offsets.findIndex((offset) => offset > 12) : offsets.flatMap((offset, at) => offset < 4 ? [at] : []).at(-1) ?? -1
    // Past the last thread of the shown file, the diff continues in the next file that has one.
    const fileStep = index < 0 && inDiff ? stepToUnresolvedFile(unresolvedDiscussions, direction) : null
    // Going round to the start once is where the loaded threads could be taken for all of them.
    if (fileStep === 'around') nameOlderDiscussions(false)
    if (fileStep) return
    if (!threads.length) {
      if (!nameOlderDiscussions(true)) notify({ message: inDiff ? t('mergeRequest.detail.noUnresolvedInDiff') : t('mergeRequest.detail.noUnresolvedInDiscussion') })
      return
    }
    if (index < 0) {
      nameOlderDiscussions(false)
      index = direction === 1 ? 0 : threads.length - 1
    }
    if (host) revealThread(host, threads[index].id, inDiff)
  }
  /**
   * Opens the next (or previous) file with unresolved threads on the MR head,
   * in the order the file list shows them, wrapping around, at its first (or
   * last) thread. Files whose threads are not on the diff's lines come last.
   * Returns whether it went on or around past the last file, or null when no
   * other file has one.
   */
  const stepToUnresolvedFile = (unresolvedDiscussions: Discussion[], direction: 1 | -1): 'on' | 'around' | null => {
    if (readOnlyChanges || !session || !mergeRequestHeadSha) return null
    const files: Array<{ listed: boolean; path: string; threads: Discussion[] }> = []
    const placed = new Set<string>()
    for (const diff of diffFileOrder(diffsResult.data ?? [])) {
      const { byLine, onFile } = threadsByLine(unresolvedDiscussions, diff, mergeRequestHeadSha)
      // In the order the diff shows them: those on the whole file are above its lines.
      const threads = [...onFile, ...sortByLine(byLine)]
      threads.forEach((thread) => placed.add(thread.id))
      files.push({ listed: true, path: diff.newPath || diff.oldPath, threads })
    }
    const unplaced = new Map<string, Map<string, Discussion[]>>()
    for (const discussion of unresolvedDiscussions) {
      const position = discussion.notes.find((note) => !note.system && note.position)?.position
      const key = position && (position.positionType === 'text' ? lineKey(position) : 'n:0')
      if (placed.has(discussion.id) || !position || !key || position.headSha !== mergeRequestHeadSha) continue
      const path = position.newPath || position.oldPath
      const byLine = unplaced.get(path) ?? new Map<string, Discussion[]>()
      unplaced.set(path, byLine.set(key, [...byLine.get(key) ?? [], discussion]))
    }
    for (const path of [...unplaced.keys()].sort()) files.push({ listed: false, path, threads: sortByLine(unplaced.get(path)!) })
    const shownPath = selectedDiff ? selectedDiff.newPath || selectedDiff.oldPath : null
    const current = files.findIndex((file) => file.listed && file.path === shownPath)
    const start = current >= 0 ? current : direction === 1 ? -1 : files.length
    for (let step = 1; step <= files.length; step += 1) {
      const at = ((start + direction * step) % files.length + files.length) % files.length
      // Back at the shown file: no other file has one, so the shown file wraps around itself.
      if (at === current) return null
      const file = files[at]
      const thread = direction === 1 ? file.threads[0] : file.threads.at(-1)
      const position = thread?.notes.find((note) => !note.system && note.position)?.position
      if (!thread || !position) continue
      pendingDiffThreadRef.current = { id: thread.id, path: file.path }
      // The thread's line selects the right part of a long file; a file missing from the diff is reported as not found.
      setViewPosition({ ...position })
      setPositionError(null)
      setFileView('diff')
      setSelectedFile(file.path)
      if (!file.listed) setPendingFileTarget(file.path)
      return current >= 0 && (at - current) * direction < 0 ? 'around' : 'on'
    }
    return null
  }
  /** From the merge dialog to what keeps the MR from being merged: the first unresolved thread, or the newest one. */
  const revealBlockingThread = useStableCallback(() => {
    const host = scrollRef.current
    const threads = host ? threadsInOrder(host) : []
    const unresolved = new Set(discussions.filter(isUnresolvedDiscussion).map((discussion) => discussion.id))
    const first = threads.find((thread) => unresolved.has(thread.id))
    if (!first && nameOlderDiscussions(true)) return false
    const target = first ?? threads.at(-1)
    return Boolean(host && target && revealThread(host, target.id))
  })
  const pendingBlockingRef = useRef(false)
  const openBlockingThread = () => {
    if (activeTab === 'discussion' && discussionViewSettled) { revealBlockingThread(); return }
    pendingBlockingRef.current = true
    setActiveTab('discussion')
  }
  // Opened from another tab, the threads are there once the discussion has settled. A tab not shown yet is placed under
  // cover, and takes the focus as it is shown (tabShown).
  useLayoutEffect(() => {
    if (!pendingBlockingRef.current || !discussionViewSettled) return
    pendingBlockingRef.current = revealBlockingThread() && !scrollRef.current?.contains(document.activeElement)
  }, [discussionViewSettled, revealBlockingThread, scrollRef])
  const toggleDescription = (over: ReviewTab) => {
    // It is on screen already.
    if (over === 'discussion' && descriptionView.get()) return
    setDescriptionTab((current) => current === over ? null : over)
  }
  const editDescription = () => {
    pendingDescriptionRef.current = true
    openingRef.current = null
    setPlaceSaved(true)
    setDescriptionTab(null)
    setActiveTab('discussion')
    if (!mutation.isLocked && !mutation.isPending) setDescriptionEdit((current) => current ?? { body: mergeRequest.description ?? '', expected: mergeRequest.description ?? '' })
  }
  // N/P step through the unresolved threads outside pipelines; D pulls the description down wherever it is not on screen.
  useCommands(null, [
    { id: 'nextThread', when: activeTab === 'discussion' || activeTab === 'changes', run: event => stepUnresolved(event.key === 'n' ? 1 : -1) },
    { id: 'description', run: () => toggleDescription(activeTab) },
  ])

  // Writes to an MR you neither wrote, are assigned to nor review are asked once more, so a wrong MR is not changed by mistake.
  const outsider = Boolean(session && mergeRequest && !isInvolved(mergeRequest, session.user.id))
  const withOutsideNote = useCallback((options: ConfirmOptions): ConfirmOptions => outsider
    ? { ...options, message: (cancel) => <><span className={options.message ? `${styles.outsiderNote} ${styles.spaced}` : styles.outsiderNote}>{t('mergeRequest.outsider.note')}</span>{typeof options.message === 'function' ? options.message(cancel) : options.message}</> }
    : options, [outsider, t])
  const confirmWithOutsideNote = useCallback((options: ConfirmOptions) => confirm(withOutsideNote(options)), [confirm, withOutsideNote])
  const copyHeadSha = useCallback(async (sha: string) => {
    try {
      await navigator.clipboard.writeText(sha)
      notify({ message: t('mergeRequest.detail.headShaCopied'), severity: 'success' })
    } catch {
      notify({ message: t('mergeRequest.detail.headShaCopyFailed'), severity: 'error' })
    }
  }, [notify, t])

  const confirmOutsideWrite = useCallback(async () => {
    if (!outsider) return true
    return confirm({ confirmLabel: t('mergeRequest.outsider.confirm'), message: t('mergeRequest.outsider.message'), title: t('mergeRequest.outsider.title') })
  }, [confirm, outsider, t])

  const runMutation = mutation.run
  // A refresh that resolves (the newest discussions page) is waited for, so what was written shows before the action ends.
  const runAction = useCallback(async (action: GitLabAction, refresh?: () => void | Promise<void>, localDraftKey?: string, confirmed = false) => {
    return await executeAction({
      id: action.kind,
      confirm: confirmed ? undefined : confirmOutsideWrite,
      run: () => runMutation(action, localDraftKey),
      succeeded: ok => ok,
      invalidates: refresh,
    }) ?? false
  }, [confirmOutsideWrite, runMutation])
  // Declared after confirmOutsideWrite: React Compiler does not compile a component that reads a value before it is declared.
  const uploadAttachment = async (file: File): Promise<string | null> => {
    if (!session) return null
    if (!await confirmOutsideWrite()) return null
    const flushed = await flushComposerBuffers().catch(() => false)
    if (!flushed) throw normalizeGitLabError({ code: 'STORAGE', message: t('mergeRequest.detail.attachmentStopped') })
    let markdown: string | null = null
    const result = await mutation.runDetailed({ kind: 'uploadAttachment', projectId: resourceId, iid, fileName: file.name }, undefined, async () => {
      markdown = await uploadGitLabAttachment({ file, iid, projectId: resourceId, sessionId: session.id })
    })
    if (!result.ok) {
      if (result.error) throw result.error
      return null
    }
    return markdown
  }
  // Stable, so the memoized header actions render only when the MR or the lock changes.
  const mrRead = { ...currentResult, data: mergeRequest }
  const refreshCurrent = currentResult.refresh
  const runHeaderAction = useCallback((action: GitLabAction, confirmed = false) => runAction(action, refreshCurrent, undefined, confirmed), [refreshCurrent, runAction])

  // Held before the return for a missing MR, so the threads in both tabs keep their reactions' identity while unchanged.
  const refreshNotes = noteAwardsResult.refresh
  const refreshAwards = mrAwardsResult.refresh
  const toggleReaction = useCallback((name: string, add: boolean, noteId?: string) => runAction({ iid, kind: add ? 'addAward' : 'removeAward', name, projectId: resourceId, ...(noteId ? { noteId } : {}) }, () => {
    // GitLab has accepted the change: show it at once instead of after reading all the reactions back.
    if (session) {
      const change = (awards: AwardEmoji[]) => applyOwnReaction(awards, name, add, session.user)
      if (noteId && noteAwardsQuery) applyConfirmedGitLabChange(queryClient, session.id, noteAwardsQuery, (entries) => entries.some((entry) => entry.noteId === noteId)
        ? entries.map((entry) => entry.noteId === noteId ? { ...entry, awards: change(entry.awards) } : entry)
        : [...entries, { awards: change([]), noteId }])
      if (!noteId && mrAwardsQuery) applyConfirmedGitLabChange(queryClient, session.id, mrAwardsQuery, change)
    }
    if (noteId) refreshNotes()
    else refreshAwards()
  }), [iid, mrAwardsQuery, refreshAwards, noteAwardsQuery, refreshNotes, queryClient, resourceId, runAction, session])
  const reactionsDisabled = !session || mutation.isLocked || mutation.isPending
  const toggleNoteReaction = useCallback((note: Note, name: string, add: boolean) => toggleReaction(name, add, note.id), [toggleReaction])
  const renderNoteReactions = useCallback((note: Note) => <ReactionBar awards={awardsByNote.get(note.id) ?? []} currentUserId={session?.user.id ?? ''} disabled={reactionsDisabled} label={t('mergeRequest.reactions.noteLabel', { name: note.author.name })} onToggle={(name, add) => toggleReaction(name, add, note.id)} />, [awardsByNote, reactionsDisabled, session?.user.id, t, toggleReaction])
  // Called as the list renders, so it is held here rather than in the tab: one identity while the MR and session stay.
  const noteEditBufferKey = useCallback((note: Note) => createComposerBufferKey(session, resourceId, iid, `edit:${note.id}`), [iid, resourceId, session])


  const commentPosition = position
  const openCommentPosition = (target: Position) => {
    // An object of its own: the diff goes to each position once, and the same comment can be followed again.
    setViewPosition(isPositionCurrent(target, mergeRequest) ? { ...target } : undefined)
    setPositionError(isPositionCurrent(target, mergeRequest) ? null : t('mergeRequest.position.outdatedComment'))
    setLocalChanges(false); setLocalFrom(null); setSelectedCommit(null); setCompareVersion(null); setCompareTo(null); setFileView('diff')
    setSelectedFile(target.newPath || target.oldPath)
    setPendingFileTarget(target.newPath || target.oldPath)
    setActiveTab('changes')
  }
  const refreshApprovals = approvalsResult.refresh
  const refreshAfterQuickActions = (body: string) => {
    if (!hasQuickAction(body)) return
    void refreshCurrent()
    void refreshApprovals()
  }
  const peopleDisabled = mutation.isLocked || mutation.isPending
  const setPeople = (field: 'assignees' | 'reviewers', users: GitLabUser[]) => runAction({
    expectedUserIds: (mergeRequest[field] ?? []).map((user) => user.id),
    iid,
    kind: field === 'assignees' ? 'setAssignees' : 'setReviewers',
    projectId: resourceId,
    userIds: users.map((user) => user.id),
  }, currentResult.refresh)
  const chooseReviewers = (users: GitLabUser[]) => { setSuggestedReviewers(users); setPeopleEditor('reviewers') }
  const offerReviewers = useReviewerOffer({
    mergeRequest,
    onChoose: chooseReviewers,
    onSet: (user) => {
      // Another write is running, or its outcome is unknown: the editor keeps the choice until it can be sent.
      if (peopleDisabled) { chooseReviewers([user]); return }
      void setPeople('reviewers', [user]).then((success) => { if (success) notify({ message: t('mergeRequest.reviewerOffer.done', { name: `@${user.username}` }), severity: 'success' }) })
    },
    participants: mentionParticipants,
  })
  const offerAfterComment = (body: string) => { void offerReviewers([body], t('mergeRequest.reviewerOffer.comment')) }
  const offerAfterReview = (bodies: string[], otherwise?: NotifyOptions) => { void offerReviewers(bodies, t('mergeRequest.reviewerOffer.review', { count: bodies.length }), otherwise) }
  const submitComment = async (body: string, thread: boolean, targetPosition?: Position) => {
    if (targetPosition && !isPositionCurrent(targetPosition, mergeRequest)) {
      setPositionError(t('mergeRequest.position.headChanged'))
      return false
    }
    setPositionError(null)
    const localDraftKey = createComposerBackendKey(createComposerBufferKey(session, resourceId, iid, 'new', targetPosition))
    const success = await runAction({ body, iid, kind: 'comment', position: targetPosition, projectId: resourceId, thread: thread || Boolean(targetPosition) }, discussionWindow.refreshLatest, localDraftKey)
    if (success) refreshAfterQuickActions(body)
    // A line comment's editor closes once sent, so the next comment does not go to the same line.
    if (success && targetPosition) setPosition(undefined)
    if (success) offerAfterComment(body)
    return success
  }
  const saveDraft = async (body: string, targetPosition?: Position) => {
    if (targetPosition && !isPositionCurrent(targetPosition, mergeRequest)) {
      setPositionError(t('mergeRequest.position.headChanged'))
      return false
    }
    setPositionError(null)
    const localDraftKey = createComposerBackendKey(createComposerBufferKey(session, resourceId, iid, 'new', targetPosition))
    const success = await runAction({ body, iid, kind: 'saveDraft', position: targetPosition, projectId: resourceId }, draftsResult.refresh, localDraftKey)
    if (success && targetPosition) setPosition(undefined)
    return success
  }
  // Replies are written in the thread itself, apart from the new-comment composer.
  const replyComposerKey = (discussion: Discussion) => createComposerBufferKey(session, resourceId, iid, discussion.id)
  const submitReply = async (discussion: Discussion, body: string) => {
    const localDraftKey = createComposerBackendKey(replyComposerKey(discussion))
    const success = await runAction({ body, discussionId: discussion.id, iid, kind: 'reply', projectId: resourceId }, () => refreshThread(discussion.id), localDraftKey)
    if (success) {
      refreshAfterQuickActions(body)
      setReplyDiscussion(null)
      offerAfterComment(body)
    }
    return success
  }
  const saveReplyDraft = async (discussion: Discussion, body: string) => {
    const localDraftKey = createComposerBackendKey(replyComposerKey(discussion))
    const success = await runAction({ body, discussionId: discussion.id, iid, kind: 'saveDraft', projectId: resourceId }, draftsResult.refresh, localDraftKey)
    if (success) setReplyDiscussion(null)
    return success
  }

  // A write in the thread shown apart reads that thread again too.
  const refreshThread = (discussionId: string | null) => {
    if (discussionId && discussionId === detachedDiscussion?.id) linkedResult.refresh()
    return discussionWindow.refreshDiscussion(discussionId)
  }
  const discussionIdForNote = (note: Note) => discussions.find((discussion) => discussion.notes.some((item) => item.id === note.id))?.id ?? null
  const editNote = (note: Note, body: string) => runAction({ body, iid, kind: 'editNote', noteId: note.id, projectId: resourceId }, () => {
    if (session) {
      const edit = (discussion: Discussion) => discussion.notes.some(item => item.id === note.id)
        ? { ...discussion, notes: discussion.notes.map(item => item.id === note.id ? { ...item, body } : item) }
        : discussion
      for (const page of discussionWindow.loadedPages) {
        applyConfirmedGitLabChange(queryClient, session.id, { kind: 'discussions', iid, projectId: resourceId, page }, data => data.map(edit))
      }
      if (linkedQuery) applyConfirmedGitLabChange(queryClient, session.id, linkedQuery, data => data && edit(data))
    }
    noteAwardsResult.refresh()
    return refreshThread(discussionIdForNote(note))
  })
  const deleteNote = (note: Note) => runAction({ iid, kind: 'deleteNote', noteId: note.id, projectId: resourceId }, () => refreshThread(discussionIdForNote(note)), undefined, true)
  const resolveDiscussion = (discussion: Discussion, resolved: boolean) => runAction({ discussionId: discussion.id, iid, kind: 'resolve', projectId: resourceId, resolved }, () => refreshThread(discussion.id))
  // Applying commits to the source branch, so the MR, its diffs and the threads all change.
  const suggestionActions: SuggestionActions | undefined = session ? {
    currentUserId: session.user.id,
    disabled: mutation.isLocked || mutation.isPending,
    headSha: mergeRequestHeadSha,
    onApply: (suggestionIds, commitMessage) => mergeRequestHeadSha
      ? runAction({ headSha: mergeRequestHeadSha, iid, kind: 'applySuggestions', projectId: resourceId, suggestionIds, ...(commitMessage ? { commitMessage } : {}) }, () => refreshAll())
      : Promise.resolve(false),
    onOpenInGitLab: () => void openInGitLab(),
  } : undefined

  const deselectDraft = (draftId: string) => setSelectedDrafts((current) => current.filter((id) => id !== draftId))
  const publishDraftId = async (draftId: string, knownDiscussionId?: string | null) => {
    if (draftStatuses[draftId] === 'unknown' || draftStatuses[draftId] === 'pending' || draftStatuses[draftId] === 'success') return false
    setDraftStatuses((current) => ({ ...current, [draftId]: 'pending' }))
    const discussionId = knownDiscussionId !== undefined ? knownDiscussionId : drafts.find((draft) => draft.id === draftId)?.discussionId ?? null
    const outcome = await mutation.runDetailed({ draftId, iid, kind: 'publishDraft', projectId: resourceId })
    if (outcome.ok) {
      deselectDraft(draftId)
      draftsResult.refresh()
      // The published comment appears in its thread, or as a new thread on the newest page.
      refreshThread(discussionId)
    }
    setDraftStatuses((current) => ({ ...current, [draftId]: outcome.status }))
    return outcome.ok
  }
  // Publishing shows the comment to everyone on the MR and cannot be taken back as a draft.
  const publishDraft = async (draft: Draft) => {
    if (!await confirm(withOutsideNote({ confirmLabel: t('mergeRequest.drafts.publishConfirm'), message: plainExcerpt(draft.body, 120), title: t('mergeRequest.drafts.publishTitle') }))) return false
    const success = await publishDraftId(draft.id, draft.discussionId)
    if (success) offerAfterReview([draft.body])
    return success
  }

  const draftEditBufferKey = (draft: Draft) => createComposerBufferKey(session, resourceId, iid, `draft-edit:${draft.id}`)
  const deleteDraft = async (draft: Draft) => {
    const success = await runAction({ draftId: draft.id, iid, kind: 'deleteDraft', projectId: resourceId }, draftsResult.refresh, undefined, true)
    // A deleted draft can no longer be edited, so an edit kept for it is dropped too.
    if (success) {
      deselectDraft(draft.id)
      clearComposerBuffer(draftEditBufferKey(draft))
      setDraftEditId((current) => current === draft.id ? null : current)
    }
    return success
  }
  const editDraft = (draft: Draft, body: string) => runAction({ body, draftId: draft.id, iid, kind: 'editDraft', projectId: resourceId }, () => {
    if (session && draftQuery) applyConfirmedGitLabChange(queryClient, session.id, draftQuery, items => items.map(item => item.id === draft.id ? { ...item, body } : item))
    draftsResult.refresh()
  })
  const publishSelectedDrafts = async () => {
    if (!selectedDrafts.length || !await confirm(withOutsideNote({ confirmLabel: t('mergeRequest.drafts.publishCount', { count: selectedDrafts.length }), message: t('mergeRequest.drafts.publishManyMessage'), title: t('mergeRequest.drafts.publishSelectedTitle', { count: selectedDrafts.length }) }))) return
    const published: string[] = []
    for (const draftId of selectedDrafts) {
      if (!await publishDraftId(draftId)) break
      published.push(drafts.find((draft) => draft.id === draftId)?.body ?? '')
    }
    offerAfterReview(published)
  }
  // Every page of the pending review, read again just before publishing.
  const fetchAllDrafts = async (): Promise<Draft[]> => {
    if (!session) return []
    const all = new Map<string, Draft>()
    let page: number | null = 1
    for (let count = 0; page !== null; count += 1) {
      if (count >= MAX_DRAFT_PAGES) throw new Error(t('mergeRequest.drafts.tooMany'))
      const snapshot: GitLabSnapshot<Draft[]> | null = await queryGitLab<DraftsQuery>({ mode: 'network', query: { iid, kind: 'drafts', page, projectId: resourceId } as DraftsQuery, requestId: createRequestId('drafts-all'), sessionId: session.id })
      if (!snapshot) throw new Error(t('mergeRequest.drafts.fetchFailed'))
      for (const draft of snapshot.data) all.set(draft.id, draft)
      page = snapshot.nextPage
    }
    return [...all.values()].filter((draft) => draftStatuses[draft.id] !== 'success')
  }
  const publishAllDrafts = async () => {
    if (publishingAll) return
    return await runPublishingAll(async () => {
      let all: Draft[]
      try {
        all = await fetchAllDrafts()
      } catch (caught) {
        notify({ message: t('mergeRequest.drafts.fetchFailedWithError', { error: normalizeGitLabError(caught).message }), severity: 'error' })
        return
      }
      if (!all.length) { draftsResult.refresh(); return }
      if (!await confirm(withOutsideNote({ confirmLabel: t('mergeRequest.drafts.publishCount', { count: all.length }), message: t('mergeRequest.drafts.publishManyMessage'), title: t('mergeRequest.drafts.publishAllTitle', { count: all.length }) }))) return
      const published: string[] = []
      for (const draft of all) {
        if (!await publishDraftId(draft.id, draft.discussionId)) break
        published.push(draft.body)
      }
      offerAfterReview(published, published.length === all.length ? { celebrate: true, message: t('mergeRequest.drafts.published', { count: published.length }), severity: 'success' } : undefined)
      setDraftPage(1)
    })
  }

  const openInGitLab = async (url?: string) => {
    if (!session) return
    const target = url ?? mergeRequest.webUrl
    try {
      await openGitLabUrl(session.id, target)
    } catch (caught) {
      // The review page remains usable if an OS/browser open is unavailable.
      notify({ message: t('mergeRequest.detail.openFailed', { error: normalizeGitLabError(caught).message }), severity: 'error' })
    }
  }
  /** GitLab's address of what the review shows now: the comment or file in view, the commit, the pipeline. */
  const shownGitLabUrl = async () => {
    const webUrl = mergeRequest.webUrl
    const section = sectionRef.current
    const host = scrollRef.current
    if (activeTab === 'discussion') {
      const anchor = section && host && !descriptionView.get() ? captureAnchor(host) : null
      return discussionPageUrl(webUrl, anchor?.noteId ?? discussions.find((discussion) => discussion.id === anchor?.threadId)?.notes[0]?.id)
    }
    if (activeTab === 'pipelines') return pipelinesPageUrl(webUrl, shownPipelineUrl.current)
    // The local clone's changes are not on GitLab, which shows the MR's own diff instead.
    if (showingLocal) return diffPageUrl(webUrl, {})
    // GitLab's diff page compares an earlier version with the latest only; another range shows the MR's own diff there.
    const target = { commit: selectedCommit, compareFrom: comparing && !compareTo ? compareVersion : null }
    // A comment is on the versions GitLab shows by default.
    const threadId = !target.commit && !target.compareFrom && host ? firstDiffThreadInView(host) : null
    const noteId = discussions.find((discussion) => discussion.id === threadId)?.notes[0]?.id
    if (noteId) return diffPageUrl(webUrl, { ...target, noteId })
    return diffPageUrl(webUrl, { ...target, fileAnchor: selectedDiff ? await diffFileAnchor(selectedDiff.newPath || selectedDiff.oldPath) : null })
  }
  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(mergeRequest.webUrl)
      notify({ message: t('mergeRequest.detail.linkCopied'), severity: 'success' })
    } catch {
      notify({ message: t('mergeRequest.detail.linkCopyFailed'), severity: 'error' })
    }
  }
  const refetchQuery = async (query: GitLabQuery) => {
    if (session) await queryClient.refetchQueries({ exact: true, queryKey: gitLabQueryKey(session.id, query) })
  }
  const retryApprovals = async () => {
    if (retryingApprovals || !approvalsQuery) return
    return await runRetryingApprovals(async () => {
      await refetchQuery(approvalsQuery)
    })
  }
  // The header refresh reloads everything this MR view shows, not only its overview.
  const refreshing = [currentResult, approvalsResult, draftsResult, diffsResult, commitDiffResult, versionCompareResult, versionsResult, commitsResult, fileResult, noteAwardsResult, mrAwardsResult, linkedResult].some((result) => result.refreshing)
  const refreshAll = () => {
    for (const result of [currentResult, approvalsResult, draftsResult, diffsResult, commitDiffResult, versionCompareResult, versionsResult, commitsResult, fileResult, noteAwardsResult, mrAwardsResult, linkedResult]) result.refresh()
    discussionWindow.refreshAll()
  }

  const {
    verificationError, setVerificationError, verifyingUnknown, verificationReady,
    retryUnknownReceipt, acknowledgeVerifiedOutcome, verifyUnknownOutcome,
  } = useWriteVerification(mergeRequest, discussionWindow.newestPages, noteAwardsQuery)
  const pinnedNow = workspace.isPinned({ projectId: resourceId, iid })
  const approvedBy = approvals && Array.isArray(approvals.approvedBy) ? approvals.approvedBy : noUsers
  const view = mergeView(mergeRequest, approvals, session?.user.id, t)
  const { myApproved } = view
  const actions = useMergeActions({ mergeRequest, onRefresh: refreshCurrent, onRun: runHeaderAction, confirm: confirmWithOutsideNote, refreshing: currentResult.refreshing })
  const approvalDisabled = mutation.isLocked || mutation.isPending || Boolean(approvalWriting) || !mergeRequest.headSha || approvalsResult.loading || !approvals || Boolean(approvalsResult.error)
  const rerequestReview = async (user: GitLabUser) => {
    const projectPath = mergeRequest.projectPath
    if (!projectPath || !await confirmWithOutsideNote({ confirmLabel: t('mergeRequest.rerequest.confirm'), message: t('mergeRequest.rerequest.message', { name: user.name }), title: t('mergeRequest.rerequest.title', { name: user.name }) })) return
    if (await runAction({ iid, kind: 'rerequestReview', projectId: resourceId, projectPath, userId: user.id }, currentResult.refresh, undefined, true)) notify({ message: t('mergeRequest.rerequest.done', { name: user.name }), severity: 'success' })
  }
  // The button stays busy until the approvals are read back, so a second click cannot approve twice.
  const toggleApproval = async () => {
    if (!mergeRequest.headSha || approvalWriting) return false
    const confirmed = await confirm(withOutsideNote(myApproved
      ? { confirmLabel: t('mergeRequest.approval.revokeConfirm'), destructive: true, message: t('mergeRequest.approval.revokeMessage'), title: t('mergeRequest.approval.revokeTitle', { iid: mergeRequest.iid }) }
      : { confirmLabel: t('mergeRequest.approval.approve'), message: t('mergeRequest.approval.approveMessage', { sha: shortSha(mergeRequest.headSha) }), title: t('mergeRequest.approval.approveTitle', { iid: mergeRequest.iid }) }))
    if (!confirmed) return false
    const kind = myApproved ? 'unapprove' : 'approve'
    return await runApproval({ id: kind, run: async () => {
      const success = await runAction({ iid, kind, projectId: resourceId, ...(myApproved ? {} : { sha: mergeRequest.headSha }) } as GitLabAction, undefined, undefined, true)
      if (success) {
        // List pages group by approval; the batches holding this MR pick up the change.
        void queryClient.invalidateQueries({ predicate: (query) => holdsMergeRequest(query.queryKey[2] as MrApprovalsQuery, mergeRequest.projectPath, iid), queryKey: ['gitlab', session?.id, { kind: 'mrApprovals' }] })
        if (approvalsQuery) await refetchQuery(approvalsQuery)
        if (kind === 'approve') notify({ celebrate: true, message: t('mergeRequest.approval.approved', { iid: mergeRequest.iid }), severity: 'success' })
      } else {
        // A refusal can mean that what is shown is old, such as an approval given on the web or a new push.
        void refreshCurrent()
        void refreshApprovals()
      }
      return success
    } }) ?? false
  }
  const unresolvedCount = discussions.filter(isUnresolvedDiscussion).length
  // A failed write can be dismissed; an unknown outcome stays until it is verified.
  const visibleMutationError = mutation.error && (mutation.status === 'unknown' || mutation.error !== dismissedError) ? mutation.error : null
  const mutationErrorText = !visibleMutationError ? null : mutation.status !== 'unknown' ? visibleMutationError.message
    : verificationReady ? t('mergeRequest.unknownWrite.refetched') : t('mergeRequest.unknownWrite.locked', { action: actionLabel(mutation.unknownAction, t) })
  const attachmentScope = JSON.stringify([session?.id, resourceId, iid])
  // The reply editor is the same in the discussion tab and in a diff thread, so its text follows the thread.
  const replyKey = replyDiscussion ? replyComposerKey(replyDiscussion) : null
  const replyComposer = replyDiscussion && replyKey ? (
    <BufferedReviewComposer
      onUploadAttachment={uploadAttachment}
      attachmentTargetKey={`${attachmentScope}:${replyKey}`}
      bufferKey={replyKey}
      disabled={mutation.isLocked}
      enableMentions={Boolean(session)}
      key={replyKey}
      mentionParticipants={mentionParticipants}
      templateProjectPath={projectPath ?? undefined}
      onCancelReply={() => setReplyDiscussion(null)}
      onClearPosition={() => undefined}
      onSaveDraft={(body) => saveReplyDraft(replyDiscussion, body)}
      onSubmitComment={(body) => submitReply(replyDiscussion, body)}
      pending={mutation.isPending}
      replyAuthor={replyDiscussion.notes.find((note) => !note.system)?.author.name}
      replyDiscussionId={replyDiscussion.id}
    />
  ) : null
  const lineComposerKey = commentPosition ? createComposerBufferKey(session, resourceId, iid, 'new', commentPosition) : null
  // A line comment closed with text in it stays under its line, shown as it was written.
  const [closedLineKey, setClosedLineKey] = useState<string | null>(null)
  const clearLine = useCallback(() => { setPosition(undefined) }, [setPosition])
  const continueLine = () => { setClosedLineKey(null) }
  const closeLineComposer = () => {
    const opener = lineOpenerRef.current
    if (lineComposerKey && composerBufferText(lineComposerKey)?.trim()) setClosedLineKey(lineComposerKey)
    else {
      lineOpenerRef.current = null
      setPosition(undefined)
    }
    // Focus left with the closed editor goes back to the line button that opened it, without scrolling to it.
    requestAnimationFrame(() => returnFocus(opener))
  }
  const lineComposerInput = useRef<{ focus: () => void } | null>(null)
  const focusMovedLine = useRef(false)
  // The input under the line opens while the tab is still inert, when it cannot take the focus.
  const tabShown = (tab: string) => {
    if (tab === 'discussion' && pendingBlockingRef.current && discussionViewSettled) {
      pendingBlockingRef.current = false
      revealBlockingThread()
    }
    if (tab === 'changes' && focusMovedLine.current) lineComposerInput.current?.focus()
    focusMovedLine.current = false
  }
  const lineComposer = commentPosition && lineComposerKey && !readOnlyChanges ? {
    position: commentPosition,
    node: closedLineKey === lineComposerKey ? <UnsentLineComment bufferKey={lineComposerKey} disabled={mutation.isLocked || movingLine} label={t('review.input.lineCommentAt', { location: positionLabel(commentPosition, t) })} onContinue={continueLine} onGone={clearLine} /> : <BufferedReviewComposer focusRef={lineComposerInput} attachmentTargetKey={`${attachmentScope}:${lineComposerKey}`} bufferKey={lineComposerKey} disabled={mutation.isLocked || movingLine} enableMentions={Boolean(session)} inlineTarget key={lineComposerKey} mentionParticipants={mentionParticipants} templateProjectPath={projectPath ?? undefined} onCancelReply={() => undefined} onClearPosition={closeLineComposer} onSaveDraft={saveDraft} onSubmitComment={submitComment} onUploadAttachment={uploadAttachment} pending={mutation.isPending} suggestionLines={commentPosition.newLine === undefined ? null : () => suggestionSourceLines(diffs, commentPosition)} targetPosition={commentPosition} />,
  } : undefined
  const commentOnLines = async (nextPosition: Position) => {
    if (movingLine || mutation.isPending) return
    const next = normalizePosition(nextPosition, mergeRequest)
    // Choosing more lines can move the comment's last line; what was written moves with it.
    const nextKey = createComposerBufferKey(session, resourceId, iid, 'new', next)
    const body = scrollRef.current
    const opener = body && ([...scrollController(body).entries()]
      .find(([id, button]) => id.startsWith('action:') && button.contains(document.activeElement))?.[1] ?? null)
    if (lineComposerKey && commentPosition && next.lineRange && nextKey !== lineComposerKey && commentPosition.newPath === next.newPath) {
      const moved = await runMovingLine(() => moveComposerBuffer(lineComposerKey, nextKey))
      if (!moved) {
        setPositionError(t('review.input.saveFailed'))
        return
      }
    }
    lineOpenerRef.current = opener
    // The editor opens under the line; the tab stays on the changes.
    setViewPosition(undefined)
    setClosedLineKey(null)
    setPosition(next)
    setPositionError(null)
  }
  // Unsent line comments of older versions: nothing sends or removes them but the reader.
  const outdated = useOutdatedLineComments(session, mergeRequest, activeTab === 'discussion' || activeTab === 'changes')
  const copyOutdatedComment = async (comment: LineCommentText) => {
    try {
      await navigator.clipboard.writeText(comment.body)
      notify({ message: t('review.outdated.copied'), severity: 'success' })
    } catch {
      notify({ message: t('review.outdated.copyFailed'), severity: 'error' })
    }
  }
  const moveOutdatedCommentToLine = async (comment: LineCommentText) => {
    const { versions } = outdated
    if (!session || !versions || mutation.isPending) return
    await runMovingLine(async () => {
      setPositionError(null)
      const place = positionLabel(comment.position, t)
      let line: CurrentLine
      try {
        line = await findCurrentLine({ iid, position: comment.position, projectId: resourceId, sessionId: session.id, versions })
      } catch (caught) {
        setPositionError(t('review.outdated.lineFailed', { error: normalizeGitLabError(caught).message, place }))
        return
      }
      if (line.state !== 'found') {
        setPositionError(t(line.state === 'changed' ? 'review.outdated.lineChanged' : line.state === 'notInDiff' ? 'review.outdated.lineNotInDiff' : 'review.outdated.lineUnknown', { place }))
        return
      }
      if (!await moveSavedComposerBuffer(comment.key, createComposerBufferKey(session, resourceId, iid, 'new', line.position), session.id)) {
        setPositionError(t('review.outdated.moveFailed'))
        return
      }
      lineOpenerRef.current = null
      setLocalChanges(false); setLocalFrom(null); setSelectedCommit(null); setCompareVersion(null); setCompareTo(null); setFileView('diff')
      const path = line.position.newPath || line.position.oldPath
      setSelectedFile(path)
      setPendingFileTarget(path)
      setViewPosition(undefined)
      setClosedLineKey(null)
      setPosition(line.position)
      focusMovedLine.current = true
      setActiveTab('changes')
    })
  }
  const moveOutdatedCommentToNew = async (comment: LineCommentText) => await runMovingLine(async () => {
    setPositionError(null)
    const moved = await moveSavedComposerBuffer(comment.key, createComposerBufferKey(session, resourceId, iid, 'new'), session?.id ?? null)
    if (moved) notify({ message: t('review.outdated.movedToNew'), severity: 'success' })
    else setPositionError(t('review.outdated.moveFailed'))
    return moved
  }) ?? false
  const discardOutdatedComment = async (comment: LineCommentText) => {
    if (!await confirm({ cancelLabel: t('review.drafts.delete.cancel'), confirmLabel: t('review.outdated.discardConfirm'), destructive: true, message: plainExcerpt(comment.body, 120), title: t('review.outdated.discardTitle') })) return
    if (!await discardSavedComposerBuffer(comment.key, session?.id ?? null)) notify({ message: t('review.outdated.discardFailed'), severity: 'error' })
  }
  const saveDescription = async () => {
    if (!descriptionEdit) return
    const { body } = descriptionEdit
    const success = await runAction({ description: body, expectedDescription: descriptionEdit.expected, iid, kind: 'setDescription', projectId: resourceId }, () => {
      // The closed editor shows the saved text at once instead of the old one until GitLab is read again.
      if (session) applyConfirmedGitLabChange(queryClient, session.id, currentQuery, (current) => ({ ...current, description: body }))
      currentResult.refresh()
    })
    if (success) setDescriptionEdit(null)
  }

  const saveTitle = async (title: string) => {
    const success = await runAction({ expectedTitle: mergeRequest.title, iid, kind: 'setTitle', projectId: resourceId, title }, () => {
      // The new title shows as the field closes, not only once GitLab is read again.
      if (session) applyConfirmedGitLabChange(queryClient, session.id, currentQuery, (current) => ({ ...current, title }))
      currentResult.refresh()
    })
    if (success) notify({ message: t('mergeRequest.titleEdit.saved'), severity: 'success' })
    return success
  }

  // The closing merge dialog gives the focus back to the header, so a step it leads to starts after that: the step moves
  // the focus itself, or asks first and returns it there.
  const afterMergeDialog = (step: () => void) => { requestAnimationFrame(step) }
  const resolveMerge = (resolution: MergeResolution) => {
    if (resolution === 'approve') void toggleApproval()
    else if (resolution === 'markReady') void actions.toggleDraft()
    else if (resolution === 'openDiscussion') openBlockingThread()
    else if (resolution === 'openInGitLab') void openInGitLab()
    else if (resolution === 'openPipelines') setActiveTab('pipelines')
    else void actions.rebase()
  }

  const commands = useCommandBindings({
    onMarkRead: notes => { forgetReadHere(); workspace.markRead({ projectId: resourceId, iid }, notes) },
    onOpenPosition: openCommentPosition,
    onDeleteNote: deleteNote,
    onEditNote: editNote,
    onResolve: resolveDiscussion,
    onFocusNoteDone: () => onNoteFocused?.(),
    onLoadOlder: discussionWindow.loadOlder,
    onRetryOlder: discussionWindow.retryOlder,
    onApplySuggestion: (ids, message) => suggestionActions?.onApply(ids, message) ?? Promise.resolve(false),
    onOpenSuggestion: () => void openInGitLab(),
    onToggleNoteReaction: toggleNoteReaction,
    onCopyLink: () => void copyLink(),
    onOpenInGitLab: () => void shownGitLabUrl().then(openInGitLab),
    onRefresh: refreshAll,
    onRetryApprovals: () => void retryApprovals(),
    onToggleApproval: () => void toggleApproval(),
    onTogglePin: () => workspace.togglePinned({ projectId: resourceId, iid }, tabMeta ?? undefined),
    onCancelEdit: () => setDescriptionEdit(null),
    onSaveTitle: saveTitle,
    onChangeEdit: (body) => setDescriptionEdit((current) => current ? { ...current, body } : current),
    onEditDetail: setDetailEditor,
    onRerequestReview: (user) => void rerequestReview(user),
    onSaveEdit: () => void saveDescription(),
    onStartEdit: () => setDescriptionEdit({ body: mergeRequest.description ?? '', expected: mergeRequest.description ?? '' }),
    onToggleReaction: (name, add) => toggleReaction(name, add),
    onUploadAttachment: uploadAttachment,
  })
  return (
    <ReviewCommandsContext value={commands}>
    <MarkdownLinkProvider projectUrl={projectUrlOf(mergeRequest.webUrl)} sessionId={session?.id}>
    <Screen hideHeaderOnMaximize scroll={false} header={
      <Surface renderAs="header" divider="bottom" className={styles.header} data-tauri-drag-region>
        <HeaderBar actions={actions} view={view} approvalChecking={approvalsResult.loading && !approvals} approvalDisabled={approvalDisabled} approvalError={approvalsResult.error?.message ?? null} approvalWriting={approvalWriting} mergeRequest={mergeRequest} myApproved={myApproved} onOpenMerge={openMerge} onOpenProject={onOpenProject} peopleDisabled={peopleDisabled} pinned={pinnedNow} refreshing={refreshing} retryingApprovals={retryingApprovals} freshness={<Freshness state={mrRead} />} />
        <MergeRequestSummary view={view} approvedBy={approvedBy} mergeRequest={mergeRequest} myApproved={myApproved} onCopyHeadSha={copyHeadSha} onEditPeople={setPeopleEditor} onOpenMerge={openMerge} peopleDisabled={peopleDisabled} />
        {mergeOpen && view.opened ? <MergeDialog canApprove={!myApproved && !approvalDisabled} disabled={peopleDisabled} error={mutationErrorText} mergeRequest={mergeRequest} onCancelAutoMerge={() => afterMergeDialog(() => void actions.cancelAutoMerge())} onClose={() => setMergeOpen(false)} onMerge={actions.merge} onOpenChanges={() => afterMergeDialog(() => setActiveTab('changes'))} onResolve={(resolution) => afterMergeDialog(() => resolveMerge(resolution))} outsider={outsider} view={view} /> : null}
        {peopleEditor ? <MergeRequestPeopleDialog current={mergeRequest[peopleEditor] ?? []} disabled={peopleDisabled} error={mutationErrorText} label={peopleEditor === 'assignees' ? t('mergeRequest.people.assignees') : t('mergeRequest.people.reviewers')} mergeRequest={mergeRequest} onClose={() => { setPeopleEditor(null); setSuggestedReviewers(undefined) }} onSave={(users) => setPeople(peopleEditor, users)} open participants={mentionParticipants} participantsLoading={discussionWindow.loading} suggested={suggestedReviewers} /> : null}
        {detailEditor === 'labels' ? <LabelsDialog disabled={peopleDisabled} error={mutationErrorText} mergeRequest={mergeRequest} onClose={() => setDetailEditor(null)} onSave={(addLabels, removeLabels) => actions.run({ addLabels, iid, kind: 'setLabels', projectId: resourceId, removeLabels }, t('mergeRequest.labelsDialog.saved'))} /> : null}
        {detailEditor === 'milestone' ? <MilestoneDialog disabled={peopleDisabled} error={mutationErrorText} mergeRequest={mergeRequest} onClose={() => setDetailEditor(null)} onSave={(milestoneId, expectedMilestoneId) => actions.run({ expectedMilestoneId, iid, kind: 'setMilestone', milestoneId, projectId: resourceId }, t('mergeRequest.milestoneDialog.saved'))} /> : null}
        <TabBar descriptionOpen={descriptionOpen} descriptionView={descriptionView} onSelectTab={setActiveTab} onStepUnresolved={stepUnresolved} onToggleDescription={toggleDescription} selectedTab={selectedTab} unresolvedCount={unresolvedCount} unresolvedMore={olderMissing} />
        <ReadView state={mrRead}>{() => null}</ReadView>
        {/* Write results stay in view under the header, wherever in a long thread the action was taken. */}
        {positionError || visibleMutationError || verificationError ? <div aria-live="polite" className={styles.writeResults}>
          {positionError ? <Alert onClose={() => setPositionError(null)} tone="warning">{positionError}</Alert> : null}
          {visibleMutationError ? <Alert action={mutation.status === 'unknown' ? <Button tone="neutral" disabled={verifyingUnknown} onClick={() => { if (!mutation.unknownAction) void retryUnknownReceipt(); else if (verificationReady) void acknowledgeVerifiedOutcome(); else void verifyUnknownOutcome() }}>{verifyingUnknown ? t('mergeRequest.common.checking') : !mutation.unknownAction ? t('mergeRequest.unknownWrite.reloadReceipt') : verificationReady ? t('mergeRequest.unknownWrite.acknowledge') : t('mergeRequest.unknownWrite.refetch')}</Button> : undefined} onClose={mutation.status === 'unknown' ? undefined : () => setDismissedError(visibleMutationError)} tone={mutation.status === 'unknown' ? 'warning' : 'danger'}>{mutationErrorText}</Alert> : null}
          {verificationError ? <Alert onClose={() => setVerificationError(null)} tone="danger">{t('mergeRequest.unknownWrite.verifyFailed', { error: verificationError })}</Alert> : null}
        </div> : null}
      </Surface>
    }>
      <section className={styles.screens} ref={sectionRef}>
        <ScreenShown content="mr" />
        <ReadShownNotifications covered={descriptionOpen} mergeRequest={mergeRequest} notes={commentNotes} onLeave={forgetReadHere} onRead={markShownRead} scrollRef={scrollRef} unreadNoteIds={unreadNoteIds} />
        {noteAwardsQuery && noteAwardsResult.error ? <Alert action={<Button tone="neutral" onClick={() => { noteAwardsResult.refresh(); if (reactionsWarned) mrAwardsResult.refresh() }}>{t('mergeRequest.reactions.retry')}</Button>} tone="warning">{noteAwardsResult.data ? t('mergeRequest.reactions.refreshFailed', { error: noteAwardsResult.error.message }) : t('mergeRequest.reactions.noteLoadFailed', { error: noteAwardsResult.error.message })}</Alert> : null}
        {noteAwardsQuery && noteAwardsResult.snapshot?.completeness === 'truncated' ? <Alert tone="info">{t('mergeRequest.reactions.truncated')}</Alert> : null}
        {/* Visited tabs stay mounted, hidden, so switching back shows them at once with their scroll, input and highlighted code.
            A tab opened for the first time shows once its saved data is read; the tab before it stays until then. */}
        <UnsentRepliesProvider iid={iid} projectId={resourceId} session={session} shown={activeTab === 'discussion' || activeTab === 'changes'}>
        <ScreenStack activeKey={activeTab} max={memoryConstrained ? 1 : 4} onActivate={tabShown} revealWhenReady>
          <Screen {...tabs[activeTab]} scroll={activeTab !== 'changes'}>
            <div className={activeTab === 'changes' ? `${styles.body} ${styles.changes}` : styles.body}>
              {activeTab === 'discussion' ? <>
              <div className={styles.description} ref={(element) => { descriptionRef.current = element; return registerScrollItem(element, 'description') }}><ReviewDescription approvalsError={approvalsResult.error} approvalsLoading={approvalsResult.loading} approvedBy={approvedBy} currentUserId={session?.user.id ?? ''} description={mergeRequest.description} descriptionEdit={descriptionEdit} editDisabled={mutation.isLocked || mutation.isPending} mergeRequest={mergeRequest} mrAwards={mrAwardsResult.data ?? null} mrAwardsError={reactionsWarned ? null : mrAwardsResult.error} mrAwardsLoading={mrAwardsResult.loading} reactionsDisabled={reactionsDisabled} /></div>
              <Divider className={styles.discussionStart} />
              <div className={placeSaved ? undefined : styles.awaitingThreads} ref={(element) => registerScrollItem(element, 'discussion')}>{threadsDrawn ? <DiscussionTab confirmDelete={confirmWithOutsideNote} settled={discussionViewSettled} openingRef={openingRef} focusNoteId={discussionViewSettled && focusNote && (focusNoteShown || focusRead === focusNote && linkedSettled) ? focusNote.noteId : undefined} detachedDiscussionId={detachedDiscussion?.id} projectId={resourceId} templateProjectPath={projectPath ?? undefined} iid={iid} headSha={mergeRequestHeadSha} suggestionUserId={suggestionActions?.currentUserId} renderCodeContext={renderCodeContext} attachmentTargetKey={attachmentScope} composerKey={createComposerBufferKey(session, resourceId, iid, 'new')} replyComposer={replyComposer} currentUserId={session?.user.id ?? ''} discussions={discussions} mentionParticipants={mentionParticipants} newNoteIds={newNoteIds} unreadNoteIds={unreadNoteIds} discussionError={discussionWindow.error} older={{ ...olderDiscussions, reading: discussionWindow.reading }} draftEditBufferKey={draftEditBufferKey} draftEditId={draftEditId} draftError={draftsResult.error} draftLoading={draftsResult.loading} draftNextPage={draftsResult.snapshot?.nextPage ?? null} draftPage={draftPage} draftStatuses={draftStatuses} editingNoteId={editingNoteId} noteEditBufferKey={noteEditBufferKey} onEditingNoteChange={setEditingNoteId} onPrevDraftPage={() => setDraftPage(Math.max(1, draftPage - 1))} publishingAll={publishingAll} drafts={drafts} loading={discussionWindow.loading} readingSaved={discussionWindow.readingSaved} mutationLocked={mutation.isLocked} mutationPending={mutation.isPending} onDeleteDraft={deleteDraft} onEditDraft={editDraft} onNextDraftPage={() => setDraftPage(draftPage + 1)} onPublishDraft={publishDraft} onPublishAllDrafts={publishAllDrafts} onPublishSelectedDrafts={publishSelectedDrafts} onReply={setReplyDiscussion} awardsByNote={awardsByNote} editedAtByNote={editedAtByNote} reactionsDisabled={reactionsDisabled} onSaveDraft={saveDraft} onSelectDraft={(id) => setSelectedDrafts((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id])} onSetDraftEdit={setDraftEditId} onSubmitComment={submitComment} outdatedComments={{ comments: outdated.comments, disabled: movingLine || mutation.isPending, failed: outdated.failed, onCopy: (comment) => void copyOutdatedComment(comment), onDiscard: (comment) => void discardOutdatedComment(comment), onMoveToLine: (comment) => void moveOutdatedCommentToLine(comment), onMoveToNewComment: moveOutdatedCommentToNew, onRetry: () => void outdated.retry() }} onCancelReply={() => setReplyDiscussion(null)} replyDiscussion={replyDiscussion} selectedDrafts={selectedDrafts} /> : null}</div>
              </> : null}
              {activeTab === 'changes' ? <DiffScreen><DiffViewportContext value={scrollRef}><div className={styles.changesTab}>
              {drafts.length ? <Alert action={<Button tone="neutral" onClick={() => setActiveTab('discussion')}>{t('mergeRequest.drafts.publishInDiscussion')}</Button>} tone="info">{t('mergeRequest.drafts.pending', { count: drafts.length })}</Alert> : null}
              {outdated.comments.length ? <Alert action={<Button tone="neutral" onClick={() => setActiveTab('discussion')}>{t('review.outdated.openInDiscussion')}</Button>} tone="info">{t('review.outdated.pending', { count: outdated.comments.length })}</Alert> : null}
              <ChangesTab fileSource={session && fileSha ? { projectId: resourceId, sessionId: session.id, sha: fileSha, beforeSha: beforeFileSha, iid, projectUrl: projectUrlOf(mergeRequest.webUrl) } : undefined} threadActions={readOnlyChanges ? undefined : {
                disabled: mutation.isLocked || mutation.isPending,
                onReply: setReplyDiscussion,
                onResolve: (discussion, resolved) => void resolveDiscussion(discussion, resolved),
                renderReactions: renderNoteReactions,
                replyDiscussionId: replyDiscussion?.id ?? null,
                replyComposer,
              }} pendingDrafts={readOnlyChanges ? undefined : drafts} lineComposer={lineComposer} discussions={readOnlyChanges ? undefined : discussions} compareBaseSha={mergeRequest.diffRefs?.baseSha} discussionHeadSha={mergeRequestHeadSha} olderDiscussions={{ ...olderDiscussions, onLoad: loadAllOlder, onRetry: retryOlder }} onOpenDiscussion={(discussionId) => { pendingThreadRef.current = discussionId; setActiveTab('discussion') }} reviewContext={session && !readOnlyChanges && mergeRequestHeadSha ? { instanceUrl: session.instanceUrl, userId: session.user.id, projectId: resourceId, mergeRequestIid: iid, revision: mergeRequestHeadSha } : undefined} allowComments={!readOnlyChanges} changesError={changesResult.error} changesLoading={waitingForTarget || changesResult.loading} changesMissing={!selectedCommit && !comparing && !changesResult.loading && !changesResult.error && listMissesFiles(mergeRequest.changesCount, diffs.length) ? mergeRequest.changesCount : null} changesTruncated={comparing && changesResult.snapshot?.completeness === 'truncated'} moreCommits={commitsResult.more} commits={commits} commitsError={commitsResult.error} local={session && mergeRequestHeadSha ? { active: showingLocal, onPrefetch: prefetchLocal, from: localFrom, badge: <LocalStatusBadge headSha={mergeRequestHeadSha} projectId={resourceId} projectPath={mergeRequest.projectPath ?? null} sessionId={session.id} sourceBranch={mergeRequest.sourceBranch} />, content: <LocalChanges fromSha={localFrom ?? undefined} headSha={mergeRequestHeadSha} onScopeChange={setLocalScope} onSelectFile={setSelectedFile} scope={localScope} onViewChange={setFileView} view={resolvedFileView} projectId={resourceId} projectPath={mergeRequest.projectPath ?? null} selectedFile={selectedFile} sessionId={session.id} sourceBranch={mergeRequest.sourceBranch} userId={session.user.id} />, scope: localFrom ? 'all' : localScope, onSelect: (from) => { setLocalChanges(true); setLocalFrom(from ?? null); setLocalScope('all'); setSelectedCommit(null); setCompareVersion(null); setCompareTo(null) } } : undefined} commitsLoading={commitsResult.loading} diffs={waitingForTarget || selectionPending ? [] : diffs} fileResult={fileResult} fileView={resolvedFileView} onComment={commentOnLines} onSelectCommit={(sha) => { setSelectedCommit(sha); setCompareVersion(null); setCompareTo(null); setLocalChanges(false) }} onSelectFile={setSelectedFile} onViewChange={setFileView} selectedCommit={selectedCommit} selectedFile={shownFile} selectedPosition={viewPosition ?? commentPosition} suggestionActions={readOnlyChanges ? undefined : suggestionActions} chosen={{ commit: chosenCommit, compareFrom: chosenCompareVersion && mergeRequestHeadSha ? chosenCompareVersion : null, compareTo: chosenCompareVersion && mergeRequestHeadSha ? chosenCompareTo : null, local: chosenLocalChanges && Boolean(mergeRequestHeadSha), localFrom: chosenLocalFrom }} versions={{ compareFrom: comparing ? compareVersion : null, compareTo: comparing ? compareTo : null, error: versionsResult.error, headSha: mergeRequestHeadSha, items: (versionsResult.data ?? []) as MrVersion[], loading: versionsResult.loading, more: (versionsResult.snapshot?.nextPage ?? null) !== null, onSelect: (from, to) => { setCompareVersion(from); setCompareTo(to); setSelectedCommit(null); setLocalChanges(false) } }} /></div></DiffViewportContext></DiffScreen> : null}
              {activeTab === 'pipelines' ? <ConfirmScope confirm={confirmWithOutsideNote}><PipelinesTab disabled={mutation.isLocked || mutation.isPending} iid={iid} onOpenUrl={(url) => void openInGitLab(url)} onRunAction={(action) => runAction(action, undefined, undefined, true)} onShownUrlChange={setShownPipelineUrl} projectId={resourceId} sessionId={session?.id ?? null} /></ConfirmScope> : null}
            </div>
          </Screen>
        </ScreenStack>
        </UnsentRepliesProvider>
        <DescriptionSheet description={mergeRequest.description} editDisabled={peopleDisabled} mergeRequest={mergeRequest} onClose={closeDescription} onEdit={editDescription} onEditDetail={commands.onEditDetail} open={descriptionOpen} position={descriptionPosition} />
      </section>
    </Screen>
    </MarkdownLinkProvider>
    </ReviewCommandsContext>
  )
}

const noUsers: GitLabUser[] = []
const noNoteIds: readonly string[] = []

function normalizePosition(position: Position, mergeRequest: MergeRequest): Position {
  return { ...position, baseSha: mergeRequest.diffRefs?.baseSha ?? position.baseSha, headSha: mergeRequest.diffRefs?.headSha ?? position.headSha, startSha: mergeRequest.diffRefs?.startSha ?? position.startSha }
}

function isPositionCurrent(position: Position, mergeRequest: MergeRequest): boolean {
  const currentHead = mergeRequest.diffRefs?.headSha ?? mergeRequest.headSha
  return Boolean(currentHead && position.headSha && currentHead === position.headSha)
}

/** The oldest comment shown: the lowest GitLab note ID, or the earliest one when IDs are not numeric (fixtures). */
function oldestNoteId(notes: Note[]): string | null {
  if (!notes.length) return null
  if (notes.every((note) => /^\d+$/u.test(note.id))) return notes.reduce((oldest, note) => Number(note.id) < Number(oldest) ? note.id : oldest, notes[0].id)
  return [...notes].sort(compareNotesByTime)[0].id
}

function mergeRequestParticipants(mergeRequest: MergeRequest | null, notes: Note[], currentUserId: string | undefined): GitLabUser[] {
  const commenters = [...notes].sort(compareNotesByTime).reverse().map((note) => note.author)
  const people = mergeRequest ? [mergeRequest.author, ...(mergeRequest.reviewers ?? []), ...(mergeRequest.assignees ?? []), ...commenters] : commenters
  const byId = new Map<string, GitLabUser>()
  for (const user of people) if (user.id !== currentUserId && !byId.has(user.id)) byId.set(user.id, user)
  return [...byId.values()]
}

/** Names the write whose result is unknown, for the notice that stops resending. */
function isInvolved(mergeRequest: MergeRequest, userId: string): boolean {
  return mergeRequest.author.id === userId || Boolean(mergeRequest.assignees?.some((user) => user.id === userId) || mergeRequest.reviewers?.some((user) => user.id === userId))
}

/** Threads placed by line (`n:12`, `o:4`), in the order of their line numbers. */
function sortByLine(byLine: Map<string, Discussion[]>): Discussion[] {
  return [...byLine.entries()].sort(([left], [right]) => Number(left.slice(2)) - Number(right.slice(2))).flatMap(([, threads]) => threads)
}
