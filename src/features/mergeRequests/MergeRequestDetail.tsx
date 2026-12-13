import ArrowBackRoundedIcon from '../../ui/icons/ArrowBackRounded'
import CheckRoundedIcon from '../../ui/icons/CheckRounded'
import DescriptionOutlinedIcon from '../../ui/icons/DescriptionOutlined'
import ContentCopyRoundedIcon from '../../ui/icons/ContentCopyRounded'
import EditNoteRoundedIcon from '../../ui/icons/EditNoteRounded'
import EditOutlinedIcon from '../../ui/icons/EditOutlined'
import LaunchRoundedIcon from '../../ui/icons/LaunchRounded'
import LinkRoundedIcon from '../../ui/icons/LinkRounded'
import RefreshRoundedIcon from '../../ui/icons/RefreshRounded'
import ThumbUpOutlinedIcon from '../../ui/icons/ThumbUpOutlined'
import ThumbUpRoundedIcon from '../../ui/icons/ThumbUpRounded'
import UndoRoundedIcon from '../../ui/icons/UndoRounded'
import PushPinIcon from '../../ui/icons/PushPin'
import PushPinOutlinedIcon from '../../ui/icons/PushPinOutlined'
import { Alert } from '../../ui/Alert'
import { Button } from '../../ui/Button'
import place from '../../ui/place.module.css'
import { TextLink } from '../../ui/TextLink'
import { Tag } from '../../ui/Tag'
import { IconButton } from '../../ui/IconButton'
import { Tab, Tabs } from '../../ui/Tabs'
import { Tooltip } from '../../ui/Tooltip'
import { memo, startTransition, useCallback, useDeferredValue, useEffect, useEffectEvent, useId, useLayoutEffect, useMemo, useOptimistic, useRef, useState, type ComponentProps, type ReactNode, type Ref } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { ConfirmScope, type ConfirmOptions } from '../../components/Feedback'
import { useConfirm, useNotify } from '../../components/feedbackContext'
import { KeepAlive } from '../../components/KeepAlive'
import { useMemoryPressure } from '../shared/MemoryPressure'
import { useQueryRefreshAllowed } from '../shared/QueryRefreshPolicy'
import { useStableCallback } from '../shared/useStableCallback'
import { useHeldOlder, useHeldSuggestionActions } from './useHeldProps'
import { MarkdownLinkProvider } from '../../components/MarkdownLinks'
import { GitLabUserLink } from '../../components/GitLabUserLink'
import { MergeRequestStateGlyph } from '../../components/MergeRequestStateIcon'
import { PipelineStatus } from '../../components/PipelineStatus'
import { ReactionBar } from '../../components/ReactionBar'
import { applyOwnReaction } from '../../lib/awardEmoji'
import { RelativeTime } from '../../components/RelativeTime'
import { StateIcon } from '../../components/StateIcon'
import { translate } from '../../i18n/i18n'
import { useT } from '../../i18n/useT'
import { isEditableTarget, isInsideMenu } from '../../lib/eventTargets'
import { formatFetchedAt, formatMergeRequestState, mergeRequestStateTone, shortSha } from '../../lib/format'
import { uploadGitLabAttachment } from '../../lib/attachments'
import { createRequestId, normalizeGitLabError, openGitLabUrl, queryGitLab } from '../../lib/gitlab'
import { projectUrlOf } from '../../lib/markdownLinks'
import { findMentionRanges } from '../../lib/mentionRanges'
import type { Approvals, AwardEmoji, DiffsQuery, Diff, Discussion, Draft, FileQuery, GitLabUser, GitLabAction, GitLabQuery, GitLabSnapshot, ApprovalsQuery, CommitDiffQuery, MergeRequest, MergeRequestQuery, MrApprovalsQuery, MrAwardsQuery, MrVersion, MrVersionsQuery, Note, NoteAwardsQuery, NoteDiscussionQuery, Position, ReviewResourceQuery, VersionCompareQuery } from '../../types/gitlab'
import { useConnection } from '../connections/connectionContext'
import { mrRefKey, usePersonalWorkspace } from '../shared/personalWorkspace'
import { notifyWorkspace } from '../../lib/notifications'
import { useDiscussionWindow } from './useDiscussionWindow'
import { formatNames, mergeReadiness } from './mergeActions'
import { captureAnchor, firstDiffThreadInView, positionAtLatest } from './discussionScroll'
import { contentTopOf, onReaderMove, scrollContainerOf } from '../shared/scrolling'
import { useAutoUpdateSafety } from '../shared/autoUpdateSafetyContext'
import { useGitLabMutation } from '../shared/useGitLabMutation'
import { applyConfirmedGitLabChange, useGitLabQuery } from '../shared/useGitLabQuery'
import { DiscussionCodeProvider } from './discussionCodeProvider'
import { renderDiscussionCode } from './renderDiscussionCode'
import { listMissesFiles } from './omittedDiff'
import { useAllDiffPages } from './useAllDiffPages'
import { useCommitPages } from './useCommitPages'
import { DiscussionList, type DiscussionFilter, type NoteReactions, type OlderDiscussions } from './DiscussionList'
import { commentScrollPositions } from './composerBuffers'
import { diffFileOrder } from './diffFileOrder'
import { LocalChanges, LocalStatusBadge } from './LocalChanges'
import type { LocalScope } from '../../lib/localRepository'
import { DiscussionLayout } from './DiscussionLayout'
import { lineKey, threadsByLine } from './diffLineThreads'
import { isUnresolvedDiscussion } from './discussionStatus'
import { ThreadOutline } from './ThreadOutline'
import { UnresolvedThreadStepper } from './UnresolvedThreadNav'
import { plainExcerpt } from './discussionText'
import { MergeRequestPeopleDialog } from './MergeRequestPeopleDialog'
import { PipelinesTab } from './PipelinesTab'
import { MergePanel } from './MergePanel'
import { MergeRequestActions, MergeStatusText, type MergeRequestActionsHandle } from './MergeRequestActions'
import type { MergeResolution } from './mergeActions'
import { ReviewComposer } from './ReviewComposer'
import type { SuggestionActions } from './SuggestionBlock'
import { suggestionSourceLines } from './suggestions'
import { MarkNotificationReadButton } from './NotificationPanel'
import { useLoadedMergeRequestNotifications } from './todoCache'
import { useReadShownNotifications } from './useReadShownNotifications'
import { appendComposerBuffer, clearComposerBuffer, createComposerBackendKey, createComposerBufferKey, moveComposerBuffer, rememberComposerTarget, restoreComposerBuffer, useComposerBuffer, flushComposerBuffers } from './useComposerBuffer'
import { ChangesTab } from './MergeRequestChangesTab'
import { DraftList, type DraftStatus } from './DraftList'
import { LoadingSkeleton } from './LoadingPanel'
import { useFadeAfterLoading } from './useFadeAfterLoading'
import { DescriptionPanel, OverviewTab } from './MergeRequestOverviewTab'
import { diffFileAnchor, diffPageUrl, discussionPageUrl, pipelinesPageUrl } from './mergeRequestLocation'
import { Bar, Row } from '../../components/Row'
import { withCleanup } from '../../lib/withCleanup'
import { hairline } from '../../ui/lines'
import { contentFadeIn } from '../../ui/pane'
import styles from './MergeRequestDetail.module.css'
import text from './text.module.css'

export type ReviewTab = 'discussion' | 'changes' | 'overview' | 'pipelines'
type DraftsQuery = ReviewResourceQuery & { kind: 'drafts' }
/** 「すべて公開」 reads at most this many pages of drafts before publishing. */
const MAX_DRAFT_PAGES = 50

export interface MergeRequestDetailProps {
  initialMergeRequest: MergeRequest
  /** Returns to the list the MR was opened from. */
  onBack?: () => void
  /** Where onBack returns to, such as 「レビュー依頼に戻る」. */
  backLabel?: string
  onOpenProject?: () => void
  /** The tab, when the caller keeps it (in the window location, so Back returns to the previous tab). */
  tab?: ReviewTab
  onTabChange?: (tab: ReviewTab) => void
  /** A comment a link named, shown on the discussion tab once its threads have loaded. */
  focusNote?: { noteId: string } | null
  /** The named comment was shown, or is not among the comments. */
  onNoteFocused?: () => void
}

/** Whether an approvals batch key names the MR; without a project path every batch may. */
function holdsMergeRequest(key: string, projectPath: string | null | undefined, iid: string): boolean {
  if (!projectPath) return true
  try {
    return (JSON.parse(key) as MrApprovalsQuery).items.some((item) => item.iid === iid && item.projectPath === projectPath)
  } catch {
    return true
  }
}

export function MergeRequestDetail({ backLabel = translate('mergeRequest.detail.back'), focusNote, initialMergeRequest, onBack, onNoteFocused, onOpenProject, onTabChange, tab }: MergeRequestDetailProps) {
  const t = useT()
  const { session } = useConnection()
  // The review reads this MR's read comments, its pin and the comment notifications; other writes do not render it again.
  const workspace = usePersonalWorkspace(session, (data) => {
    const refKey = mrRefKey(initialMergeRequest)
    return JSON.stringify([data.reading[refKey]?.read, data.pinned.some((item) => mrRefKey(item) === refKey), data.settings.notifyComments])
  })
  const sectionRef = useRef<HTMLElement | null>(null)
  const headerRef = useRef<HTMLElement | null>(null)
  useLayoutEffect(() => {
    // Sticky content below the sticky header starts at its current height, set before the first paint.
    // Set on the box that scrolls the MR, its scroll padding keeps what is scrolled to or focused below the header.
    const header = headerRef.current
    const host = sectionRef.current?.closest('main') ?? sectionRef.current
    if (!header || !host) return
    // The kept MRs share the box; a hidden one (laid out at no height) leaves it to the one on screen.
    const update = () => { if (header.offsetHeight) host.style.setProperty('--detail-header-height', `${header.offsetHeight}px`) }
    update()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(update)
    observer.observe(header)
    return () => observer.disconnect()
  }, [])
  const queryClient = useQueryClient()
  const [localTab, setLocalTab] = useState<ReviewTab>('overview')
  const selectedTab = tab ?? localTab
  // The tab strip follows a click at once; the tab itself renders in the background,
  // where another click can interrupt it, so a heavy tab never holds up the click.
  const activeTab = useDeferredValue(selectedTab)
  const memoryConstrained = useMemoryPressure()
  const setActiveTab = (next: ReviewTab) => { if (onTabChange) onTabChange(next); else setLocalTab(next) }
  // The way to the merge panel from the memoized header, so it stays the same across renders.
  const actionsRef = useRef<MergeRequestActionsHandle | null>(null)
  const [mergePanelFocus, setMergePanelFocus] = useState(false)
  const setActiveTabRef = useRef(setActiveTab)
  useEffect(() => { setActiveTabRef.current = setActiveTab })
  const openMergePanel = useCallback(() => { setActiveTabRef.current('overview'); setMergePanelFocus(true) }, [])
  const mergePanelFocused = useCallback(() => setMergePanelFocus(false), [])
  // A thread opened from the diff, shown once the discussion tab has settled.
  const pendingThread = useRef<string | null>(null)
  // The diff line button that opened the line comment editor.
  const lineOpenerRef = useRef<HTMLElement | null>(null)
  // A diff thread in another file reached with N / P, focused once its file is shown.
  const pendingDiffThread = useRef<{ id: string; path: string } | null>(null)
  // The pipeline or job the pipelines tab shows; only the "open in GitLab" button reads it.
  const shownPipelineUrl = useRef<string | null>(null)
  const setShownPipelineUrl = useCallback((url: string | null) => { shownPipelineUrl.current = url }, [])
  const [descriptionEdit, setDescriptionEdit] = useState<{ body: string; expected: string } | null>(null)
  const [replyDiscussion, setReplyDiscussion] = useState<Discussion | null>(null)
  // The description shown beside the discussion (D); leaving the discussion closes it.
  const [descriptionOpen, setDescriptionOpen] = useState(false)
  const closeDescription = useCallback(() => setDescriptionOpen(false), [])
  // Any tab change, including Back, closes the reply; its text stays in the composer buffer.
  const [replyTab, setReplyTab] = useState(activeTab)
  if (replyTab !== activeTab) { setReplyTab(activeTab); setReplyDiscussion(null); setDescriptionOpen(false) }
  const [viewPosition, setViewPosition] = useState<Position | undefined>()
  const [pendingFileTarget, setPendingFileTarget] = useState<string | null>(null)
  const [draftPage, setDraftPage] = useState(1)
  const [selectedFile, setSelectedFile] = useState<string | null>(null)
  const [selectedCommit, setSelectedCommit] = useState<string | null>(null)
  // The head of an earlier version: the changes tab then shows that version → the latest.
  const [compareVersion, setCompareVersion] = useState<string | null>(null)
  // The end of a compared range when it is not the MR head.
  const [compareTo, setCompareTo] = useState<string | null>(null)
  // The changes tab shows the linked local clone's working tree against the MR head.
  const [localChanges, setLocalChanges] = useState(false)
  // The commit the local changes are compared from when they end a range of the MR's commits (null: the MR head).
  const [localFrom, setLocalFrom] = useState<string | null>(null)
  // All the local work, its uncommitted part or one local commit; choosing the local changes on the commit row shows all again.
  const [localScope, setLocalScope] = useState<LocalScope>('all')
  const [fileView, setFileView] = useState<'diff' | 'file' | null>(null)
  // The diff line being commented on; its editor opens under the line in the changes tab.
  const [position, setPosition] = useState<Position | undefined>()
  const [positionError, setPositionError] = useState<string | null>(null)
  const [selectedDrafts, setSelectedDrafts] = useState<string[]>([])
  const [draftStatuses, setDraftStatuses] = useState<Record<string, DraftStatus>>({})
  // The draft being edited; its text is kept in the composer buffer.
  const [draftEditId, setDraftEditId] = useState<string | null>(null)
  // Kept here, not in the discussion list, so an edit stays open across tab changes.
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null)
  const [publishingAll, setPublishingAll] = useState(false)
  const [approvalWriting, setApprovalWriting] = useState<'approve' | 'unapprove' | null>(null)
  const [retryingApprovals, setRetryingApprovals] = useState(false)
  const [dismissedError, setDismissedError] = useState<unknown>(null)
  const confirm = useConfirm()
  const notify = useNotify()
  // Set when a dialog that already carried the outside-MR warning was accepted, so the write it leads to is not asked again.
  const outsideAcknowledged = useRef(false)
  const [verificationError, setVerificationError] = useState<string | null>(null)
  const [verificationReady, setVerificationReady] = useState(false)
  const [verifyingUnknown, setVerifyingUnknown] = useState(false)
  const [peopleEditor, setPeopleEditor] = useState<'assignees' | 'reviewers' | null>(null)
  const resourceId = initialMergeRequest.projectId
  const iid = initialMergeRequest.iid
  const mutationInstanceId = useId()
  // Scroll positions are remembered per opened view, so reopening an MR starts at the latest comment again.
  const scrollPositionScope = useId()
  const { setUnsafe: setReviewUnsafe } = useAutoUpdateSafety(`review:${session?.id ?? 'none'}:${resourceId}:${iid}:${mutationInstanceId}`, { persistOnUnmount: true })
  const { setUnsafe: setDescriptionEditUnsafe } = useAutoUpdateSafety(`description-edit:${session?.id ?? 'none'}:${resourceId}:${iid}`)
  const mutationResourceKey = useMemo(() => JSON.stringify({ iid, projectId: resourceId }), [iid, resourceId])
  const mutation = useGitLabMutation(session?.id ?? null, mutationResourceKey, setReviewUnsafe)

  useEffect(() => {
    setDescriptionEditUnsafe(Boolean(descriptionEdit))
  }, [descriptionEdit, setDescriptionEditUnsafe])
  // Opening the MR, or showing it again from the kept screens, reads what it shows from GitLab at once:
  // data read under half a minute ago is otherwise shown as it is, and a hidden screen reads nothing,
  // so a comment posted meanwhile (the one a notification tells of) would wait for the next poll.
  const refreshAllowed = useQueryRefreshAllowed()
  const openedSessionId = session?.id
  useEffect(() => {
    if (!refreshAllowed || !openedSessionId) return
    void queryClient.refetchQueries({ type: 'active', predicate: ({ queryKey }) => isQueryOfMergeRequest(queryKey, openedSessionId, resourceId, iid) }, { cancelRefetch: false })
  }, [iid, openedSessionId, queryClient, refreshAllowed, resourceId])

  const currentQuery = useMemo(() => ({ iid, kind: 'mr' as const, projectId: resourceId }), [iid, resourceId])
  const currentResult = useGitLabQuery<MergeRequestQuery>(session?.id ?? null, currentQuery)
  const accessDenied = currentResult.error?.code === 'AUTH_REQUIRED' || currentResult.error?.code === 'FORBIDDEN' || currentResult.error?.code === 'NOT_FOUND'
  const mergeRequest = accessDenied ? null : currentResult.data ?? initialMergeRequest
  const mergeRequestHeadSha = mergeRequest?.diffRefs?.headSha
  // An MR opened from a list has no diff refs until its own read answers, but the
  // list's head lets the first diff page start beside that read; Rust checks it.
  const diffHeadSha = mergeRequestHeadSha ?? (mergeRequest?.headSha || undefined)

  // A commit's diff or a compared range is shown read-only: no new line comments, threads or reviewed marks.
  const comparing = Boolean(compareVersion && mergeRequestHeadSha)
  const showingLocal = localChanges && Boolean(mergeRequestHeadSha)
  const readOnlyChanges = Boolean(selectedCommit) || comparing || showingLocal
  const diffsQuery = useMemo<DiffsQuery | null>(() => activeTab === 'changes' && !selectedCommit && !compareVersion && !showingLocal && diffHeadSha ? ({ headSha: diffHeadSha, iid, kind: 'diffs', page: 1, projectId: resourceId } as DiffsQuery) : null, [activeTab, compareVersion, iid, resourceId, selectedCommit, showingLocal, diffHeadSha])
  const commitDiffQuery = useMemo<CommitDiffQuery | null>(() => activeTab === 'changes' && selectedCommit ? ({ iid, kind: 'commitDiff', page: 1, projectId: resourceId, sha: selectedCommit } as CommitDiffQuery) : null, [activeTab, iid, resourceId, selectedCommit])
  const versionCompareQuery = useMemo<VersionCompareQuery | null>(() => activeTab === 'changes' && !selectedCommit && compareVersion && mergeRequestHeadSha ? { fromSha: compareVersion, iid, kind: 'versionCompare', page: 1, projectId: resourceId, toSha: compareTo ?? mergeRequestHeadSha } : null, [activeTab, compareTo, compareVersion, iid, mergeRequestHeadSha, resourceId, selectedCommit])
  const versionsQuery = useMemo<MrVersionsQuery | null>(() => activeTab === 'changes' ? { iid, kind: 'mrVersions', page: 1, projectId: resourceId } : null, [activeTab, iid, resourceId])
  // The changes tab shows pending line comments under their lines too.
  const draftQuery = useMemo<DraftsQuery | null>(() => activeTab === 'discussion' || activeTab === 'changes' ? ({ iid, kind: 'drafts', page: draftPage, projectId: resourceId } as DraftsQuery) : null, [activeTab, draftPage, iid, resourceId])
  const approvalsQuery = useMemo<ApprovalsQuery | null>(() => ({ iid, kind: 'approvals', projectId: resourceId } as ApprovalsQuery), [iid, resourceId])

  // The changes tab shows line comments too, so it keeps the discussions loaded.
  const discussionWindow = useDiscussionWindow(session?.id ?? null, resourceId, iid, activeTab === 'discussion' || activeTab === 'changes')
  const diffsResult = useAllDiffPages(session?.id ?? null, diffsQuery)
  const commitDiffResult = useAllDiffPages(session?.id ?? null, commitDiffQuery)
  const versionCompareResult = useAllDiffPages(session?.id ?? null, versionCompareQuery)
  const versionsResult = useGitLabQuery<MrVersionsQuery>(session?.id ?? null, versionsQuery)
  const commitsResult = useCommitPages(session?.id ?? null, resourceId, iid, activeTab === 'changes')
  const draftsResult = useGitLabQuery<DraftsQuery>(session?.id ?? null, draftQuery)
  const approvalsResult = useGitLabQuery<ApprovalsQuery>(session?.id ?? null, approvalsQuery)

  // The diff shown in the changes tab: a commit, a version comparison, or the whole MR.
  const changesResult = selectedCommit ? commitDiffResult : comparing ? versionCompareResult : diffsResult
  const diffs = (changesResult.data ?? []) as Diff[]
  const commits = commitsResult.commits
  const discussionAccessDenied = ['AUTH_REQUIRED', 'FORBIDDEN', 'NOT_FOUND'].includes(discussionWindow.error?.code ?? '')
  const windowDiscussions = useMemo(() => discussionAccessDenied || accessDenied ? [] : discussionWindow.discussions, [accessDenied, discussionAccessDenied, discussionWindow.discussions])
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
  // A chosen file stays chosen in another commit or range: until every page is read it may still come, so the diff waits for it
  // rather than showing the first file and then switching; once all are read and it is not there, the diff says so.
  const selectedDiff = selectedFile === null ? diffs[0] : diffs.find((diff) => (diff.newPath || diff.oldPath) === selectedFile)
  const selectionPending = changesResult.loading && !selectedDiff && diffs.length > 0
  const resolvedFileView = fileView ?? 'diff'
  const fileSha = selectedCommit ?? (comparing ? compareTo : null) ?? mergeRequest?.headSha
  const beforeFileSha = selectedCommit
    ? commits.find((commit) => commit.id === selectedCommit)?.parentIds?.[0]
    : comparing ? compareVersion ?? undefined : mergeRequest?.diffRefs?.baseSha
  const fileQuery = useMemo<FileQuery | null>(() => activeTab === 'changes' && !showingLocal && resolvedFileView === 'file' && selectedDiff && fileSha ? ({ kind: 'file', path: selectedDiff.newPath || selectedDiff.oldPath, projectId: resourceId, sha: fileSha }) : null, [activeTab, fileSha, resolvedFileView, resourceId, selectedDiff, showingLocal])
  const fileResult = useGitLabQuery<FileQuery>(session?.id ?? null, fileQuery)
  const previousCommentIds = useRef<{ sessionId: string; notes: Map<string, string> } | null>(null)
  const commentNotes = useMemo(() => discussions.flatMap((discussion) => discussion.notes).filter((note) => !note.system), [discussions])
  const mentionParticipants = useMemo(() => mergeRequestParticipants(mergeRequest, commentNotes, session?.user.id), [commentNotes, mergeRequest, session?.user.id])
  // The same unread comments keep the same list, so what is worked out from it (the opening place, the
  // outline, each thread's unread mark) is not worked out again whenever anything else renders the MR.
  const unreadKey = workspace.unreadIds({ projectId: resourceId, iid }, commentNotes).join('\n')
  const unreadNoteIds = useMemo(() => unreadKey ? unreadKey.split('\n') : [], [unreadKey])
  // Reactions on the comments shown, read back to the oldest one in a single GraphQL request.
  const projectPath = mergeRequest?.projectPath ?? null
  const sinceNoteId = useMemo(() => oldestNoteId(commentNotes), [commentNotes])
  const noteAwardsQuery = useMemo<NoteAwardsQuery | null>(() => (activeTab === 'discussion' || activeTab === 'changes') && projectPath && sinceNoteId ? { iid, kind: 'noteAwards', projectPath, sinceNoteId } : null, [activeTab, iid, projectPath, sinceNoteId])
  const noteAwardsResult = useGitLabQuery<NoteAwardsQuery>(session?.id ?? null, noteAwardsQuery)
  const awardsByNote = useMemo(() => new Map((noteAwardsResult.data ?? []).map((entry) => [entry.noteId, entry.awards])), [noteAwardsResult.data])
  // Read with the reactions, as GitLab's REST notes have no edit time of their own.
  const editedAtByNote = useMemo(() => noteAwardsResult.data ? new Map(noteAwardsResult.data.map((entry) => [entry.noteId, entry.lastEditedAt ?? null])) : undefined, [noteAwardsResult.data])
  const mrAwardsQuery = useMemo<MrAwardsQuery | null>(() => activeTab === 'overview' ? { iid, kind: 'mrAwards', projectId: resourceId } : null, [activeTab, iid, resourceId])
  const mrAwardsResult = useGitLabQuery<MrAwardsQuery>(session?.id ?? null, mrAwardsQuery)
  const mergeRequestNotifications = useLoadedMergeRequestNotifications(session?.id ?? null, resourceId, iid)
  useReadShownNotifications({ notes: commentNotes, onReadNotes: (notes) => workspace.markRead({ projectId: resourceId, iid }, notes), ready: discussionWindow.ready && !discussionWindow.error && !accessDenied, scope: `${resourceId}:${iid}`, sectionRef, sessionId: session?.id ?? null, todos: mergeRequestNotifications, unreadNoteIds })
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
    if (!session || accessDenied) return
    observeComments(commentNotes, discussionWindow.ready && !discussionWindow.error)
  }, [commentNotes, session, accessDenied, resourceId, iid, discussionWindow.ready, discussionWindow.error])
  // Pushes, approvals and state changes are on the MR's page, so they are read while it is shown.
  const markActivityRead = useEffectEvent((updatedAt: string) => workspace.markActivityRead({ projectId: resourceId, iid }, updatedAt))
  useEffect(() => {
    if (!session || accessDenied || !mergeRequest?.updatedAt) return
    markActivityRead(mergeRequest.updatedAt)
  }, [session, accessDenied, resourceId, iid, mergeRequest?.updatedAt])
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
  // The other tabs keep their own scroll, from the top at first: the page's one scroll would
  // otherwise open a tab where the previous one was read and move its content as it loads.
  // A place is kept with the header's height then and restored for its height now: the header
  // shrinks once scrolled and the browser moves scrollTop to keep the content still, so a bare
  // scrollTop shown under the full header would land the reader higher on every return.
  const scrollPlace = useCallback((host: HTMLElement) => ({ header: headerRef.current?.offsetHeight ?? 0, top: host.scrollTop }), [])
  const restoreScrollPlace = useCallback((host: HTMLElement, place: { header: number; top: number }) => { host.scrollTop = place.top + (headerRef.current?.offsetHeight ?? 0) - place.header }, [])
  const tabScrollPositions = useRef(new Map<ReviewTab, { header: number; top: number }>())
  useLayoutEffect(() => {
    const host = sectionRef.current?.closest('main')
    if (!host) return
    if (activeTab !== 'discussion') {
      const saved = tabScrollPositions.current.get(activeTab)
      if (saved) restoreScrollPlace(host, saved)
      else host.scrollTop = 0
    }
    const remember = () => { tabScrollPositions.current.set(activeTab, scrollPlace(host)) }
    host.addEventListener('scroll', remember, { passive: true })
    return () => host.removeEventListener('scroll', remember)
  }, [activeTab, restoreScrollPlace, scrollPlace])
  // Opening the discussion tab shows the first unread comment, or the newest
  // thread when everything is read. The position is applied before paint, and
  // only once the view's content (threads and drafts) has settled, so the
  // reader never sees the list jump. Returning from another tab restores the
  // previous position of this MR view.
  const discussionViewSettled = activeTab === 'discussion' && (discussionWindow.ready || Boolean(discussionWindow.error)) && !draftsResult.loading
  // A linked comment (from a notification, often just posted) is looked for once the loaded pages
  // were read again, since those shown from the cache or read a while ago may not have it yet.
  // One already shown, or in its thread read on its own, is gone to at once, and the pages are read again behind it.
  const refreshAllDiscussions = useStableCallback(discussionWindow.refreshAll)
  const focusReadStarted = useRef<object | null>(null)
  const [focusRead, setFocusRead] = useState<object | null>(null)
  useEffect(() => {
    if (!focusNote || !discussionViewSettled || focusReadStarted.current === focusNote) return
    focusReadStarted.current = focusNote
    void refreshAllDiscussions().then(() => setFocusRead(focusNote))
  }, [discussionViewSettled, focusNote, refreshAllDiscussions])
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
  const sessionId = session?.id
  const scrollKey = useEffectEvent(() => `${scrollPositionScope}:${sessionId}:${resourceId}:${iid}`)
  const placeSaved = commentScrollPositions.has(`${scrollPositionScope}:${sessionId}:${resourceId}:${iid}`)
  const openingRef = useRef<HTMLElement | null>(null)
  const placeAtLatest = useEffectEvent((host: HTMLElement, section: HTMLElement) => { openingRef.current = positionAtLatest(host, section, earliestUnreadNoteId, latestNoteId) })
  useLayoutEffect(() => {
    const host = sectionRef.current?.closest('main')
    if (!host || !sessionId || !discussionViewSettled || !sectionRef.current) return
    const key = scrollKey()
    const saved = commentScrollPositions.get(key)
    if (saved !== undefined) restoreScrollPlace(host, saved)
    else placeAtLatest(host, sectionRef.current)
    const remember = () => { commentScrollPositions.set(key, scrollPlace(host)); if (commentScrollPositions.size > 100) commentScrollPositions.delete(commentScrollPositions.keys().next().value!) }
    remember()
    host.addEventListener('scroll', remember, { passive: true })
    // Nothing is recorded on leaving: by then the tab is hidden, and the page's scroll fits another tab (or none).
    return () => host.removeEventListener('scroll', remember)
  }, [discussionViewSettled, iid, resourceId, restoreScrollPlace, scrollPlace, sessionId])
  useLayoutEffect(() => {
    const target = pendingThread.current
    if (!target || !discussionViewSettled) return
    pendingThread.current = null
    const thread = sectionRef.current?.querySelector<HTMLElement>(`[data-discussion-id="${CSS.escape(target)}"]`)
    thread?.scrollIntoView?.({ behavior: 'auto', block: 'start' })
    thread?.querySelector<HTMLElement>('[data-note-id]')?.focus({ preventScroll: true })
  }, [discussionViewSettled])
  useEffect(() => {
    if (!pendingFileTarget || activeTab !== 'changes' || diffsResult.loading || diffsResult.refreshing || !diffsResult.data) return
    const timer = globalThis.setTimeout(() => {
      if (diffsResult.data!.some((diff) => diff.newPath === pendingFileTarget || diff.oldPath === pendingFileTarget)) { setPendingFileTarget(null); return }
      setPendingFileTarget(null); setViewPosition(undefined); setPositionError(t('mergeRequest.position.fileNotFound'))
    }, 0)
    return () => globalThis.clearTimeout(timer)
  }, [activeTab, diffsResult.data, diffsResult.loading, diffsResult.refreshing, pendingFileTarget, t])

  useLayoutEffect(() => {
    const pending = pendingDiffThread.current
    if (!pending) return
    if (activeTab !== 'changes') { pendingDiffThread.current = null; return }
    const thread = sectionRef.current?.querySelector<HTMLElement>(`[data-diff-thread="${CSS.escape(pending.id)}"]`)
    if (thread) {
      pendingDiffThread.current = null
      thread.scrollIntoView?.({ behavior: 'auto', block: 'start' })
      thread.focus({ preventScroll: true })
      return
    }
    // The file is shown without the thread under its lines, so there is nothing left to wait for.
    if (!pendingFileTarget && !diffsResult.loading && selectedDiff && (selectedDiff.newPath || selectedDiff.oldPath) === pending.path) pendingDiffThread.current = null
  })

  // N / P move through the unresolved threads shown in the discussion list or under the diff lines.
  const stepUnresolved = (direction: 1 | -1) => {
    // N / P pressed while another tab is still rendering would move the tab being left.
    if (selectedTab !== activeTab) return
    const unresolvedDiscussions = discussions.filter(isUnresolvedDiscussion)
    const unresolved = new Set(unresolvedDiscussions.map((discussion) => discussion.id))
    const inDiff = activeTab === 'changes'
    const threads = Array.from(sectionRef.current?.querySelectorAll<HTMLElement>(inDiff ? '[data-diff-thread]' : '[data-discussion-id]') ?? [])
      .filter((element) => unresolved.has((inDiff ? element.dataset.diffThread : element.dataset.discussionId) ?? ''))
    // Positions are measured from where the content of the thread's scroll box starts, below what sticks there (the MR header
    // for the page, nothing for the code under a diff); a reached thread is its 8px scroll margin past 0.
    const contentTop = (element: Element) => {
      const container = scrollContainerOf(element, { overflowing: true })
      return container ? contentTopOf(container) : 0
    }
    const offsets = threads.map((thread) => thread.getBoundingClientRect().top - contentTop(thread))
    // Near the end of the page a thread cannot reach that place, so the one just reached and still on screen counts as reached.
    const reached = threads.findIndex((thread) => {
      const { bottom, top } = thread.getBoundingClientRect()
      return thread.contains(document.activeElement) && bottom > contentTop(thread) && top < window.innerHeight
    })
    let index = reached >= 0
      ? reached + direction < threads.length ? reached + direction : -1
      : direction === 1 ? offsets.findIndex((offset) => offset > 12) : offsets.flatMap((offset, at) => offset < 4 ? [at] : []).at(-1) ?? -1
    // Past the last thread of the shown file, the diff continues in the next file that has one.
    if (index < 0 && inDiff && stepToUnresolvedFile(unresolvedDiscussions, direction)) return
    if (!threads.length) {
      notify({ message: inDiff ? t('mergeRequest.detail.noUnresolvedInDiff') : t('mergeRequest.detail.noUnresolvedInDiscussion') })
      return
    }
    if (index < 0) index = direction === 1 ? 0 : threads.length - 1
    const thread = threads[index]
    thread.scrollIntoView?.({ behavior: 'auto', block: 'start' })
    const focusTarget = inDiff ? thread : thread.querySelector<HTMLElement>('[data-note-id]') ?? thread
    focusTarget.focus({ preventScroll: true })
  }
  /**
   * Opens the next (or previous) file with unresolved threads on the MR head,
   * in the order the file list shows them, wrapping around, at its first (or
   * last) thread. Files whose threads are not on the diff's lines come last.
   * Returns false when no other file has one.
   */
  const stepToUnresolvedFile = (unresolvedDiscussions: Discussion[], direction: 1 | -1): boolean => {
    if (readOnlyChanges || !session || !mergeRequestHeadSha) return false
    const files: Array<{ listed: boolean; path: string; threads: Discussion[] }> = []
    const placed = new Set<string>()
    for (const diff of diffFileOrder(diffsResult.data ?? [])) {
      const threads = sortByLine(threadsByLine(unresolvedDiscussions, diff, mergeRequestHeadSha).byLine)
      threads.forEach((thread) => placed.add(thread.id))
      files.push({ listed: true, path: diff.newPath || diff.oldPath, threads })
    }
    const unplaced = new Map<string, Map<string, Discussion[]>>()
    for (const discussion of unresolvedDiscussions) {
      const position = discussion.notes.find((note) => !note.system && note.position)?.position
      const key = position ? lineKey(position) : null
      if (placed.has(discussion.id) || !position || !key || position.positionType !== 'text' || position.headSha !== mergeRequestHeadSha) continue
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
      if (at === current) return false
      const file = files[at]
      const thread = direction === 1 ? file.threads[0] : file.threads.at(-1)
      const position = thread?.notes.find((note) => !note.system && note.position)?.position
      if (!thread || !position) continue
      pendingDiffThread.current = { id: thread.id, path: file.path }
      // The thread's line selects the right part of a long file; a file missing from the diff is reported as not found.
      setViewPosition(position)
      setPositionError(null)
      setFileView('diff')
      setSelectedFile(file.path)
      if (!file.listed) setPendingFileTarget(file.path)
      return true
    }
    return false
  }
  const stepUnresolvedRef = useRef(stepUnresolved)
  useLayoutEffect(() => { stepUnresolvedRef.current = stepUnresolved })
  useEffect(() => {
    if (activeTab === 'overview' || activeTab === 'pipelines') return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey || (event.key !== 'n' && event.key !== 'p')) return
      if (isEditableTarget(event.target) || isInsideMenu(event.target) || document.querySelector('[role="dialog"]')) return
      event.preventDefault()
      stepUnresolvedRef.current(event.key === 'n' ? 1 : -1)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [activeTab])
  useEffect(() => {
    if (activeTab !== 'discussion') return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey || event.key !== 'd') return
      if (isEditableTarget(event.target) || isInsideMenu(event.target) || document.querySelector('[role="dialog"]')) return
      event.preventDefault()
      setDescriptionOpen((open) => !open)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [activeTab])

  // Writes to an MR you neither wrote, are assigned to nor review are asked once more, so a wrong MR is not changed by mistake.
  const outsider = Boolean(session && mergeRequest && !isInvolved(mergeRequest, session.user.id))
  const withOutsideNote = useCallback((options: ConfirmOptions): ConfirmOptions => outsider
    ? { ...options, message: (cancel) => <><span className={options.message ? `${styles.outsiderNote} ${styles.spaced}` : styles.outsiderNote}>{t('mergeRequest.outsider.note')}</span>{typeof options.message === 'function' ? options.message(cancel) : options.message}</> }
    : options, [outsider, t])
  // Stable: it is the confirm of the ConfirmScope around the memoized header actions.
  const confirmWithOutsideNote = useCallback(async (options: ConfirmOptions) => {
    const ok = await confirm(withOutsideNote(options))
    outsideAcknowledged.current = ok && outsider
    return ok
  }, [confirm, outsider, withOutsideNote])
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
    if (outsideAcknowledged.current) {
      outsideAcknowledged.current = false
      return true
    }
    return confirm({ confirmLabel: t('mergeRequest.outsider.confirm'), message: t('mergeRequest.outsider.message'), title: t('mergeRequest.outsider.title') })
  }, [confirm, outsider, t])

  const runMutation = mutation.run
  // A refresh that resolves (the newest discussions page) is waited for, so what was written shows before the action ends.
  const runAction = useCallback(async (action: GitLabAction, refresh?: () => void | Promise<void>, localDraftKey?: string) => {
    if (!await confirmOutsideWrite()) return false
    const success = await runMutation(action, localDraftKey)
    if (success) await refresh?.()
    return success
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
  const refreshCurrent = currentResult.refresh
  const runHeaderAction = useCallback((action: GitLabAction) => runAction(action, refreshCurrent), [refreshCurrent, runAction])

  // Held before the return for a missing MR, so the threads in both tabs keep their reactions' identity while unchanged.
  const toggleReaction = useStableCallback((name: string, add: boolean, noteId?: string) => runAction({ iid, kind: add ? 'addAward' : 'removeAward', name, projectId: resourceId, ...(noteId ? { noteId } : {}) }, () => {
    // GitLab has accepted the change: show it at once instead of after reading all the reactions back.
    if (session) {
      const change = (awards: AwardEmoji[]) => applyOwnReaction(awards, name, add, session.user)
      if (noteId && noteAwardsQuery) applyConfirmedGitLabChange(queryClient, session.id, noteAwardsQuery, (entries) => entries.some((entry) => entry.noteId === noteId)
        ? entries.map((entry) => entry.noteId === noteId ? { ...entry, awards: change(entry.awards) } : entry)
        : [...entries, { awards: change([]), noteId }])
      if (!noteId && mrAwardsQuery) applyConfirmedGitLabChange(queryClient, session.id, mrAwardsQuery, change)
    }
    if (noteId) noteAwardsResult.refresh()
    else mrAwardsResult.refresh()
  }))
  const reactionsDisabled = !session || mutation.isLocked || mutation.isPending
  const toggleNoteReaction = useCallback((note: Note, name: string, add: boolean) => toggleReaction(name, add, note.id), [toggleReaction])
  const noteReactions = useMemo<NoteReactions>(() => ({ awardsByNote, editedAtByNote, disabled: reactionsDisabled, onToggle: toggleNoteReaction }), [awardsByNote, editedAtByNote, reactionsDisabled, toggleNoteReaction])
  const renderNoteReactions = useCallback((note: Note) => <ReactionBar awards={awardsByNote.get(note.id) ?? []} currentUserId={session?.user.id ?? ''} disabled={reactionsDisabled} label={t('mergeRequest.reactions.noteLabel', { name: note.author.name })} onToggle={(name, add) => toggleReaction(name, add, note.id)} />, [awardsByNote, reactionsDisabled, session?.user.id, t, toggleReaction])
  // Called as the list renders, so it is held here rather than in the tab: one identity while the MR and session stay.
  const noteEditBufferKey = useCallback((note: Note) => createComposerBufferKey(session, resourceId, iid, `edit:${note.id}`), [iid, resourceId, session])

  if (!mergeRequest) {
    return <div className={styles.accessDenied}>{onBack ? <Button onClick={onBack} icon={<ArrowBackRoundedIcon />} className={place.alignStart}>{backLabel}</Button> : null}<Alert tone="error">{t('mergeRequest.detail.accessDenied')}</Alert></div>
  }

  const commentPosition = position
  const openCommentPosition = (target: Position) => {
    setViewPosition(isPositionCurrent(target, mergeRequest) ? target : undefined)
    setPositionError(isPositionCurrent(target, mergeRequest) ? null : t('mergeRequest.position.outdatedComment'))
    setLocalChanges(false); setLocalFrom(null); setSelectedCommit(null); setCompareVersion(null); setCompareTo(null); setFileView('diff')
    setSelectedFile(target.newPath || target.oldPath)
    setPendingFileTarget(target.newPath || target.oldPath)
    setActiveTab('changes')
  }
  const submitComment = async (body: string, thread: boolean, targetPosition?: Position) => {
    if (targetPosition && !isPositionCurrent(targetPosition, mergeRequest)) {
      setPositionError(t('mergeRequest.position.headChanged'))
      return false
    }
    setPositionError(null)
    const localDraftKey = createComposerBackendKey(createComposerBufferKey(session, resourceId, iid, 'new', targetPosition))
    const success = await runAction({ body, iid, kind: 'comment', position: targetPosition, projectId: resourceId, thread: thread || Boolean(targetPosition) }, discussionWindow.refreshLatest, localDraftKey)
    // A line comment's editor closes once sent, so the next comment does not go to the same line.
    if (success && targetPosition) setPosition(undefined)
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
    if (success) setReplyDiscussion(null)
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
    noteAwardsResult.refresh()
    return refreshThread(discussionIdForNote(note))
  })
  const deleteNote = (note: Note) => runAction({ iid, kind: 'deleteNote', noteId: note.id, projectId: resourceId }, () => refreshThread(discussionIdForNote(note)))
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

  const publishDraftId = async (draftId: string, knownDiscussionId?: string | null) => {
    if (draftStatuses[draftId] === 'unknown' || draftStatuses[draftId] === 'pending') return false
    setDraftStatuses((current) => ({ ...current, [draftId]: 'pending' }))
    const discussionId = knownDiscussionId !== undefined ? knownDiscussionId : drafts.find((draft) => draft.id === draftId)?.discussionId ?? null
    const outcome = await mutation.runDetailed({ draftId, iid, kind: 'publishDraft', projectId: resourceId })
    if (outcome.ok) {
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
    return publishDraftId(draft.id, draft.discussionId)
  }

  const draftEditBufferKey = (draft: Draft) => createComposerBufferKey(session, resourceId, iid, `draft-edit:${draft.id}`)
  const deleteDraft = async (draft: Draft) => {
    const success = await runAction({ draftId: draft.id, iid, kind: 'deleteDraft', projectId: resourceId }, draftsResult.refresh)
    // A deleted draft can no longer be edited, so an edit kept for it is dropped too.
    if (success) { clearComposerBuffer(draftEditBufferKey(draft)); setDraftEditId((current) => current === draft.id ? null : current) }
    return success
  }
  const editDraft = (draft: Draft, body: string) => runAction({ body, draftId: draft.id, iid, kind: 'editDraft', projectId: resourceId }, draftsResult.refresh)
  const publishSelectedDrafts = async () => {
    if (!selectedDrafts.length || !await confirm(withOutsideNote({ confirmLabel: t('mergeRequest.drafts.publishCount', { count: selectedDrafts.length }), message: t('mergeRequest.drafts.publishManyMessage'), title: t('mergeRequest.drafts.publishSelectedTitle', { count: selectedDrafts.length }) }))) return
    for (const draftId of selectedDrafts) {
      if (!await publishDraftId(draftId)) break
    }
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
    return [...all.values()]
  }
  const publishAllDrafts = async () => {
    if (publishingAll) return
    setPublishingAll(true)
    return await withCleanup(async () => {
      let all: Draft[]
      try {
        all = await fetchAllDrafts()
      } catch (caught) {
        notify({ message: t('mergeRequest.drafts.fetchFailedWithError', { error: normalizeGitLabError(caught).message }), severity: 'error' })
        return
      }
      if (!all.length) { draftsResult.refresh(); return }
      if (!await confirm(withOutsideNote({ confirmLabel: t('mergeRequest.drafts.publishCount', { count: all.length }), message: t('mergeRequest.drafts.publishManyMessage'), title: t('mergeRequest.drafts.publishAllTitle', { count: all.length }) }))) return
      let published = 0
      for (const draft of all) {
        if (!await publishDraftId(draft.id, draft.discussionId)) break
        published += 1
      }
      if (published === all.length) notify({ celebrate: true, message: t('mergeRequest.drafts.published', { count: published }), severity: 'success' })
      setDraftPage(1)
    }, () => {
      setPublishingAll(false)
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
    const host = scrollContainerOf(section)
    if (activeTab === 'discussion') {
      const anchor = section && host ? captureAnchor(host, section) : null
      return discussionPageUrl(webUrl, anchor?.noteId ?? discussions.find((discussion) => discussion.id === anchor?.id)?.notes[0]?.id)
    }
    if (activeTab === 'pipelines') return pipelinesPageUrl(webUrl, shownPipelineUrl.current)
    if (activeTab !== 'changes') return webUrl
    // The local clone's changes are not on GitLab, which shows the MR's own diff instead.
    if (showingLocal) return diffPageUrl(webUrl, {})
    // GitLab's diff page compares an earlier version with the latest only; another range shows the MR's own diff there.
    const target = { commit: selectedCommit, compareFrom: comparing && !compareTo ? compareVersion : null }
    // A comment is on the versions GitLab shows by default.
    const threadId = !target.commit && !target.compareFrom && section && host ? firstDiffThreadInView(host, section) : null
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
    if (session) await queryClient.refetchQueries({ exact: true, queryKey: ['gitlab', session.id, JSON.stringify(query)] })
  }
  const retryApprovals = async () => {
    if (retryingApprovals || !approvalsQuery) return
    setRetryingApprovals(true)
    return await withCleanup(async () => {
      await refetchQuery(approvalsQuery)
    }, () => {
      setRetryingApprovals(false)
    })
  }
  // The header refresh reloads everything this MR view shows, not only its overview.
  const refreshing = [currentResult, approvalsResult, draftsResult, diffsResult, commitDiffResult, versionCompareResult, versionsResult, commitsResult, fileResult, noteAwardsResult, mrAwardsResult, linkedResult].some((result) => result.refreshing)
  const refreshAll = () => {
    for (const result of [currentResult, approvalsResult, draftsResult, diffsResult, commitDiffResult, versionCompareResult, versionsResult, commitsResult, fileResult, noteAwardsResult, mrAwardsResult, linkedResult]) result.refresh()
    discussionWindow.refreshAll()
  }

  const retryUnknownReceipt = async () => {
    if (verifyingUnknown) return
    setVerifyingUnknown(true)
    return await withCleanup(async () => {
      await mutation.retryLookup()
    }, () => {
      setVerifyingUnknown(false)
    })
  }

  const acknowledgeVerifiedOutcome = async () => {
    if (verifyingUnknown) return
    setVerifyingUnknown(true)
    return await withCleanup(async () => {
      const success = await mutation.reset()
      if (success) setVerificationReady(false)
    }, () => {
      setVerifyingUnknown(false)
    })
  }

  const verifyUnknownOutcome = async () => {
    if (!session || !mutation.unknownAction || verifyingUnknown) return
    const unknownAction = mutation.unknownAction
    setVerifyingUnknown(true)
    setVerificationError(null)
    setVerificationReady(false)
    const queries: GitLabQuery[] = [currentQuery]
    switch (unknownAction.kind) {
      case 'comment':
      case 'reply':
      case 'editNote':
      case 'deleteNote':
      case 'resolve':
      case 'applySuggestions':
        // An applied suggestion shows as applied in its thread and moves the MR head above.
        queries.push(...discussionWindow.newestPages.map((page): GitLabQuery => ({ iid, kind: 'discussions', page, projectId: resourceId })))
        break
      case 'saveDraft':
      case 'editDraft':
      case 'deleteDraft':
      case 'publishDraft':
        queries.push({ iid, kind: 'drafts', page: 1, projectId: resourceId })
        break
      case 'approve':
      case 'unapprove':
        queries.push({ iid, kind: 'approvals', projectId: resourceId })
        break
      case 'uploadAttachment':
        // Project uploads do not appear in MR discussions until commented.
        // Require the user to inspect the project on GitLab before unlocking.
        if (!await confirm({ cancelLabel: t('mergeRequest.unknownWrite.attachmentNotChecked'), confirmLabel: t('mergeRequest.unknownWrite.attachmentChecked'), message: t('mergeRequest.unknownWrite.attachmentMessage'), title: t('mergeRequest.unknownWrite.attachmentTitle') })) {
          setVerifyingUnknown(false)
          return
        }
        break
      case 'setAssignees':
      case 'setReviewers':
      case 'setDescription':
      case 'merge':
      case 'cancelAutoMerge':
      case 'rebase':
      case 'setState':
      case 'setTitle':
      case 'setLabels':
      case 'setMilestone':
      case 'requestChanges':
      case 'rerequestReview':
        // The merge request query above shows what these change; a review state
        // (requested changes, re-requested review) is confirmed on GitLab.
        break
      case 'addAward':
      case 'removeAward':
        if (!unknownAction.noteId) queries.push({ iid, kind: 'mrAwards', projectId: resourceId })
        else if (noteAwardsQuery) queries.push(noteAwardsQuery)
        else if (mergeRequest.projectPath) queries.push({ iid, kind: 'noteAwards', projectPath: mergeRequest.projectPath, sinceNoteId: unknownAction.noteId })
        else queries.push(...discussionWindow.newestPages.map((page): GitLabQuery => ({ iid, kind: 'discussions', page, projectId: resourceId })))
        break
      case 'markTodoDone':
        queries.push({ kind: 'todos', page: 1 })
        break
      case 'retryJob':
      case 'cancelJob':
      case 'playJob':
      case 'retryPipeline':
      case 'cancelPipeline':
        // The pipelines tab shows the newest pipelines and their states.
        queries.push({ iid, kind: 'mrPipelines', page: 1, projectId: resourceId })
        break
    }
    return await withCleanup(async () => {
      try {
        const keys = queries.map((query) => ['gitlab', session.id, JSON.stringify(query)] as const)
        await Promise.all(keys.map((queryKey) => queryClient.cancelQueries({ exact: true, queryKey })))
        const snapshots = await Promise.all(queries.map((query, index) => queryGitLab({
          mode: 'network',
          query,
          requestId: createRequestId(`verify-${index}`),
          sessionId: session.id,
        })))
        if (snapshots.some((snapshot) => !snapshot)) {
          setVerificationError(t('mergeRequest.unknownWrite.refetchFailed'))
          return
        }
        // Make the confirmed response visible before enabling acknowledgement;
        // another background refresh must not leave the old snapshot on screen.
        snapshots.forEach((snapshot, index) => queryClient.setQueryData(keys[index], { error: null, snapshot }))
        setVerificationReady(true)
      } catch (caught) {
        setVerificationError(normalizeGitLabError(caught).message)
      }
    }, () => {
      setVerifyingUnknown(false)
    })
  }

  const pinnedNow = workspace.isPinned({ projectId: resourceId, iid })
  const approvedBy = approvals && Array.isArray(approvals.approvedBy) ? approvals.approvedBy : noUsers
  const myApproved = approvedBy.some((user) => user.id === session?.user.id)
  const approvalDisabled = mutation.isLocked || mutation.isPending || Boolean(approvalWriting) || !mergeRequest.headSha || approvalsResult.loading || !approvals || Boolean(approvalsResult.error)
  const isReviewer = Boolean(mergeRequest.reviewers?.some((user) => user.id === session?.user.id))
  // One primary action in the header: a reviewer approves first, then the MR is ready to merge.
  const readiness = mergeReadiness(mergeRequest)
  const mergePrimary = (readiness.canMerge || readiness.canAutoMerge) && (myApproved || !isReviewer)
  const peopleDisabled = mutation.isLocked || mutation.isPending
  const missingReviewers = Boolean(mergeRequest && !mergeRequest.reviewers?.length)
  const setReviewers = missingReviewers ? () => setPeopleEditor('reviewers') : undefined
  const addReviewers = missingReviewers ? (users: GitLabUser[]) => { void setPeople('reviewers', users) } : undefined
  const setPeople = (field: 'assignees' | 'reviewers', users: GitLabUser[]) => runAction({
    expectedUserIds: (mergeRequest[field] ?? []).map((user) => user.id),
    iid,
    kind: field === 'assignees' ? 'setAssignees' : 'setReviewers',
    projectId: resourceId,
    userIds: users.map((user) => user.id),
  }, currentResult.refresh)
  const rerequestReview = async (user: GitLabUser) => {
    const projectPath = mergeRequest.projectPath
    if (!projectPath || !await confirmWithOutsideNote({ confirmLabel: t('mergeRequest.rerequest.confirm'), message: t('mergeRequest.rerequest.message', { name: user.name }), title: t('mergeRequest.rerequest.title', { name: user.name }) })) return
    if (await runAction({ iid, kind: 'rerequestReview', projectId: resourceId, projectPath, userId: user.id }, currentResult.refresh)) notify({ message: t('mergeRequest.rerequest.done', { name: user.name }), severity: 'success' })
  }
  // The button stays busy until the approvals are read back, so a second click cannot approve twice.
  const toggleApproval = async () => {
    if (!mergeRequest.headSha || approvalWriting) return false
    const confirmed = await confirm(withOutsideNote(myApproved
      ? { confirmLabel: t('mergeRequest.approval.revokeConfirm'), destructive: true, message: t('mergeRequest.approval.revokeMessage'), title: t('mergeRequest.approval.revokeTitle', { iid: mergeRequest.iid }) }
      : { confirmLabel: t('mergeRequest.approval.approve'), message: t('mergeRequest.approval.approveMessage', { sha: shortSha(mergeRequest.headSha) }), title: t('mergeRequest.approval.approveTitle', { iid: mergeRequest.iid }) }))
    if (!confirmed) return false
    const kind = myApproved ? 'unapprove' : 'approve'
    setApprovalWriting(kind)
    return await withCleanup(async () => {
      const success = await mutation.run({ iid, kind, projectId: resourceId, ...(myApproved ? {} : { sha: mergeRequest.headSha }) } as GitLabAction)
      if (success) {
        // List pages group by approval; the batches holding this MR pick up the change.
        void queryClient.invalidateQueries({ predicate: (query) => typeof query.queryKey[2] === 'string' && query.queryKey[2].includes('"kind":"mrApprovals"') && holdsMergeRequest(query.queryKey[2], mergeRequest.projectPath, iid) })
        if (approvalsQuery) await refetchQuery(approvalsQuery)
        if (kind === 'approve') notify({ celebrate: true, message: t('mergeRequest.approval.approved', { iid: mergeRequest.iid }), severity: 'success' })
      }
      return success
    }, () => {
      setApprovalWriting(null)
    })
  }
  const unresolvedCount = discussions.filter(isUnresolvedDiscussion).length
  // A failed write can be dismissed; an unknown outcome stays until it is verified.
  const visibleMutationError = mutation.error && (mutation.status === 'unknown' || mutation.error !== dismissedError) ? mutation.error : null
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
      onAddReviewers={addReviewers}
      onSetReviewers={setReviewers}
      onSubmitComment={(body) => submitReply(replyDiscussion, body)}
      pending={mutation.isPending}
      replyAuthor={replyDiscussion.notes.find((note) => !note.system)?.author.name}
      replyDiscussionId={replyDiscussion.id}
    />
  ) : null
  const closeLineComposer = () => {
    const opener = lineOpenerRef.current
    lineOpenerRef.current = null
    setPosition(undefined)
    // Focus left with the closed editor goes back to the line button that opened it, without scrolling to it.
    requestAnimationFrame(() => { if (opener?.isConnected && (!document.activeElement || document.activeElement === document.body)) opener.focus({ preventScroll: true }) })
  }
  const lineComposerKey = commentPosition ? createComposerBufferKey(session, resourceId, iid, 'new', commentPosition) : null
  const lineComposer = commentPosition && lineComposerKey && !readOnlyChanges ? {
    position: commentPosition,
    node: <BufferedReviewComposer attachmentTargetKey={`${attachmentScope}:${lineComposerKey}`} bufferKey={lineComposerKey} disabled={mutation.isLocked} enableMentions={Boolean(session)} inlineTarget key={lineComposerKey} mentionParticipants={mentionParticipants} templateProjectPath={projectPath ?? undefined} onCancelReply={() => undefined} onClearPosition={closeLineComposer} onAddReviewers={addReviewers} onSaveDraft={saveDraft} onSetReviewers={setReviewers} onSubmitComment={submitComment} onUploadAttachment={uploadAttachment} pending={mutation.isPending} suggestionLines={commentPosition.newLine === undefined ? null : () => suggestionSourceLines(diffs, commentPosition)} targetPosition={commentPosition} />,
  } : undefined
  const commentOnLines = (nextPosition: Position) => {
    const next = normalizePosition(nextPosition, mergeRequest)
    // Choosing more lines can move the comment's last line; what was written moves with it.
    const nextKey = createComposerBufferKey(session, resourceId, iid, 'new', next)
    if (lineComposerKey && commentPosition && next.lineRange && nextKey !== lineComposerKey && commentPosition.newPath === next.newPath) moveComposerBuffer(lineComposerKey, nextKey)
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement.closest<HTMLElement>('[data-line-action]') : null
    lineOpenerRef.current = opener
    // The editor opens under the line; the tab stays on the changes.
    setViewPosition(undefined)
    setPosition(next)
    setPositionError(null)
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

  const resolveMerge = (resolution: MergeResolution) => {
    if (resolution === 'approve') void toggleApproval()
    else if (resolution === 'markReady') void actionsRef.current?.toggleDraft()
    else if (resolution === 'openDiscussion') setActiveTab('discussion')
    else if (resolution === 'openInGitLab') void openInGitLab()
    else if (resolution === 'openPipelines') setActiveTab('pipelines')
    else void actionsRef.current?.rebase()
  }

  return (
    <MarkdownLinkProvider projectUrl={projectUrlOf(mergeRequest.webUrl)} sessionId={session?.id}>
    {/* Changes takes the window's height below the header, and its code scrolls inside the diff; the other tabs scroll with the page. */}
    <section className={activeTab === 'changes' ? `${styles.screen} ${styles.changes}` : styles.screen} ref={sectionRef}>
      <header className={`${hairline('bottom', { position: false })} ${styles.header}`} data-sticky-header="true" ref={headerRef}>
        <HeaderBar actionsRef={actionsRef} approvalChecking={approvalsResult.loading && !approvals} approvalDisabled={approvalDisabled} approvalError={approvalsResult.error?.message ?? null} approvalWriting={approvalWriting} backLabel={backLabel} confirm={confirmWithOutsideNote} isReviewer={isReviewer} mergePrimary={mergePrimary} mergeRequest={mergeRequest} myApproved={myApproved} notification={session ? mergeRequestNotifications[0] : undefined} notificationCount={mergeRequestNotifications.length} onBack={onBack} onCopyLink={() => void copyLink()} onOpenInGitLab={() => void shownGitLabUrl().then(openInGitLab)} onOpenMerge={openMergePanel} onOpenProject={onOpenProject} onRefresh={refreshAll} onRefreshCurrent={refreshCurrent} onRetryApprovals={() => void retryApprovals()} onRun={runHeaderAction} onToggleApproval={() => void toggleApproval()} onTogglePin={() => workspace.togglePinned({ projectId: resourceId, iid }, tabMeta ?? undefined)} peopleDisabled={peopleDisabled} pinned={pinnedNow} refreshing={refreshing} retryingApprovals={retryingApprovals} savedAt={currentResult.stale ? formatFetchedAt(currentResult.snapshot?.fetchedAt) : null} sessionId={session?.id ?? null} />
        <MergeRequestSummary approvedBy={approvedBy} mergeRequest={mergeRequest} myApproved={myApproved} onCopyHeadSha={copyHeadSha} onEditPeople={setPeopleEditor} onOpenMerge={openMergePanel} peopleDisabled={peopleDisabled} />
        {peopleEditor ? <MergeRequestPeopleDialog current={mergeRequest[peopleEditor] ?? []} disabled={peopleDisabled} label={peopleEditor === 'assignees' ? t('mergeRequest.people.assignees') : t('mergeRequest.people.reviewers')} onClose={() => setPeopleEditor(null)} onSave={(users) => setPeople(peopleEditor, users)} open participants={mentionParticipants} /> : null}
        <TabBar activeTab={activeTab} descriptionOpen={descriptionOpen} onSelectTab={setActiveTab} onStepUnresolved={stepUnresolved} onToggleDescription={() => setDescriptionOpen((open) => !open)} selectedTab={selectedTab} unresolvedCount={unresolvedCount} />
        {/* Write results stay in view under the header, wherever in a long thread the action was taken. */}
        {positionError || visibleMutationError || verificationError ? <div aria-live="polite" className={styles.writeResults}>
          {positionError ? <Alert onClose={() => setPositionError(null)} tone="warning">{positionError}</Alert> : null}
          {visibleMutationError ? <Alert action={mutation.status === 'unknown' ? <Button kind="neutral" disabled={verifyingUnknown} onClick={() => { if (!mutation.unknownAction) void retryUnknownReceipt(); else if (verificationReady) void acknowledgeVerifiedOutcome(); else void verifyUnknownOutcome() }}>{verifyingUnknown ? t('mergeRequest.common.checking') : !mutation.unknownAction ? t('mergeRequest.unknownWrite.reloadReceipt') : verificationReady ? t('mergeRequest.unknownWrite.acknowledge') : t('mergeRequest.unknownWrite.refetch')}</Button> : undefined} onClose={mutation.status === 'unknown' ? undefined : () => setDismissedError(visibleMutationError)} tone={mutation.status === 'unknown' ? 'warning' : 'error'}>{mutation.status === 'unknown' ? verificationReady ? t('mergeRequest.unknownWrite.refetched') : t('mergeRequest.unknownWrite.locked', { action: actionLabel(mutation.unknownAction) }) : visibleMutationError.message}</Alert> : null}
          {verificationError ? <Alert onClose={() => setVerificationError(null)} tone="error">{t('mergeRequest.unknownWrite.verifyFailed', { error: verificationError })}</Alert> : null}
        </div> : null}
      </header>

      <div className={activeTab === 'changes' ? `${styles.body} ${styles.changes}` : styles.body}>
        {noteAwardsQuery && noteAwardsResult.error ? <Alert action={<Button kind="neutral" onClick={noteAwardsResult.refresh}>{t('mergeRequest.reactions.retry')}</Button>} tone="warning">{noteAwardsResult.data ? t('mergeRequest.reactions.refreshFailed', { error: noteAwardsResult.error.message }) : t('mergeRequest.reactions.noteLoadFailed', { error: noteAwardsResult.error.message })}</Alert> : null}
        {noteAwardsQuery && noteAwardsResult.snapshot?.completeness === 'truncated' ? <Alert tone="info">{t('mergeRequest.reactions.truncated')}</Alert> : null}
        {/* Visited tabs stay mounted, hidden, so switching back shows them at once with their scroll, input and highlighted code.
            A tab opened for the first time shows once its saved data is read; the tab before it stays until then. */}
        {commitsResult.loaders}
        {/* In Changes, a tab left for it stays laid out under it while it fades in (see KeepAlive); clipped to Changes' height, it does not make the page scroll and move Changes up.
            Changes itself is not clipped: where the header leaves it too little height, the page scrolls to its bottom. */}
        <div className={activeTab === 'changes' ? `${styles.screens} ${styles.changes}` : styles.screens}><KeepAlive activeKey={activeTab} max={memoryConstrained ? 1 : 4} revealWhenReady>
        {activeTab === 'discussion' ? <div className={styles.fullWidth}><DiscussionTab settled={discussionViewSettled} placeSaved={placeSaved} openingNoteId={earliestUnreadNoteId ?? latestNoteId} openingRef={openingRef} focusNoteId={discussionViewSettled && focusNote && (focusNoteShown || focusRead === focusNote && linkedSettled) ? focusNote.noteId : undefined} detachedDiscussionId={detachedDiscussion?.id} onFocusNoteDone={onNoteFocused} projectId={resourceId} templateProjectPath={projectPath ?? undefined} iid={iid} headSha={mergeRequestHeadSha} suggestionActions={suggestionActions} renderCodeContext={renderCodeContext} onUploadAttachment={uploadAttachment} attachmentTargetKey={attachmentScope} composerKey={createComposerBufferKey(session, resourceId, iid, 'new')} replyComposer={replyComposer} currentUserId={session?.user.id ?? ''} discussions={discussions} mentionParticipants={mentionParticipants} unreadNoteIds={unreadNoteIds} onMarkRead={(notes) => workspace.markRead({ projectId: resourceId, iid }, notes)} onOpenPosition={openCommentPosition} discussionError={discussionWindow.error} older={{ error: discussionWindow.olderError?.message ?? null, hasOlder: discussionWindow.hasOlder, limitReached: discussionWindow.limitReached, loading: discussionWindow.loadingOlder, reading: discussionWindow.reading, onLoad: discussionWindow.loadOlder, onRetry: discussionWindow.retryOlder }} draftEditBufferKey={draftEditBufferKey} draftEditId={draftEditId} draftError={draftsResult.error} draftLoading={draftsResult.loading} draftNextPage={draftsResult.snapshot?.nextPage ?? null} draftPage={draftPage} draftStatuses={draftStatuses} editingNoteId={editingNoteId} noteEditBufferKey={noteEditBufferKey} onEditingNoteChange={setEditingNoteId} onPrevDraftPage={() => setDraftPage((current) => Math.max(1, current - 1))} publishingAll={publishingAll} drafts={drafts} loading={discussionWindow.loading} readingSaved={discussionWindow.readingSaved} mutationLocked={mutation.isLocked} mutationPending={mutation.isPending} onDeleteDraft={deleteDraft} onDeleteNote={deleteNote} onEditDraft={editDraft} onEditNote={editNote} onNextDraftPage={() => setDraftPage((current) => current + 1)} onPublishDraft={publishDraft} onPublishAllDrafts={publishAllDrafts} onPublishSelectedDrafts={publishSelectedDrafts} onReply={setReplyDiscussion} onResolve={resolveDiscussion} reactions={noteReactions} onAddReviewers={addReviewers} onSaveDraft={saveDraft} onSetReviewers={setReviewers} onSelectDraft={(id) => setSelectedDrafts((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id])} onSetDraftEdit={setDraftEditId} onSubmitComment={submitComment} onCancelReply={() => setReplyDiscussion(null)} replyDiscussion={replyDiscussion} selectedDrafts={selectedDrafts} /></div> : null}
        {activeTab === 'changes' ? <div className={styles.changesTab}>
        {drafts.length ? <Alert action={<Button kind="neutral" onClick={() => setActiveTab('discussion')}>{t('mergeRequest.drafts.publishInDiscussion')}</Button>} tone="info">{t('mergeRequest.drafts.pending', { count: drafts.length })}</Alert> : null}
        <ChangesTab fileSource={session && fileSha ? { projectId: resourceId, sessionId: session.id, sha: fileSha, beforeSha: beforeFileSha, iid, projectUrl: projectUrlOf(mergeRequest.webUrl) } : undefined} threadActions={readOnlyChanges ? undefined : {
          disabled: mutation.isLocked || mutation.isPending,
          onReply: setReplyDiscussion,
          onResolve: (discussion, resolved) => void resolveDiscussion(discussion, resolved),
          renderReactions: renderNoteReactions,
          replyDiscussionId: replyDiscussion?.id ?? null,
          replyComposer,
        }} pendingDrafts={readOnlyChanges ? undefined : drafts} lineComposer={lineComposer} discussions={readOnlyChanges ? undefined : discussions} compareBaseSha={mergeRequest.diffRefs?.baseSha} discussionHeadSha={mergeRequestHeadSha} discussionsIncomplete={discussionWindow.hasOlder} onOpenDiscussion={(discussionId) => { pendingThread.current = discussionId; setActiveTab('discussion') }} reviewContext={session && !readOnlyChanges && mergeRequestHeadSha ? { instanceUrl: session.instanceUrl, userId: session.user.id, projectId: resourceId, mergeRequestIid: iid, revision: mergeRequestHeadSha } : undefined} allowComments={!readOnlyChanges} changesError={changesResult.error} changesLoading={Boolean(pendingFileTarget) || changesResult.loading} changesMissing={!selectedCommit && !comparing && !changesResult.loading && !changesResult.error && listMissesFiles(mergeRequest.changesCount, diffs.length) ? mergeRequest.changesCount : null} changesTruncated={comparing && changesResult.snapshot?.completeness === 'truncated'} moreCommits={commitsResult.more} commits={commits} commitsError={commitsResult.error} local={session && mergeRequestHeadSha ? { active: showingLocal, from: localFrom, badge: <LocalStatusBadge headSha={mergeRequestHeadSha} projectId={resourceId} projectPath={mergeRequest.projectPath ?? null} sessionId={session.id} sourceBranch={mergeRequest.sourceBranch} />, content: <LocalChanges fromSha={localFrom ?? undefined} headSha={mergeRequestHeadSha} onScopeChange={setLocalScope} onSelectFile={setSelectedFile} scope={localScope} onViewChange={setFileView} view={resolvedFileView} projectId={resourceId} projectPath={mergeRequest.projectPath ?? null} selectedFile={selectedFile} sessionId={session.id} sourceBranch={mergeRequest.sourceBranch} userId={session.user.id} />, scope: localFrom ? 'all' : localScope, onSelect: (from) => { setLocalChanges(true); setLocalFrom(from ?? null); setLocalScope('all'); setSelectedCommit(null); setCompareVersion(null); setCompareTo(null) } } : undefined} commitsLoading={commitsResult.loading} diffs={pendingFileTarget || selectionPending ? [] : diffs} fileResult={fileResult} fileView={resolvedFileView} onComment={commentOnLines} onSelectCommit={(sha) => { setSelectedCommit(sha); setCompareVersion(null); setCompareTo(null); setLocalChanges(false) }} onSelectFile={setSelectedFile} onViewChange={setFileView} selectedCommit={selectedCommit} selectedFile={selectedFile} selectedPosition={viewPosition ?? commentPosition} suggestionActions={readOnlyChanges ? undefined : suggestionActions} versions={{ compareFrom: comparing ? compareVersion : null, compareTo: comparing ? compareTo : null, error: versionsResult.error, headSha: mergeRequestHeadSha, items: (versionsResult.data ?? []) as MrVersion[], loading: versionsResult.loading, more: (versionsResult.snapshot?.nextPage ?? null) !== null, onSelect: (from, to) => { setCompareVersion(from); setCompareTo(to); setSelectedCommit(null); setLocalChanges(false) } }} /></div> : null}
        {activeTab === 'overview' ? <HeldOverviewTab approvalsError={approvalsResult.error} approvalsLoading={approvalsResult.loading} approvedBy={approvedBy} canApprove={!myApproved && !approvalDisabled} currentUserId={session?.user.id ?? ''} description={mergeRequest.description} descriptionEdit={descriptionEdit} editDisabled={mutation.isLocked || mutation.isPending} mergeDisabled={peopleDisabled} mergeFocusRequested={mergePanelFocus} mergePanelKey={`${resourceId}-${iid}`} mergeRequest={mergeRequest} mrAwards={mrAwardsResult.data ?? null} mrAwardsError={mrAwardsResult.error} mrAwardsLoading={mrAwardsResult.loading} onCancelAutoMerge={() => void actionsRef.current?.cancelAutoMerge()} onCancelEdit={() => setDescriptionEdit(null)} onChangeEdit={(body) => setDescriptionEdit((current) => current ? { ...current, body } : current)} onMerge={(options) => actionsRef.current?.merge(options) ?? Promise.resolve(false)} onMergeFocused={mergePanelFocused} onRerequestReview={(user) => void rerequestReview(user)} onResolveMerge={resolveMerge} onSaveEdit={() => void saveDescription()} onStartEdit={() => setDescriptionEdit({ body: mergeRequest.description ?? '', expected: mergeRequest.description ?? '' })} onToggleReaction={(name, add) => toggleReaction(name, add)} onUploadAttachment={uploadAttachment} reactionsDisabled={reactionsDisabled} /> : null}
        {activeTab === 'pipelines' ? <ConfirmScope confirm={confirmWithOutsideNote}><PipelinesTab disabled={mutation.isLocked || mutation.isPending} iid={iid} onOpenUrl={(url) => void openInGitLab(url)} onRunAction={(action) => runAction(action)} onShownUrlChange={setShownPipelineUrl} projectId={resourceId} sessionId={session?.id ?? null} /></ConfirmScope> : null}
        </KeepAlive></div>
        {activeTab === 'discussion' && descriptionOpen ? <DescriptionPanel description={mergeRequest.description} mergeRequest={mergeRequest} onClose={closeDescription} onEdit={() => { setActiveTab('overview'); if (!mutation.isLocked && !mutation.isPending) setDescriptionEdit({ body: mergeRequest.description ?? '', expected: mergeRequest.description ?? '' }) }} /> : null}
        {discussionWindow.observers}
      </div>
    </section>
    </MarkdownLinkProvider>
  )
}

function DiscussionTab({ settled, placeSaved, openingNoteId, openingRef, focusNoteId, detachedDiscussionId, onFocusNoteDone, projectId, iid, headSha, suggestionActions, renderCodeContext, reactions, onUploadAttachment, attachmentTargetKey, composerKey, replyComposer, currentUserId, mentionParticipants, templateProjectPath, unreadNoteIds, onMarkRead, onOpenPosition, discussionError, older, discussions, draftEditBufferKey, draftEditId, draftError, draftLoading, draftNextPage, draftPage, draftStatuses, drafts, editingNoteId, loading, readingSaved, mutationLocked, mutationPending, noteEditBufferKey, onCancelReply, onDeleteDraft, onDeleteNote, onEditDraft, onEditNote, onEditingNoteChange, onNextDraftPage, onPrevDraftPage, onPublishAllDrafts, onPublishDraft, onPublishSelectedDrafts, onReply, onResolve, onSaveDraft, onSelectDraft, onAddReviewers, onSetReviewers, onSetDraftEdit, onSubmitComment, publishingAll, replyDiscussion, selectedDrafts }: DiscussionTabProps) {
  const t = useT()
  const { session } = useConnection()
  const mutationDisabled = mutationLocked || mutationPending
  const [filter, setFilter] = useState<DiscussionFilter>('all')
  // Read as the tab is built: the place is recorded as soon as the discussion settles. Built again (under memory pressure), it returns to that place.
  const [deferOffscreen] = useState(!placeSaved)
  const threadsFade = useFadeAfterLoading(loading && !discussions.length && !readingSaved)
  // While a new comment is sent, the composer keeps its place on screen and the comment appears above it,
  // instead of pushing the composer down. The place is released once a note not there at the post has been shown:
  // the refresh the post waits for ends when the threads are read, but React shows them later, in a transition.
  // A failed post, or the reader scrolling meanwhile, releases it too.
  const composerRef = useRef<HTMLDivElement | null>(null)
  const composerPinRef = useRef<{ top: number; noteIds: Set<string>; release: () => void } | null>(null)
  const releaseComposer = () => {
    composerPinRef.current?.release()
    composerPinRef.current = null
  }
  const submitFromComposer: typeof onSubmitComment = async (...args) => {
    releaseComposer()
    const composer = composerRef.current
    const host = composer ? scrollContainerOf(composer) : null
    if (composer && host) {
      const noteIds = new Set(discussions.flatMap((discussion) => discussion.notes.map((note) => note.id)))
      composerPinRef.current = { noteIds, release: onReaderMove(host, releaseComposer), top: composer.getBoundingClientRect().top }
    }
    let success = false
    return await withCleanup(async () => {
      success = await onSubmitComment(...args)
      return success
    }, () => {
      if (!success) releaseComposer()
    })
  }
  useLayoutEffect(() => {
    const pinned = composerPinRef.current
    const composer = composerRef.current
    const host = composer ? scrollContainerOf(composer) : null
    if (!pinned || !composer || !host) return
    host.scrollTop += composer.getBoundingClientRect().top - pinned.top
    if (discussions.some((discussion) => discussion.notes.some((note) => !pinned.noteIds.has(note.id)))) releaseComposer()
  }, [discussions])
  useEffect(() => releaseComposer, [])
  // Held, so the memoized list renders only when what it shows changes, not each time MergeRequestDetail renders.
  const listSuggestionActions = useHeldSuggestionActions(suggestionActions)
  const listOlder = useHeldOlder(older)
  const markRead = useStableCallback(onMarkRead)
  const openPosition = useStableCallback(onOpenPosition)
  const uploadAttachment = useStableCallback(onUploadAttachment)
  const deleteNote = useStableCallback(onDeleteNote)
  const editNote = useStableCallback(onEditNote)
  const resolve = useStableCallback(onResolve)
  const openThread = useStableCallback((discussionId: string) => {
    const thread = document.querySelector<HTMLElement>(`[data-discussion-id="${CSS.escape(discussionId)}"]`)
    if (!thread) return
    thread.scrollIntoView?.({ behavior: 'auto', block: 'start' })
    thread.querySelector<HTMLElement>('[data-note-id]')?.focus({ preventScroll: true })
  })
  return (
    <DiscussionCodeProvider discussions={discussions} headSha={headSha} iid={iid} projectId={projectId} sessionId={session?.id ?? null}>
    <DiscussionLayout
      composer={(
        <div ref={composerRef}><BufferedReviewComposer onUploadAttachment={onUploadAttachment} attachmentTargetKey={`${attachmentTargetKey}:${composerKey}`} enableMentions={Boolean(currentUserId)} key={composerKey} mentionParticipants={mentionParticipants} templateProjectPath={templateProjectPath} bufferKey={composerKey} disabled={mutationLocked} onCancelReply={onCancelReply} onClearPosition={() => undefined} onAddReviewers={onAddReviewers} onSaveDraft={onSaveDraft} onSetReviewers={onSetReviewers} onSubmitComment={submitFromComposer} pending={mutationPending} /></div>
      )}
      navigator={discussions.length ? <ThreadOutline discussions={discussions} filter={filter} olderNotLoaded={older.hasOlder} onSelect={openThread} unreadNoteIds={unreadNoteIds} /> : null}
      side={<>
        {draftError && !drafts.length ? <Alert tone="error">{t('mergeRequest.drafts.loadFailed', { error: draftError.message })}</Alert> : null}
        {draftError && drafts.length ? <Alert tone="warning">{t('mergeRequest.drafts.refreshFailed', { error: draftError.message })}</Alert> : null}
        {(!draftLoading || drafts.length) && (!draftError || drafts.length) ? <DraftList disabled={mutationDisabled} onUploadAttachment={onUploadAttachment} draftEditBufferKey={draftEditBufferKey} draftEditId={draftEditId} mentionParticipants={mentionParticipants} drafts={drafts} nextPage={draftNextPage} page={draftPage} publishingAll={publishingAll} statuses={draftStatuses} selected={selectedDrafts} onDelete={onDeleteDraft} onEdit={onEditDraft} onNextPage={onNextDraftPage} onOpenPosition={onOpenPosition} onPrevPage={onPrevDraftPage} onPublish={onPublishDraft} onPublishAll={onPublishAllDrafts} onPublishSelected={onPublishSelectedDrafts} onSelect={onSelectDraft} onSetEdit={onSetDraftEdit} sessionId={session?.id ?? null} /> : null}
      </>}
      threads={<>
        {discussionError && !discussions.length ? <Alert tone="error">{discussionError.message}</Alert> : null}
        {discussionError && discussions.length ? <Alert tone="warning">{t('mergeRequest.detail.discussionRefreshFailed', { error: discussionError.message })}</Alert> : null}
        {loading && !discussions.length ? <LoadingSkeleton label={t('mergeRequest.detail.discussionLoading')} readingSaved={readingSaved} variant="discussion" /> : null}
        {(!loading || discussions.length) && (!discussionError || discussions.length) ? <div className={threadsFade ? contentFadeIn : undefined}><DiscussionList settled={settled} deferOffscreen={deferOffscreen} openingNoteId={openingNoteId} openingRef={openingRef} filter={filter} onFilterChange={setFilter} focusNoteId={focusNoteId} detachedDiscussionId={detachedDiscussionId} onFocusNoteDone={onFocusNoteDone} onUploadAttachment={uploadAttachment} projectId={projectId} iid={iid} headSha={headSha} reactions={reactions} editingNoteId={editingNoteId} mentionParticipants={mentionParticipants} noteEditBufferKey={noteEditBufferKey} onEditingNoteChange={onEditingNoteChange} older={listOlder} renderCodeContext={renderCodeContext} sessionId={session?.id ?? null} unreadNoteIds={unreadNoteIds} onMarkRead={markRead} onOpenPosition={openPosition} replyComposer={replyComposer} replyDiscussionId={replyDiscussion?.id} currentUserId={currentUserId} disabled={mutationDisabled} discussions={discussions} onDelete={deleteNote} onEdit={editNote} onReply={onReply} onResolve={resolve} suggestionActions={listSuggestionActions} /></div> : null}
      </>}
    />
    </DiscussionCodeProvider>
  )
}

interface DiscussionTabProps {
  placeSaved: boolean
  openingNoteId: string | null
  openingRef: React.RefObject<HTMLElement | null>
  iid: string
  projectId: string
  headSha?: string
  suggestionActions?: SuggestionActions
  renderCodeContext?: (position: Position) => React.ReactNode
  reactions?: NoteReactions
  onUploadAttachment: (file: File) => Promise<string | null>
  attachmentTargetKey: string
  unreadNoteIds: string[]
  onMarkRead: (notes: Note[]) => void
  onOpenPosition: (position: Position) => void
  composerKey: string
  /** The editor of the reply being written in a thread, if any. */
  replyComposer: React.ReactNode
  currentUserId: string
  /** The discussion has loaded and been placed at its opening position. */
  settled: boolean
  focusNoteId?: string
  /** The linked comment's thread, read on its own and shown above the threads read with older pages between. */
  detachedDiscussionId?: string
  onFocusNoteDone?: () => void
  mentionParticipants: GitLabUser[]
  /** Sets these people as the reviewers; set while the MR has no reviewers. */
  onAddReviewers?: (users: GitLabUser[]) => void
  /** Opens the reviewer editor; set while the MR has no reviewers. */
  onSetReviewers?: () => void
  /** The project whose comment templates the composer offers. */
  templateProjectPath?: string
  discussionError: Error | null
  older: OlderDiscussions
  discussions: Discussion[]
  draftEditBufferKey: (draft: Draft) => string
  draftEditId: string | null
  draftError: Error | null
  draftLoading: boolean
  draftNextPage: number | null
  draftPage: number
  draftStatuses: Record<string, DraftStatus>
  drafts: Draft[]
  editingNoteId: string | null
  noteEditBufferKey: (note: Note) => string
  onEditingNoteChange: (noteId: string | null) => void
  onPrevDraftPage: () => void
  publishingAll: boolean
  loading: boolean
  readingSaved: boolean
  mutationLocked: boolean
  mutationPending: boolean
  onCancelReply: () => void
  onDeleteDraft: (draft: Draft) => Promise<boolean>
  onDeleteNote: (note: Note) => Promise<boolean>
  onEditDraft: (draft: Draft, body: string) => Promise<boolean>
  onEditNote: (note: Note, body: string) => Promise<boolean>
  onNextDraftPage: () => void
  onPublishDraft: (draft: Draft) => Promise<boolean>
  onPublishSelectedDrafts: () => Promise<void>
  onPublishAllDrafts: () => Promise<void>
  onReply: (discussion: Discussion) => void
  onResolve: (discussion: Discussion, resolved: boolean) => Promise<boolean>
  onSaveDraft: (body: string, position?: Position) => Promise<boolean>
  onSelectDraft: (id: string) => void
  onSetDraftEdit: (draftId: string | null) => void
  onSubmitComment: (body: string, thread: boolean, position?: Position) => Promise<boolean>
  replyDiscussion: Discussion | null
  selectedDrafts: string[]
}

export function BufferedReviewComposer({ onAddReviewers, onSetReviewers, ...props }: Omit<React.ComponentProps<typeof ReviewComposer>, 'onChange' | 'value'> & {
  bufferKey: string
  /** Set while the MR has no reviewers: mentioned participants can then be set as reviewers at once. */
  onAddReviewers?: (users: GitLabUser[]) => void
  /** Set while the MR has no reviewers: a mention then suggests adding them. */
  onSetReviewers?: () => void
}) {
  const t = useT()
  const { session } = useConnection()
  const { body, change, discard, error, persistenceStatus } = useComposerBuffer(props.bufferKey, session?.id ?? null)
  const notify = useNotify()
  const discardInput = () => {
    // The text is offered back, so one click never loses it.
    const previous = discard()
    if (previous) notify({ actionLabel: t('mergeRequest.composer.undo'), message: t('mergeRequest.composer.discarded'), onAction: () => { restoreComposerBuffer(props.bufferKey, previous) } })
  }
  const [flushError, setFlushError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const persistenceLabel = persistenceStatus === 'hydrating' || persistenceStatus === 'saving'
    ? t('mergeRequest.common.saving')
    : persistenceStatus === 'saved' && body
      ? t('mergeRequest.composer.savedLocally')
      : null
  const flushBeforeSubmit = async (submit: () => Promise<boolean>): Promise<boolean> => {
    setFlushError(null)
    setSubmitting(true)
    return await withCleanup(async () => {
      const flushed = await flushComposerBuffers().catch(() => false)
      if (!flushed) {
        setFlushError(t('mergeRequest.composer.submitStopped'))
        return false
      }
      return await submit()
    }, () => {
      setSubmitting(false)
    })
  }
  // Not memoized by the compiler: without this the body is parsed again on every render.
  const mentionedNames = useMemo(() => onSetReviewers ? mentionedUsernames(body) : [], [body, onSetReviewers])
  const mentionedParticipants = (props.mentionParticipants ?? []).filter((user) => mentionedNames.includes(user.username.toLocaleLowerCase()))
  const onSubmitComment = (nextBody: string, thread: boolean, position?: Position) => flushBeforeSubmit(() => props.onSubmitComment(nextBody, thread, position))
  const onSaveDraft = (nextBody: string, position?: Position) => flushBeforeSubmit(() => props.onSaveDraft(nextBody, position))
  return <div className={styles.composer}><ReviewComposer {...props} disabled={props.disabled || submitting} onChange={change} onDetachedAttachment={(markdown) => { appendComposerBuffer(props.bufferKey, markdown) }} onSaveDraft={onSaveDraft} onSubmitComment={onSubmitComment} pending={props.pending || submitting} value={body} />{body ? <Button className={place.alignEnd} disabled={props.disabled || props.pending || submitting} onClick={discardInput} tone="muted">{t('mergeRequest.composer.discard')}</Button> : null}{persistenceLabel ? <span className={`${text.caption} ${text.muted}`}>{persistenceLabel}</span> : null}{onSetReviewers && mentionedNames.length ? <Alert action={<Row gap={4}>{onAddReviewers && mentionedParticipants.length ? <Button kind="neutral" disabled={props.disabled || props.pending} onClick={() => onAddReviewers(mentionedParticipants)}>{t('mergeRequest.composer.addMentionedReviewers', { count: mentionedParticipants.length, name: `@${mentionedParticipants[0].username}` })}</Button> : null}<Button kind="neutral" onClick={onSetReviewers}>{mentionedParticipants.length ? t('mergeRequest.composer.chooseReviewers') : t('mergeRequest.composer.setReviewers')}</Button></Row>} tone="info">{t('mergeRequest.composer.noReviewers')}</Alert> : null}{error ? <Alert tone="warning">{error}</Alert> : null}{flushError ? <Alert tone="warning">{flushError}</Alert> : null}</div>
}


const noUsers: GitLabUser[] = []

/** The title, state and people lines of the header, memoized: they change with the MR, not with what the reader does below. */
/**
 * The tab strip moves to a clicked tab at once, rendering only itself; the MR screen
 * follows in a transition, which a later click interrupts.
 */
interface HeaderBarProps {
  actionsRef: Ref<MergeRequestActionsHandle | null>
  approvalChecking: boolean
  approvalDisabled: boolean
  approvalError: string | null
  approvalWriting: 'approve' | 'unapprove' | null
  backLabel: string
  confirm: ComponentProps<typeof ConfirmScope>['confirm']
  isReviewer: boolean
  mergePrimary: boolean
  mergeRequest: MergeRequest
  myApproved: boolean
  notification: ComponentProps<typeof MarkNotificationReadButton>['todo'] | undefined
  notificationCount: number
  onBack?: () => void
  onCopyLink: () => void
  onOpenInGitLab: () => void
  onOpenMerge: () => void
  onOpenProject?: () => void
  onRefresh: () => void
  onRefreshCurrent: ComponentProps<typeof MergeRequestActions>['onRefresh']
  onRetryApprovals: () => void
  onRun: ComponentProps<typeof MergeRequestActions>['onRun']
  onToggleApproval: () => void
  onTogglePin: () => void
  peopleDisabled: boolean
  pinned: boolean
  refreshing: boolean
  retryingApprovals: boolean
  savedAt: string | null
  sessionId: string | null
}

// The header's first row. MergeRequestDetail renders about ten times as a tab opens, and this row, with its tooltips and
// buttons, rendered with it each time (1,870 renders when Changes opened, in the render audit of 2026-12-11). Its
// handlers are made anew in each of those renders; here they get one identity each, so that HeaderRow, memoized,
// renders only when what it shows changes.
function HeaderBar(props: HeaderBarProps) {
  const onCopyLink = useStableCallback(props.onCopyLink)
  const onOpenInGitLab = useStableCallback(props.onOpenInGitLab)
  const onRefresh = useStableCallback(props.onRefresh)
  const onRetryApprovals = useStableCallback(props.onRetryApprovals)
  const onToggleApproval = useStableCallback(props.onToggleApproval)
  const onTogglePin = useStableCallback(props.onTogglePin)
  return <HeaderRow {...props} onCopyLink={onCopyLink} onOpenInGitLab={onOpenInGitLab} onRefresh={onRefresh} onRetryApprovals={onRetryApprovals} onToggleApproval={onToggleApproval} onTogglePin={onTogglePin} />
}

const HeaderRow = memo(function HeaderRow({ actionsRef, approvalChecking, approvalDisabled, approvalError, approvalWriting, backLabel, confirm, isReviewer, mergePrimary, mergeRequest, myApproved, notification, notificationCount, onBack, onCopyLink, onOpenInGitLab, onOpenMerge, onOpenProject, onRefresh, onRefreshCurrent, onRetryApprovals, onRun, onToggleApproval, onTogglePin, peopleDisabled, pinned, refreshing, retryingApprovals, savedAt, sessionId }: HeaderBarProps) {
  const t = useT()
  return (
    <Bar className={styles.topBar} gap={4}>
      {onBack ? <IconButton label={backLabel} onClick={onBack} tooltip={`${backLabel} (Esc)`}><ArrowBackRoundedIcon /></IconButton> : null}
      {/* Left: where this MR is and the icon tools for this page. Right: labelled actions. */}
      <Row className={styles.place} gap={4}>
        <div className={styles.project}><Tooltip content={mergeRequest.projectPath || t('mergeRequest.common.projectFallback', { id: mergeRequest.projectId })}><TextLink onClick={onOpenProject} tone="inherit" truncate>{mergeRequest.projectPath || t('mergeRequest.common.projectFallback', { id: mergeRequest.projectId })}</TextLink></Tooltip></div>
        <p className={`${text.body2} ${text.muted} ${styles.noShrink}`}>!{mergeRequest.iid}</p>
        <IconButton label={t('mergeRequest.detail.copyLink')} onClick={onCopyLink} tooltip><LinkRoundedIcon /></IconButton>
        <IconButton label={t('mergeRequest.common.openInGitLab')} onClick={onOpenInGitLab} tooltip><LaunchRoundedIcon /></IconButton>
        <IconButton label={pinned ? t('mergeRequest.common.unpin') : t('mergeRequest.common.pin')} tone={pinned ? 'primary' : undefined} onClick={onTogglePin} tooltip>{pinned ? <PushPinIcon /> : <PushPinOutlinedIcon />}</IconButton>
        <Tooltip content={refreshing ? t('mergeRequest.common.refreshing') : t('mergeRequest.detail.refreshTooltip')}><span><IconButton label={t('mergeRequest.detail.refresh')} disabled={refreshing} onClick={onRefresh}><RefreshRoundedIcon /></IconButton></span></Tooltip>
        {savedAt !== null ? <Tooltip content={t('mergeRequest.detail.staleTooltip')}><span className={`${text.caption} ${text.muted} ${text.truncate} ${styles.savedAt}`}>{t('mergeRequest.common.savedAt', { time: savedAt })}</span></Tooltip> : null}
      </Row>
      <Row className={styles.noShrink} gap={8}>
        {sessionId && notification ? <Tooltip content={notificationCount > 1 ? t('mergeRequest.detail.markOneRead', { count: notificationCount }) : t('mergeRequest.detail.markRead')}><span><MarkNotificationReadButton sessionId={sessionId} todo={notification} /></span></Tooltip> : null}
        {mergeRequest.state !== 'opened' ? null : approvalError !== null && !approvalWriting ? <Tooltip content={t('mergeRequest.approval.loadFailed', { error: approvalError })}><span><Button disabled={retryingApprovals} onClick={onRetryApprovals} icon={<RefreshRoundedIcon />} kind="secondary">{retryingApprovals ? t('mergeRequest.approval.retrying') : t('mergeRequest.approval.retry')}</Button></span></Tooltip>
          : <Button disabled={approvalDisabled} onClick={onToggleApproval} icon={myApproved ? <UndoRoundedIcon /> : <CheckRoundedIcon />} kind={myApproved || mergePrimary ? 'secondary' : 'primary'}>{approvalWriting === 'approve' ? t('mergeRequest.approval.approving') : approvalWriting === 'unapprove' ? t('mergeRequest.approval.revoking') : approvalChecking ? t('mergeRequest.common.checking') : myApproved ? t('mergeRequest.approval.revoke') : t('mergeRequest.approval.approve')}</Button>}
        <ConfirmScope confirm={confirm}><MergeRequestActions disabled={peopleDisabled} isReviewer={isReviewer} mergePrimary={mergePrimary} mergeRequest={mergeRequest} onOpenMerge={onOpenMerge} onRefresh={onRefreshCurrent} onRun={onRun} ref={actionsRef} /></ConfirmScope>
      </Row>
    </Bar>
  )
})

interface TabBarProps { activeTab: ReviewTab; descriptionOpen: boolean; onSelectTab: (tab: ReviewTab) => void; onStepUnresolved: (direction: 1 | -1) => void; onToggleDescription: () => void; selectedTab: ReviewTab; unresolvedCount: number }

// The tab row, held still in the same way as HeaderBar.
function TabBar(props: TabBarProps) {
  const onSelectTab = useStableCallback(props.onSelectTab)
  const onStepUnresolved = useStableCallback(props.onStepUnresolved)
  const onToggleDescription = useStableCallback(props.onToggleDescription)
  return <TabRow {...props} onSelectTab={onSelectTab} onStepUnresolved={onStepUnresolved} onToggleDescription={onToggleDescription} />
}

const TabRow = memo(function TabRow({ activeTab, descriptionOpen, onSelectTab, onStepUnresolved, onToggleDescription, selectedTab, unresolvedCount }: TabBarProps) {
  const t = useT()
  return (
    <Bar className={styles.tabBar}>
      <ReviewTabStrip label={t('mergeRequest.detail.tabs')} onChange={onSelectTab} value={selectedTab}>
        <Tab label={t('mergeRequest.detail.tabOverview')} value="overview" />
        <Tab label={<Row gap={8}><span>{t('mergeRequest.detail.tabDiscussion')}</span>{unresolvedCount > 0 ? <Tag aria-label={t('mergeRequest.detail.unresolvedCount', { count: unresolvedCount })} tone="warning" label={unresolvedCount} /> : null}</Row>} value="discussion" />
        <Tab label={t('mergeRequest.detail.tabChanges')} value="changes" />
        <Tab label={t('mergeRequest.detail.tabPipelines')} value="pipelines" />
      </ReviewTabStrip>
      {activeTab === 'discussion' ? <Tooltip describes content={descriptionOpen ? t('mergeRequest.detail.hideDescription') : t('mergeRequest.detail.showDescription')}><Button aria-keyshortcuts="D" kind="neutral" pressed={descriptionOpen} className={`${place.noShrink} ${place.pushEnd}`} onClick={onToggleDescription} icon={<DescriptionOutlinedIcon />}>{t('mergeRequest.overview.description')}</Button></Tooltip> : null}
      {activeTab !== 'overview' && activeTab !== 'pipelines' && unresolvedCount > 0 ? <div className={activeTab === 'discussion' ? `${styles.stepper} ${styles.afterDescription}` : styles.stepper}><UnresolvedThreadStepper count={unresolvedCount} onStep={onStepUnresolved} /></div> : null}
    </Bar>
  )
})

type MergePanelProps = ComponentProps<typeof MergePanel>

interface HeldOverviewTabProps {
  approvalsError: Error | null
  approvalsLoading: boolean
  approvedBy: GitLabUser[]
  canApprove: boolean
  currentUserId: string
  description: string
  descriptionEdit: { body: string; expected: string } | null
  editDisabled: boolean
  mergeDisabled: boolean
  mergeFocusRequested: boolean
  mergePanelKey: string
  mergeRequest: MergeRequest
  mrAwards: AwardEmoji[] | null
  mrAwardsError: Error | null
  mrAwardsLoading: boolean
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
  reactionsDisabled: boolean
}

// The Overview tab, held still: MergeRequestDetail renders several times as an MR opens, and made the tab's handlers, its
// merge panel and its reactions anew each time, so the tab rendered with it (about 1,200 renders when an MR opened, in
// the render audit of 2026-12-11). Here they keep their identity until what they show changes.
function HeldOverviewTab({ approvalsError, approvalsLoading, approvedBy, canApprove, currentUserId, description, descriptionEdit, editDisabled, mergeDisabled, mergeFocusRequested, mergePanelKey, mergeRequest, mrAwards, mrAwardsError, mrAwardsLoading, reactionsDisabled, ...handlers }: HeldOverviewTabProps) {
  const t = useT()
  const onCancelAutoMerge = useStableCallback(handlers.onCancelAutoMerge)
  const onCancelEdit = useStableCallback(handlers.onCancelEdit)
  const onChangeEdit = useStableCallback(handlers.onChangeEdit)
  const onMerge = useStableCallback(handlers.onMerge)
  const onRerequestReview = useStableCallback(handlers.onRerequestReview)
  const onResolveMerge = useStableCallback(handlers.onResolveMerge)
  const onSaveEdit = useStableCallback(handlers.onSaveEdit)
  const onStartEdit = useStableCallback(handlers.onStartEdit)
  const onToggleReaction = useStableCallback(handlers.onToggleReaction)
  const onUploadAttachment = useStableCallback(handlers.onUploadAttachment)
  const { onMergeFocused } = handlers
  const mergePanel = useMemo(() => mergeRequest.state === 'opened'
    ? <MergePanel canApprove={canApprove} disabled={mergeDisabled} focusRequested={mergeFocusRequested} key={mergePanelKey} mergeRequest={mergeRequest} onCancelAutoMerge={onCancelAutoMerge} onFocused={onMergeFocused} onMerge={onMerge} onResolve={onResolveMerge} />
    : null, [canApprove, mergeDisabled, mergeFocusRequested, mergePanelKey, mergeRequest, onCancelAutoMerge, onMerge, onMergeFocused, onResolveMerge])
  const reactions = useMemo(() => (
    <div className={styles.reactions}>
      <ReactionBar awards={mrAwards ?? noAwards} currentUserId={currentUserId} disabled={reactionsDisabled} label={t('mergeRequest.reactions.mrLabel')} onToggle={onToggleReaction} />
      {mrAwardsLoading ? <span className={`${text.caption} ${text.muted}`} role="status">{t('mergeRequest.reactions.loading')}</span> : null}
      {mrAwardsError ? <span className={`${text.caption} ${mrAwards ? text.muted : text.error}`}>{mrAwards ? t('mergeRequest.reactions.refreshFailed', { error: mrAwardsError.message }) : t('mergeRequest.reactions.loadFailed', { error: mrAwardsError.message })}</span> : null}
    </div>
  ), [currentUserId, mrAwards, mrAwardsError, mrAwardsLoading, onToggleReaction, reactionsDisabled, t])
  return <OverviewTab approvedBy={approvedBy} approvalsError={approvalsError} approvalsLoading={approvalsLoading} description={description} descriptionEdit={descriptionEdit} editDisabled={editDisabled} mergePanel={mergePanel} mergeRequest={mergeRequest} onCancelEdit={onCancelEdit} onChangeEdit={onChangeEdit} onRerequestReview={onRerequestReview} onSaveEdit={onSaveEdit} onStartEdit={onStartEdit} onUploadAttachment={onUploadAttachment} reactions={reactions} />
}

const noAwards: AwardEmoji[] = []

function ReviewTabStrip({ children, label, onChange, value }: { children: ReactNode; label: string; onChange: (tab: ReviewTab) => void; value: ReviewTab }) {
  const [shown, setShown] = useOptimistic(value)
  return <Tabs label={label} onValueChange={(next: ReviewTab) => startTransition(() => { setShown(next); onChange(next) })} value={shown}>{children}</Tabs>
}

const MergeRequestSummary = memo(function MergeRequestSummary({ approvedBy, mergeRequest, myApproved, onCopyHeadSha, onEditPeople, onOpenMerge, peopleDisabled }: { approvedBy: GitLabUser[]; mergeRequest: MergeRequest; myApproved: boolean; onCopyHeadSha: (sha: string) => Promise<void>; onEditPeople: (field: 'assignees' | 'reviewers') => void; onOpenMerge: () => void; peopleDisabled: boolean }) {
  const t = useT()
  return <>
    <Row align="top" className={styles.titleRow} gap={8}>
      <Tooltip delay="slow" content={mergeRequest.title}><h1 className={`${text.h1} ${text.clamp2} ${styles.title}`}>{mergeRequest.title}</h1></Tooltip>
    </Row>
    <Row className={styles.summary}>
      <Tag icon={<MergeRequestStateGlyph state={mergeRequest.state} />} label={formatMergeRequestState(mergeRequest.state)} tone={mergeRequestStateTone(mergeRequest.state)} />
      {mergeRequest.draft ? <Tag icon={<EditNoteRoundedIcon />} label={t('mergeRequest.summary.draft')} /> : null}
      <span className={`${text.caption} ${text.muted}`}><span className={styles.author}><GitLabUserLink user={mergeRequest.author} /></span></span>
      <RelativeTime prefix={t('mergeRequest.common.updated')} value={mergeRequest.updatedAt} />
      <Tooltip content={`${mergeRequest.sourceBranch} → ${mergeRequest.targetBranch}`}><span className={`${text.caption} ${text.muted} ${text.code} ${text.truncate} ${styles.branches}`}>{mergeRequest.sourceBranch} → {mergeRequest.targetBranch}</span></Tooltip>
      {mergeRequest.headSha ? <Tooltip describes content={t('mergeRequest.summary.copyHeadSha')}><Tag icon={<ContentCopyRoundedIcon />} label={shortSha(mergeRequest.headSha)} mono onClick={() => void onCopyHeadSha(mergeRequest.headSha ?? '')} /></Tooltip> : null}
      {mergeRequest.pipeline ? <PipelineStatus status={mergeRequest.pipeline.status} /> : null}
      {approvedBy.length ? <StateIcon count={approvedBy.length} icon={myApproved ? <ThumbUpRoundedIcon fontSize="inherit" /> : <ThumbUpOutlinedIcon fontSize="inherit" />} label={t('mergeRequest.common.approvedBy', { count: approvedBy.length, names: formatNames(approvedBy.map((user) => user.name)) })} tone="success" /> : null}
      <MergeStatusText mergeRequest={mergeRequest} onOpen={onOpenMerge} />
    </Row>
    <Row className={styles.people}>
      {([['assignees', 'mergeRequest.people.assigneesList'], ['reviewers', 'mergeRequest.people.reviewersList']] as const).map(([field, label]) => (
        // The label, the names and the pencil are one quiet button, so the edit action reads as part of the line.
        <Tooltip key={field} content={field === 'assignees' ? t('mergeRequest.summary.changeAssignees') : t('mergeRequest.summary.changeReviewers')}><span><Button aria-label={t(field === 'assignees' ? 'mergeRequest.summary.editAssignees' : 'mergeRequest.summary.editReviewers', { names: mergeRequest[field]?.length ? formatNames(mergeRequest[field].map((user) => user.name)) : t('mergeRequest.common.none') })} disabled={peopleDisabled} endIcon={<EditOutlinedIcon />} onClick={() => onEditPeople(field)} kind="quiet">{t(label, { names: mergeRequest[field]?.length ? formatNames(mergeRequest[field].map((user) => user.name)) : t('mergeRequest.common.none') })}</Button></span></Tooltip>
      ))}
    </Row>
  </>
})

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

/** Whether a GitLab query of the session reads the MR (its details, discussions, approvals...). */
function isQueryOfMergeRequest(queryKey: readonly unknown[], sessionId: string, projectId: string, iid: string): boolean {
  if (queryKey[0] !== 'gitlab' || queryKey[1] !== sessionId || typeof queryKey[2] !== 'string' || !queryKey[2]) return false
  const query = JSON.parse(queryKey[2]) as { projectId?: unknown; iid?: unknown }
  return query.projectId === projectId && query.iid === iid
}

function compareNotesByTime(left: Note, right: Note): number {
  const leftTime = Date.parse(left.createdAt)
  const rightTime = Date.parse(right.createdAt)
  return (Number.isNaN(leftTime) ? Number.NEGATIVE_INFINITY : leftTime) - (Number.isNaN(rightTime) ? Number.NEGATIVE_INFINITY : rightTime) || left.id.localeCompare(right.id)
}

/** The lowercased usernames the text mentions. */
function mentionedUsernames(text: string): string[] {
  return findMentionRanges(text).map((range) => range.username.toLocaleLowerCase())
}

/** The MR's people for mention candidates: author, reviewers, assignees, then the latest commenters; not the current user. */
function mergeRequestParticipants(mergeRequest: MergeRequest | null, notes: Note[], currentUserId: string | undefined): GitLabUser[] {
  const commenters = [...notes].sort(compareNotesByTime).reverse().map((note) => note.author)
  const people = mergeRequest ? [mergeRequest.author, ...(mergeRequest.reviewers ?? []), ...(mergeRequest.assignees ?? []), ...commenters] : commenters
  const byId = new Map<string, GitLabUser>()
  for (const user of people) if (user.id !== currentUserId && !byId.has(user.id)) byId.set(user.id, user)
  return [...byId.values()]
}

/** Names the write whose result is unknown, for the notice that stops resending. */
function actionLabel(action: GitLabAction | null): string {
  switch (action?.kind) {
    case 'comment': return translate('mergeRequest.writeAction.comment')
    case 'reply': return translate('mergeRequest.writeAction.reply')
    case 'editNote': return translate('mergeRequest.writeAction.editNote')
    case 'deleteNote': return translate('mergeRequest.writeAction.deleteNote')
    case 'resolve': return translate('mergeRequest.writeAction.resolve')
    case 'saveDraft': return translate('mergeRequest.writeAction.saveDraft')
    case 'editDraft': return translate('mergeRequest.writeAction.editDraft')
    case 'deleteDraft': return translate('mergeRequest.writeAction.deleteDraft')
    case 'publishDraft': return translate('mergeRequest.writeAction.publishDraft')
    case 'approve': return translate('mergeRequest.writeAction.approve')
    case 'unapprove': return translate('mergeRequest.writeAction.unapprove')
    case 'setAssignees': return translate('mergeRequest.writeAction.setAssignees')
    case 'setReviewers': return translate('mergeRequest.writeAction.setReviewers')
    case 'setDescription': return translate('mergeRequest.writeAction.setDescription')
    case 'merge': return action.autoMerge ? translate('mergeRequest.writeAction.setAutoMerge') : translate('mergeRequest.writeAction.merge')
    case 'cancelAutoMerge': return translate('mergeRequest.writeAction.cancelAutoMerge')
    case 'rebase': return translate('mergeRequest.writeAction.rebase')
    case 'setState': return action.stateEvent === 'close' ? translate('mergeRequest.writeAction.close') : translate('mergeRequest.writeAction.reopen')
    case 'setTitle': return translate('mergeRequest.writeAction.setTitle')
    case 'setLabels': return translate('mergeRequest.writeAction.setLabels')
    case 'setMilestone': return translate('mergeRequest.writeAction.setMilestone')
    case 'requestChanges': return translate('mergeRequest.writeAction.requestChanges')
    case 'rerequestReview': return translate('mergeRequest.writeAction.rerequestReview')
    case 'uploadAttachment': return translate('mergeRequest.writeAction.uploadAttachment')
    case 'addAward': return translate('mergeRequest.writeAction.addAward')
    case 'removeAward': return translate('mergeRequest.writeAction.removeAward')
    case 'markTodoDone': return translate('mergeRequest.writeAction.markTodoDone')
    case 'retryJob': return translate('mergeRequest.writeAction.retryJob')
    case 'cancelJob': return translate('mergeRequest.writeAction.cancelJob')
    case 'playJob': return translate('mergeRequest.writeAction.playJob')
    case 'retryPipeline': return translate('mergeRequest.writeAction.retryPipeline')
    case 'cancelPipeline': return translate('mergeRequest.writeAction.cancelPipeline')
    case 'applySuggestions': return translate('mergeRequest.writeAction.applySuggestions')
    default: return translate('mergeRequest.writeAction.unknown')
  }
}

function isInvolved(mergeRequest: MergeRequest, userId: string): boolean {
  return mergeRequest.author.id === userId || Boolean(mergeRequest.assignees?.some((user) => user.id === userId) || mergeRequest.reviewers?.some((user) => user.id === userId))
}

/** Threads placed by line (`n:12`, `o:4`), in the order of their line numbers. */
function sortByLine(byLine: Map<string, Discussion[]>): Discussion[] {
  return [...byLine.entries()].sort(([left], [right]) => Number(left.slice(2)) - Number(right.slice(2))).flatMap(([, threads]) => threads)
}

