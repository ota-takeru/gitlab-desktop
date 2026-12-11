import DeleteOutlineRoundedIcon from '../../ui/icons/DeleteOutlineRounded'
import EditOutlinedIcon from '../../ui/icons/EditOutlined'
import ExpandLessRoundedIcon from '../../ui/icons/ExpandLessRounded'
import ForumOutlinedIcon from '../../ui/icons/ForumOutlined'
import InsertDriveFileOutlinedIcon from '../../ui/icons/InsertDriveFileOutlined'
import ReplyRoundedIcon from '../../ui/icons/ReplyRounded'
import UnfoldMoreRoundedIcon from '../../ui/icons/UnfoldMoreRounded'
import Box from '@mui/material/Box'
import { Button } from '../../ui/Button'
import { TextLink } from '../../ui/TextLink'
import { CountBadge } from '../../ui/CountBadge'
import styles from './DiscussionList.module.css'
import { IconButton } from '../../ui/IconButton'
import Paper from '@mui/material/Paper'
import Stack from '@mui/material/Stack'
import { keyframes } from '@mui/material/styles'
import { ToggleGroup, ToggleGroupItem } from '../../ui/ToggleGroup'
import { Tooltip } from '../../ui/Tooltip'
import Typography from '@mui/material/Typography'
import { Fragment, memo, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from 'react'

import { useConfirm } from '../../components/feedbackContext'
import { edgeRow } from '../../components/edges'
import { hairline, panelFrame } from '../../components/hairline'
import { MarkdownEditor, type MarkdownEditorHandle } from '../../components/MarkdownEditor'
import { ReactionBar } from '../../components/ReactionBar'
import { RelativeTime } from '../../components/RelativeTime'
import { ResolveToggle } from '../../components/ResolveToggle'
import type { AwardEmoji, Discussion, GitLabUser, Note, Position } from '../../types/gitlab'
import { useAutoUpdateSafety } from '../shared/autoUpdateSafetyContext'
import { useStableCallback } from '../shared/useStableCallback'
import { GitLabUserAvatar } from '../shared/GitLabUserAvatar'
import { GitLabUserLink } from '../../components/GitLabUserLink'
import { firstLine } from '../../components/rows'
import { DeferredThread } from './DeferredThread'
import { anchorAt, captureAnchor, findNote, findScrollContainer, restoreAnchor, scrollToNearest, type ScrollAnchor } from './discussionScroll'
import { createThreadRevealQueue, type ThreadRevealQueue } from './threadRevealQueue'
import { CommentChangeStatus } from './CommentChangeStatus'
import { positionLabel as formatPositionLabel } from './diffLineThreads'
import { plainExcerpt } from './discussionText'
import { NoteBody, type SuggestionActions } from './SuggestionBlock'
import { useAttachmentPaste } from './useAttachmentPaste'
import { appendComposerBuffer, seedComposerBuffer, useComposerBuffer } from './useComposerBuffer'
import { useMentionSuggestions } from './useMentionSuggestions'
import { useT } from '../../i18n/useT'
import { Bar, Row } from '../../components/Row'
import { withCleanup } from '../../lib/withCleanup'

const NOTES_PER_PAGE = 50
/** Replies kept in view at the end of a long thread while the ones before them are folded. */
const LATEST_REPLIES_SHOWN = 3
/** Thread width from which a line comment's code sits beside its comments. */
const THREAD_WITH_CODE_WIDE = '@container (min-width: 960px)'

export type DiscussionFilter = 'all' | 'unresolved'

interface DiscussionListProps {
  projectId?: string
  /** The MR, so a comment's renamed or deleted file can be looked up. */
  iid?: string
  headSha?: string | null
  /** Session used to load GitLab avatars; initials are shown without it. */
  sessionId?: string | null
  currentUserId: string
  discussions: Discussion[]
  disabled?: boolean
  unreadNoteIds?: string[]
  replyDiscussionId?: string
  /** The reply editor, shown inside the thread being replied to. */
  replyComposer?: React.ReactNode
  onDelete: (note: Note) => Promise<boolean>
  onEdit: (note: Note, body: string) => Promise<boolean>
  onMarkRead?: (notes: Note[]) => void
  onOpenPosition?: (position: Position) => void
  onReply: (discussion: Discussion) => void
  onResolve: (discussion: Discussion, resolved: boolean) => Promise<boolean>
  /** Older discussions above the loaded ones (newest pages load first). */
  older?: OlderDiscussions
  /** The code a line comment refers to, shown beside the thread's comments. */
  renderCodeContext?: (position: Position) => React.ReactNode
  /** The own comment being edited, when the caller keeps it (so it stays open across tab changes). */
  editingNoteId?: string | null
  onEditingNoteChange?: (noteId: string | null) => void
  /** Which threads are shown, when the caller keeps it (so the thread outline shows the same ones). */
  filter?: DiscussionFilter
  onFilterChange?: (filter: DiscussionFilter) => void
  /** Where an edit's text is kept, like new comments, so it survives leaving the tab. */
  noteEditBufferKey?: (note: Note) => string
  /** People of the MR, offered first when `@` is typed in an edit. */
  mentionParticipants?: GitLabUser[]
  /** The emoji reactions shown under each comment. */
  reactions?: NoteReactions
  /** Applying the suggestions in the comments. */
  suggestionActions?: SuggestionActions
  /** A comment a link named (`#note_<id>`), shown once loaded; older pages load until it is. */
  focusNoteId?: string
  /** A thread read on its own, older than the others; the older pages between are loaded below it. */
  detachedDiscussionId?: string
  /** The named comment was shown, or is not among the comments. */
  onFocusNoteDone?: () => void
  /** Uploads a file pasted into an edit and returns its Markdown. */
  onUploadAttachment?: (file: File) => Promise<string | null>
  /** The discussion has loaded and been placed at its opening position. */
  settled?: boolean
  /**
   * A long discussion mounts the threads away from its opening position after it, between frames.
   * Not for one reopened at a saved place: that is a distance, which needs the threads above at their heights.
   */
  deferOffscreen?: boolean
  /** The comment the discussion opens at: its thread and those around it mount first. */
  openingNoteId?: string | null
  /** What the discussion was placed at, kept still while the threads around it mount, until the reader moves. */
  openingRef?: React.RefObject<HTMLElement | null>
}

/** Up to this many new threads are mounted together, as the wait for them is short. */
const THREADS_AT_ONCE = 12
/** Mounted with the thread the discussion opens at, on each side, to fill the view. */
const THREADS_AROUND_START = 4
const THREAD_HEADER_HEIGHT = 37
const ESTIMATED_NOTE_HEIGHT = 110
const noThreads: ReadonlySet<string> = new Set()

export interface NoteReactions {
  /** Each comment's reactions; an entry keeps its identity while unchanged, so the other comments do not render again. */
  awardsByNote: ReadonlyMap<string, readonly AwardEmoji[]>
  /** When each comment's body was last edited (null if never), read with the reactions: GitLab's REST updated_at also moves on a reaction or a resolve. */
  editedAtByNote?: ReadonlyMap<string, string | null>
  disabled: boolean
  /** Keeps one identity, like the other callbacks, so that the comments stay memoized. */
  onToggle: (note: Note, name: string, add: boolean) => Promise<boolean> | void
}

export interface OlderDiscussions {
  hasOlder: boolean
  loading: boolean
  limitReached: boolean
  error: string | null
  /** A loaded page is being read, so a linked comment not found yet may still arrive. */
  reading?: boolean
  onLoad: () => void
  onRetry: () => void
}

/** Start loading older threads when the reader scrolls within this distance of the top. */
const LOAD_OLDER_THRESHOLD = 600

// Memoized: MergeRequestDetail renders often, and the list rendered with it, every thread included (3,278 renders when
// the Discussion tab showed again, in the render audit of 2026-12-11). DiscussionTab holds its props still.
export const DiscussionList = memo(function DiscussionList({ projectId, iid, headSha, sessionId, currentUserId, openingNoteId = null, openingRef, deferOffscreen = false, detachedDiscussionId, discussions, disabled = false, editingNoteId, filter: filterProp, focusNoteId, mentionParticipants, noteEditBufferKey, older, onDelete, onEdit, onEditingNoteChange, onFilterChange, onFocusNoteDone, onMarkRead, onOpenPosition, onReply, onResolve, onUploadAttachment, reactions, renderCodeContext, replyComposer, replyDiscussionId, settled = false, suggestionActions, unreadNoteIds = [] }: DiscussionListProps) {
  const t = useT()
  const [localEditingId, setLocalEditingId] = useState<string | null>(null)
  const editing = onEditingNoteChange ? editingNoteId ?? null : localEditingId
  const setEditing = onEditingNoteChange ?? setLocalEditingId
  const confirm = useConfirm()
  const [notePages, setNotePages] = useState<Record<string, number>>({})
  const [localFilter, setLocalFilter] = useState<DiscussionFilter>('all')
  const filter = onFilterChange ? filterProp ?? 'all' : localFilter
  const setFilter = onFilterChange ?? setLocalFilter
  const [collapsedThreads, setCollapsedThreads] = useState<Record<string, boolean>>({})
  const [expandedReplies, setExpandedReplies] = useState<Record<string, boolean>>({})
  const [pendingJumpNoteId, setPendingJumpNoteId] = useState<string | null>(null)
  // The comment a jump landed on, lit for a moment so the reader sees which one it is.
  const [flash, setFlash] = useState<{ noteId: string; at: number } | null>(null)
  const listRef = useRef<HTMLDivElement | null>(null)
  const restoreScrollRef = useRef<{ element: HTMLElement; top: number; left: number } | null>(null)
  const anchorRef = useRef<ScrollAnchor | null>(null)
  const holdingOpeningRef = useRef(false)
  const olderRef = useRef(older)
  const { setUnsafe } = useAutoUpdateSafety('note-edit')
  // The comments are memoized; the callbacks they get keep one identity and run the caller's latest ones.
  const deleteNote = useStableCallback((note: Note) => onDelete(note))
  const editNote = useStableCallback((note: Note, body: string) => onEdit(note, body))
  const toggleReaction = useStableCallback((note: Note, name: string, add: boolean) => reactions?.onToggle(note, name, add))
  const uploadAttachment = useStableCallback((file: File) => onUploadAttachment?.(file) ?? Promise.resolve(null))
  const applySuggestions = useStableCallback((suggestionIds: string[], commitMessage?: string) => suggestionActions?.onApply(suggestionIds, commitMessage) ?? Promise.resolve(false))
  const openSuggestionInGitLab = useStableCallback(() => suggestionActions?.onOpenInGitLab?.())
  const hasSuggestionActions = Boolean(suggestionActions)
  const canOpenInGitLab = Boolean(suggestionActions?.onOpenInGitLab)
  const { currentUserId: suggestionUserId, disabled: suggestionsDisabled, headSha: suggestionHeadSha } = suggestionActions ?? {}
  const noteSuggestionActions = useMemo<SuggestionActions | undefined>(() => hasSuggestionActions ? {
    currentUserId: suggestionUserId ?? '',
    disabled: suggestionsDisabled ?? true,
    headSha: suggestionHeadSha,
    onApply: applySuggestions,
    onOpenInGitLab: canOpenInGitLab ? openSuggestionInGitLab : undefined,
  } : undefined, [applySuggestions, canOpenInGitLab, hasSuggestionActions, openSuggestionInGitLab, suggestionHeadSha, suggestionUserId, suggestionsDisabled])
  const commentDiscussions = useMemo(() => discussions
    .map((discussion) => ({ discussion, notes: discussion.notes.filter((note) => !note.system) }))
    .filter(({ notes }) => notes.length > 0), [discussions])
  const unresolvedDiscussions = useMemo(() => commentDiscussions.filter(({ notes }) => !isResolved(notes)), [commentDiscussions])
  const filteredDiscussions = useMemo(() => filter === 'unresolved' ? unresolvedDiscussions : commentDiscussions, [commentDiscussions, filter, unresolvedDiscussions])
  const visibleDiscussions = filteredDiscussions
  const paginationDisabled = Boolean(editing || replyDiscussionId)
  const unreadIds = useMemo(() => new Set(unreadNoteIds), [unreadNoteIds])
  const loadedCommentNotes = useMemo(() => commentDiscussions.flatMap(({ discussion, notes }) => notes.map((note) => ({ discussion, note }))), [commentDiscussions])
  const latestNote = useMemo(() => [...loadedCommentNotes].sort((left, right) => compareNotesChronologically(left.note, right.note)).at(-1), [loadedCommentNotes])
  const unreadNotes = useMemo(() => loadedCommentNotes.filter(({ note }) => unreadIds.has(note.id)), [loadedCommentNotes, unreadIds])
  const earliestUnreadNote = useMemo(() => [...unreadNotes].sort((left, right) => compareNotesChronologically(left.note, right.note))[0], [unreadNotes])

  // A thread is folded when first shown resolved, and again whenever it turns resolved, here or elsewhere.
  const unseenThreads = commentDiscussions.filter(({ discussion }) => !(discussion.id in collapsedThreads))
  if (unseenThreads.length) setCollapsedThreads((current) => ({ ...Object.fromEntries(unseenThreads.map(({ discussion, notes }) => [discussion.id, isResolved(notes)])), ...current }))
  const [shownResolved, setShownResolved] = useState<Record<string, boolean>>({})
  const resolvedChanges = commentDiscussions.filter(({ discussion, notes }) => shownResolved[discussion.id] !== isResolved(notes))
  if (resolvedChanges.length) {
    const newlyResolved = resolvedChanges.filter(({ discussion, notes }) => shownResolved[discussion.id] === false && isResolved(notes))
    setShownResolved((current) => ({ ...current, ...Object.fromEntries(resolvedChanges.map(({ discussion, notes }) => [discussion.id, isResolved(notes)])) }))
    if (newlyResolved.length) setCollapsedThreads((current) => ({ ...current, ...Object.fromEntries(newlyResolved.map(({ discussion }) => [discussion.id, true])) }))
  }
  const [revealQueue] = useState(createThreadRevealQueue)
  const [waitingThreads, setWaitingThreads] = useState(noThreads)
  if (deferOffscreen && unseenThreads.length > THREADS_AT_ONCE && typeof IntersectionObserver !== 'undefined') {
    // The last thread too: the discussion opens there when the opening comment is folded away.
    const starts = [commentDiscussions.findIndex(({ notes }) => notes.some((note) => note.id === openingNoteId)), commentDiscussions.length - 1].filter((start) => start >= 0)
    const around = new Set(starts.flatMap((start) => commentDiscussions.slice(Math.max(0, start - THREADS_AROUND_START), start + THREADS_AROUND_START + 1)).map(({ discussion }) => discussion.id))
    setWaitingThreads((current) => new Set([...current, ...unseenThreads.map(({ discussion }) => discussion.id).filter((id) => !around.has(id))]))
  }
  useEffect(() => {
    setUnsafe(Boolean(editing))
  }, [editing, setUnsafe])

  useEffect(() => {
    olderRef.current = older
  }, [older])

  // Threads out of view skip styling and layout only after the opening position is set, every thread has mounted and a
  // frame has recorded every thread's height, which a skipped one keeps; showing a long discussion again then lays out
  // only what is in view, and a saved position (a distance) still fits when the tab is built again.
  useEffect(() => {
    if (!settled) return
    let frame = 0
    revealQueue.start(() => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => { frame = requestAnimationFrame(() => listRef.current?.setAttribute('data-skip-offscreen', 'true')) })
    })
    return () => cancelAnimationFrame(frame)
  }, [revealQueue, settled])

  // Threads mounting and code arriving around where the discussion opens would otherwise push it out of view,
  // as what is kept still is the thread at the top edge.
  const holdOpening = useEffectEvent(() => {
    const host = findScrollContainer(listRef.current)
    const opening = openingRef?.current
    if (!host || !opening || !waitingThreads.size) return
    const anchor = anchorAt(host, opening)
    if (!anchor) return
    holdingOpeningRef.current = true
    anchorRef.current = anchor
  })
  useEffect(() => {
    if (settled) holdOpening()
  }, [settled])

  // Track the thread at the top of the view so content inserted above it
  // (older pages, refreshed threads) never moves what the reader is looking at.
  // Older pages load automatically only after the reader scrolls by themself.
  useEffect(() => {
    const host = findScrollContainer(listRef.current)
    const root = listRef.current
    if (!host || !root) return
    let userIntent = false
    let frame = 0
    const release = () => { holdingOpeningRef.current = false }
    const markIntent = () => { userIntent = true; release() }
    const onScroll = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        // Taken again here, what is held would be measured after a thread above it has grown, before it is put back.
        if (!holdingOpeningRef.current) anchorRef.current = captureAnchor(host, root)
        const current = olderRef.current
        if (userIntent && current?.hasOlder && !current.loading && !current.error && host.scrollTop < LOAD_OLDER_THRESHOLD) current.onLoad()
      })
    }
    host.addEventListener('scroll', onScroll, { passive: true })
    host.addEventListener('wheel', markIntent, { passive: true })
    host.addEventListener('touchstart', markIntent, { passive: true })
    host.addEventListener('pointerdown', markIntent)
    host.addEventListener('keydown', markIntent)
    // N / P, the outline and jumps move to a comment by focusing it.
    root.addEventListener('focusin', release)
    // Content that changes size by itself (an image loading, a code context arriving) is kept from moving the reading position too.
    const resizes = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => { if (anchorRef.current) restoreAnchor(host, root, anchorRef.current) })
    resizes?.observe(root)
    return () => {
      resizes?.disconnect()
      cancelAnimationFrame(frame)
      host.removeEventListener('scroll', onScroll)
      host.removeEventListener('wheel', markIntent)
      host.removeEventListener('touchstart', markIntent)
      host.removeEventListener('pointerdown', markIntent)
      host.removeEventListener('keydown', markIntent)
      root.removeEventListener('focusin', release)
    }
  }, [])

  useLayoutEffect(() => {
    // Finding the scroll container reads styles, which makes the browser restyle the threads just mounted in the middle
    // of the commit. A commit with no jump, no position to restore and nothing held has no use for it.
    if (!pendingJumpNoteId && !restoreScrollRef.current && !anchorRef.current) return
    const host = findScrollContainer(listRef.current)
    if (pendingJumpNoteId) {
      const target = listRef.current ? findNote(listRef.current, pendingJumpNoteId) : null
      if (target) {
        target.focus({ preventScroll: true })
        if (host) scrollToNearest(host, target)
        else target.scrollIntoView?.({ behavior: 'auto', block: 'nearest' })
        // The view moved without a scroll event yet; the next run must keep this position, not the one before the jump.
        // The comment jumped to is held where it landed, as the opening comment is: threads mounting and code arriving
        // above it would otherwise push it out of view, as what is kept still is the thread at the top edge.
        const held = host ? anchorAt(host, target) : null
        if (held) {
          anchorRef.current = held
          holdingOpeningRef.current = true
        } else if (host && listRef.current) anchorRef.current = captureAnchor(host, listRef.current)
        setPendingJumpNoteId(null)
        setFlash({ noteId: pendingJumpNoteId, at: Date.now() })
        restoreScrollRef.current = null
        return
      }
    }
    const restore = restoreScrollRef.current
    if (restore) {
      restore.element.scrollTop = restore.top
      restore.element.scrollLeft = restore.left
      restoreScrollRef.current = null
      if (host && listRef.current) anchorRef.current = captureAnchor(host, listRef.current)
      return
    }
    const anchor = anchorRef.current
    if (host && listRef.current && anchor) restoreAnchor(host, listRef.current, anchor)
  }, [collapsedThreads, expandedReplies, filter, notePages, pendingJumpNoteId, visibleDiscussions, older?.loading, older?.hasOlder, older?.error])

  useEffect(() => {
    if (!flash) return
    // Shown again after being hidden, a highlight that has run its time is not lit again.
    const timer = setTimeout(() => setFlash(null), Math.max(0, flash.at + FLASH_MS - Date.now()))
    return () => clearTimeout(timer)
  }, [flash])

  const updatePreservingScroll = (update: () => void): void => {
    restoreScrollRef.current = captureScrollPosition(listRef.current)
    update()
  }
  // For the memoized threads: one identity, and it runs from their clicks only.
  const preserveScroll = useStableCallback(updatePreservingScroll)

  const jumpToNote = ({ discussion, note }: { discussion: Discussion; note: Note }): void => {
    const targetIsResolved = isResolved(discussion.notes.filter((item) => !item.system))
    const targetFilter = targetIsResolved ? 'all' : filter
    const noteIndex = discussion.notes.filter((item) => !item.system).findIndex((item) => item.id === note.id)
    restoreScrollRef.current = null
    setFilter(targetFilter)
    setNotePages((current) => ({ ...current, [discussion.id]: Math.floor(Math.max(0, noteIndex) / NOTES_PER_PAGE) + 1 }))
    setCollapsedThreads((current) => ({ ...current, [discussion.id]: false }))
    setExpandedReplies((current) => ({ ...current, [discussion.id]: true }))
    setPendingJumpNoteId(note.id)
  }

  // A linked comment opens its thread at its page; a system note is not shown, so it ends the search too.
  const focusDone = useStableCallback(() => onFocusNoteDone?.())
  const focusJump = useStableCallback(jumpToNote)
  const focusDiscussion = focusNoteId ? discussions.find((discussion) => discussion.notes.some((note) => note.id === focusNoteId)) : undefined
  const canLoadOlder = Boolean(older?.hasOlder && !older.error)
  const loadingOlder = Boolean(older?.loading || older?.reading)
  useEffect(() => {
    if (!focusNoteId) return
    if (focusDiscussion) {
      const note = focusDiscussion.notes.find((item) => item.id === focusNoteId)!
      if (!note.system) focusJump({ discussion: focusDiscussion, note })
      focusDone()
    } else if (loadingOlder) {
      // Wait for the page being read, which may be one shown from the cache that lacks the comment.
    } else if (canLoadOlder) olderRef.current?.onLoad()
    else focusDone()
  }, [canLoadOlder, focusDiscussion, focusDone, focusJump, focusNoteId, loadingOlder])

  // The older pages are loaded where they belong: above the threads read, or below a thread read on its own.
  const detachedShown = visibleDiscussions.some(({ discussion }) => discussion.id === detachedDiscussionId)
  const olderRow = older && (older.hasOlder || older.loading || older.limitReached || older.error) ? (
    <Row spacing={1} sx={{ justifyContent: 'center', minHeight: 32 }}>
      {older.loading ? <Typography color="textSecondary" role="status" variant="caption">{t('review.discussion.older.loading')}</Typography>
        : older.error ? <><Typography color="error" variant="caption">{t('review.discussion.older.error', { message: older.error })}</Typography><Button onClick={older.onRetry}>{t('review.discussion.older.retry')}</Button></>
          : older.hasOlder ? <Button onClick={() => { const host = findScrollContainer(listRef.current); if (host && listRef.current) anchorRef.current = captureAnchor(host, listRef.current); older.onLoad() }} icon={<ExpandLessRoundedIcon />}>{t('review.discussion.older.load')}</Button>
            : <Typography color="textSecondary" variant="caption">{t('review.discussion.older.limit')}</Typography>}
    </Row>
  ) : null

  return (
    <Stack ref={listRef} spacing={1.5} sx={{ overflowAnchor: 'none' }}>
      <Stack direction={{ sm: 'row', xs: 'column' }} spacing={1} sx={{ alignItems: { sm: 'center' }, flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 0.5, ...edgeRow }}>
        <ToggleGroup
          disabled={paginationDisabled}
          label={t('review.discussion.filter')}
          onValueChange={(value: DiscussionFilter) => updatePreservingScroll(() => setFilter(value))}
          value={filter}
        >
          <ToggleGroupItem value="all">{t('review.discussion.filter.all')}</ToggleGroupItem>
          <ToggleGroupItem value="unresolved">{t('review.discussion.filter.unresolved')}</ToggleGroupItem>
        </ToggleGroup>
        <Row spacing={0.5} sx={{ flexWrap: 'wrap' }}>
          {latestNote ? <Button disabled={disabled || paginationDisabled} onClick={() => jumpToNote(latestNote)}>{t('review.discussion.latest')}</Button> : null}
          {earliestUnreadNote ? <Button disabled={disabled || paginationDisabled} onClick={() => jumpToNote(earliestUnreadNote)}>{t('review.discussion.unread')} <CountBadge className={styles.unreadCount} count={unreadNotes.length} label={String(unreadNotes.length)} /></Button> : null}
          {onMarkRead ? <Button disabled={disabled || unreadNotes.length === 0} onClick={() => onMarkRead(loadedCommentNotes.map(({ note }) => note))}>{t('review.discussion.markRead')}</Button> : null}
        </Row>
      </Stack>
      {detachedShown ? null : olderRow}
      {visibleDiscussions.map(({ discussion, notes }) => {
        const editingHere = editing && notes.some((note) => note.id === editing) ? editing : null
        const replying = discussion.id === replyDiscussionId && Boolean(replyComposer)
        // What the opening position, a jump or an open editor looks for in the page is there at once.
        const needed = discussion.id === detachedDiscussionId || Boolean(editingHere) || replying
          || notes.some((note) => note.id === openingNoteId || note.id === pendingJumpNoteId || note.id === focusNoteId)
        const thread = (
          <ThreadItem
            collapsedOverride={collapsedThreads[discussion.id]}
            confirm={confirm}
            currentUserId={currentUserId}
            disabled={disabled}
            discussion={discussion}
            editing={editingHere}
            expanded={Boolean(expandedReplies[discussion.id])}
            flashNoteId={flash && notes.some((note) => note.id === flash.noteId) ? flash.noteId : null}
            headSha={headSha}
            iid={iid}
            key={discussion.id}
            mentionParticipants={mentionParticipants}
            noteEditBufferKey={noteEditBufferKey}
            notes={notes}
            noteSuggestionActions={noteSuggestionActions}
            onDelete={deleteNote}
            onEdit={editNote}
            onOpenPosition={onOpenPosition}
            onReply={onReply}
            onResolve={onResolve}
            onToggleReaction={reactions ? toggleReaction : undefined}
            onUploadAttachment={onUploadAttachment ? uploadAttachment : undefined}
            paginationDisabled={paginationDisabled}
            preserveScroll={preserveScroll}
            projectId={projectId}
            reactions={reactions}
            renderCodeContext={renderCodeContext}
            replyComposer={replying ? replyComposer : null}
            replying={replying}
            requestedNotePage={notePages[discussion.id] ?? 1}
            revealQueue={revealQueue}
            sessionId={sessionId}
            setCollapsedThreads={setCollapsedThreads}
            setEditing={setEditing}
            setExpandedReplies={setExpandedReplies}
            setNotePages={setNotePages}
            setPendingJumpNoteId={setPendingJumpNoteId}
            unreadIds={unreadIds}
            wait={waitingThreads.has(discussion.id) && !needed}
          />
        )
        return discussion.id === detachedDiscussionId && olderRow ? <Fragment key={discussion.id}>{thread}{olderRow}</Fragment> : thread
      })}
      {commentDiscussions.length === 0 ? <Paper sx={{ p: 3, textAlign: 'center' }} variant="outlined"><Typography color="textSecondary" variant="body2">{t('review.discussion.empty')}</Typography></Paper> : null}
      {commentDiscussions.length > 0 && filteredDiscussions.length === 0 ? <Paper sx={{ p: 3, textAlign: 'center' }} variant="outlined"><Typography color="textSecondary" variant="body2">{t('review.discussion.noMatch')}</Typography></Paper> : null}
    </Stack>
  )
})

interface ThreadItemProps {
  /** Folded or opened by the reader; undefined while it follows whether the thread is resolved. */
  collapsedOverride: boolean | undefined
  confirm: ReturnType<typeof useConfirm>
  currentUserId: string
  disabled: boolean
  discussion: Discussion
  /** The comment being edited, when it is in this thread. */
  editing: string | null
  expanded: boolean
  flashNoteId: string | null
  headSha?: string | null
  iid?: string
  mentionParticipants?: GitLabUser[]
  noteEditBufferKey?: (note: Note) => string
  notes: Note[]
  noteSuggestionActions?: SuggestionActions
  onDelete: (note: Note) => Promise<boolean>
  onEdit: (note: Note, body: string) => Promise<boolean>
  onOpenPosition?: (position: Position) => void
  onReply: (discussion: Discussion) => void
  onResolve: (discussion: Discussion, resolved: boolean) => Promise<boolean>
  onToggleReaction?: (note: Note, name: string, add: boolean) => Promise<boolean> | void
  onUploadAttachment?: (file: File) => Promise<string | null>
  /** Another comment is being edited or replied to, somewhere in the list. */
  paginationDisabled: boolean
  preserveScroll: (update: () => void) => void
  projectId?: string
  reactions?: NoteReactions
  renderCodeContext?: (position: Position) => React.ReactNode
  replyComposer: React.ReactNode
  replying: boolean
  requestedNotePage: number
  revealQueue: ThreadRevealQueue
  sessionId?: string | null
  setCollapsedThreads: Dispatch<SetStateAction<Record<string, boolean>>>
  setEditing: (noteId: string | null) => void
  setExpandedReplies: Dispatch<SetStateAction<Record<string, boolean>>>
  setNotePages: Dispatch<SetStateAction<Record<string, number>>>
  setPendingJumpNoteId: Dispatch<SetStateAction<string | null>>
  unreadIds: ReadonlySet<string>
  wait: boolean
}

// One thread, memoized: the list renders as threads are revealed, as the reader scrolls and when the tab shows again,
// and every thread rendered with it (3,598 renders when the Discussion tab showed again, in the render audit of
// 2026-12-11). Now a thread renders when something of its own changes.
const ThreadItem = memo(function ThreadItem({ collapsedOverride, confirm, currentUserId, disabled, discussion, editing, expanded, flashNoteId, headSha, iid, mentionParticipants, noteEditBufferKey, notes, noteSuggestionActions, onDelete, onEdit, onOpenPosition, onReply, onResolve, onToggleReaction, onUploadAttachment, paginationDisabled, preserveScroll, projectId, reactions, renderCodeContext, replyComposer, replying, requestedNotePage, revealQueue, sessionId, setCollapsedThreads, setEditing, setExpandedReplies, setNotePages, setPendingJumpNoteId, unreadIds, wait }: ThreadItemProps) {
  const t = useT()
  const canResolve = notes.some((note) => note.resolvable)
  const resolved = canResolve && notes.filter((note) => note.resolvable).every((note) => note.resolved)
  const notePageCount = pageCount(notes.length, NOTES_PER_PAGE)
  const editingNoteIndex = editing ? notes.findIndex((note) => note.id === editing) : -1
  const notePage = editingNoteIndex >= 0
    ? Math.floor(editingNoteIndex / NOTES_PER_PAGE) + 1
    : clampPage(requestedNotePage, notePageCount)
  const noteStart = (notePage - 1) * NOTES_PER_PAGE
  const pageNotes = notes.slice(noteStart, noteStart + NOTES_PER_PAGE)
  // A long thread shows where it started and its latest replies; unread replies and the one being edited stay in view.
  const noteRows = expanded ? pageNotes.map((note) => ({ note })) : foldReplies(pageNotes, (note) => unreadIds.has(note.id) || note.id === editing)
  const containsEditingNote = editingNoteIndex >= 0
  // Resolved threads start collapsed and fold when they turn resolved (see unseenThreads); any thread can be folded or opened.
  const isCollapsed = isThreadCollapsible(notes) && (collapsedOverride ?? resolved) && !containsEditingNote && !replying
  const position = notes.find((note) => note.position)?.position ?? null
  const positionLabel = position ? formatPositionLabel(position) : null
  const firstNote = notes[0]
  const threadLabel = positionLabel ?? t('review.discussion.threadLabel', { author: firstNote?.author.name ?? '' })
  const codeContext = position && !isCollapsed ? renderCodeContext?.(position) : null
  return (
    // A thread skipped out of view keeps the height it was last laid out at; one added since takes an estimate
    // until shown, and the anchor above keeps the thread being read still when that changes.
    <Box component="article" data-discussion-id={discussion.id} sx={{ scrollMarginTop: 'calc(var(--detail-header-height, 0px) + 8px)', bgcolor: 'surface.raised', ...panelFrame({ color: resolved ? 'divider' : 'surface.borderStrong' }), borderRadius: 1, containIntrinsicSize: 'auto 240px', minWidth: 0, overflow: 'clip', '[data-skip-offscreen="true"] > &': { contentVisibility: 'auto' } }}>
      <DeferredThread estimatedHeight={isCollapsed ? THREAD_HEADER_HEIGHT : THREAD_HEADER_HEIGHT + noteRows.length * ESTIMATED_NOTE_HEIGHT} firstNoteId={isCollapsed ? undefined : firstNote?.id} queue={revealQueue} wait={wait}>
      {isThreadCollapsible(notes) ? (
        <Bar spacing={1} sx={{ ...(isCollapsed ? {} : hairline('bottom')), justifyContent: 'space-between', minHeight: 36, px: 1.5, py: 0.5 }}>
          <Row spacing={1} sx={{ flex: '1 1 auto', minWidth: 0 }}>
            {position ? <InsertDriveFileOutlinedIcon sx={{ color: 'text.secondary', flexShrink: 0, fontSize: 16 }} /> : <ForumOutlinedIcon sx={{ color: 'text.secondary', flexShrink: 0, fontSize: 16 }} />}
            {/* A long path gives way with an ellipsis (full path in the tooltip) rather than run under the controls. */}
            {position && positionLabel ? <Tooltip describes content={positionLabel}>{onOpenPosition ? (
              <Box component="span" sx={{ alignItems: 'center', display: 'flex', flex: '0 1 auto', fontFamily: 'code.fontFamily', fontSize: 'body2.fontSize', fontWeight: 500, lineHeight: '20px', minHeight: 32, minWidth: 0, px: 1.5 }}>
                <TextLink
                  aria-label={t('review.discussion.goToDiff', { place: positionLabel })}
                  disabled={disabled || paginationDisabled}
                  onClick={() => onOpenPosition(position)}
                  truncate
                >{positionLabel}</TextLink>
              </Box>
            ) : <Typography color="textSecondary" noWrap sx={{ flex: '0 1 auto', fontFamily: 'code.fontFamily', minWidth: 0 }} variant="caption">{positionLabel}</Typography>}</Tooltip> : <Typography color="textSecondary" sx={{ flexShrink: 0 }} variant="caption">{t('review.discussion.overview')}</Typography>}
            {position && position.headSha !== headSha && headSha && sessionId && projectId ? <CommentChangeStatus headSha={headSha} iid={iid} position={position} projectId={projectId} sessionId={sessionId} /> : null}
            {isCollapsed && firstNote ? <Tooltip describes content={plainExcerpt(firstNote.body, 300)}><Typography color="textSecondary" noWrap sx={{ flex: '1 1 0', minWidth: 0 }} variant="caption">— {firstNote.author.name}: {plainExcerpt(firstNote.body, 80)}</Typography></Tooltip> : null}
          </Row>
          <Row spacing={1} sx={{ flexShrink: 0 }}>
            {canResolve ? <ResolveToggle disabled={disabled} onToggle={(resolve) => void onResolve(discussion, resolve).then((ok) => { if (ok) setCollapsedThreads((current) => ({ ...current, [discussion.id]: resolve })) })} resolved={resolved} /> : null}
            <Button
              aria-expanded={!isCollapsed}
              disabled={containsEditingNote || replying}
              onClick={() => preserveScroll(() => setCollapsedThreads((current) => ({ ...current, [discussion.id]: !isCollapsed })))}
            >{isCollapsed ? t('review.discussion.expand', { count: notes.length }) : t('review.discussion.collapse')}</Button>
          </Row>
        </Bar>
      ) : null}
      {!isCollapsed ? <Box sx={{ containerType: 'inline-size' }}><Box sx={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', [THREAD_WITH_CODE_WIDE]: codeContext ? { gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)' } : {} }}>
      {/* Narrow threads put the code above the comments; wide ones keep the comments where
          every thread starts and the code on their right, kept in view while reading. */}
      {codeContext ? <Box sx={{ ...hairline('bottom'), minWidth: 0, [THREAD_WITH_CODE_WIDE]: { alignSelf: 'start', '&::after': { borderWidth: '0 0 0 1px' }, gridColumn: 2, gridRow: 1, position: 'sticky', top: 'calc(var(--detail-header-height, 0px) + 8px)' } }}>{codeContext}</Box> : null}
      <Box component="ol" sx={{ listStyle: 'none', m: 0, minWidth: 0, p: 0, [THREAD_WITH_CODE_WIDE]: { gridColumn: 1, gridRow: 1 } }}>
        {noteRows.map((row, index) => 'hidden' in row ? (
          <Box component="li" key={`fold-${row.hidden[0].id}`} sx={{ ...hairline('top', { position: false }), px: 1, py: 0.5 }}>
            <Button
              // The first reply shown takes the focus the button had.
              onClick={() => preserveScroll(() => { setExpandedReplies((current) => ({ ...current, [discussion.id]: true })); setPendingJumpNoteId(row.hidden[0].id) })}
              icon={<UnfoldMoreRoundedIcon />}
            >{t('review.discussion.hiddenReplies', { count: row.hidden.length })}</Button>
          </Box>
        ) : <NoteItem
          awards={reactions?.awardsByNote.get(row.note.id)}
          editedAt={reactions?.editedAtByNote ? reactions.editedAtByNote.get(row.note.id) ?? null : row.note.updatedAt !== row.note.createdAt ? row.note.updatedAt : null}
          confirm={confirm}
          currentUserId={currentUserId}
          disabled={disabled}
          divided={index > 0}
          editBufferKey={editing === row.note.id ? noteEditBufferKey?.(row.note) ?? JSON.stringify({ noteEdit: row.note.id }) : null}
          flash={flashNoteId === row.note.id}
          key={row.note.id}
          mentionParticipants={mentionParticipants}
          note={row.note}
          onDelete={onDelete}
          onEdit={onEdit}
          onToggleReaction={onToggleReaction}
          onUploadAttachment={onUploadAttachment}
          reactionsDisabled={reactions?.disabled ?? true}
          sessionId={sessionId}
          setEditing={setEditing}
          suggestionActions={noteSuggestionActions}
          unread={unreadIds.has(row.note.id)}
        />)}
      </Box>
      </Box></Box> : null}
      {/* A folded thread shows only its header; replying starts from the open thread. */}
      {!isCollapsed ? <Row spacing={1} sx={{ bgcolor: 'action.hover', ...hairline('top'), flexWrap: 'wrap', justifyContent: 'space-between', px: 1, py: 0.5, rowGap: 0.5 }}>
        {replying ? <Box sx={{ flex: '1 1 100%', minWidth: 0 }}>{replyComposer}</Box> : (
          <Button disabled={disabled} onClick={() => onReply(discussion)} icon={<ReplyRoundedIcon />}>{t('review.discussion.reply')}</Button>
        )}
        {notePageCount > 1 ? (
          <Row spacing={0.25} sx={{ flexShrink: 0, ml: 'auto' }}>
            <Button aria-label={t('review.discussion.previousComments', { thread: threadLabel })} disabled={disabled || paginationDisabled || notePage <= 1} onClick={() => preserveScroll(() => setNotePages((current) => ({ ...current, [discussion.id]: notePage - 1 })))}>{t('review.diff.page.previous')}</Button>
            <Typography color="textSecondary" variant="caption">{t('review.discussion.commentRange', { start: noteRangeStart(notePage, NOTES_PER_PAGE), end: noteRangeEnd(notePage, NOTES_PER_PAGE, notes.length), total: notes.length })}</Typography>
            <Button aria-label={t('review.discussion.nextComments', { thread: threadLabel })} disabled={disabled || paginationDisabled || notePage >= notePageCount} onClick={() => preserveScroll(() => setNotePages((current) => ({ ...current, [discussion.id]: notePage + 1 })))}>{t('review.diff.page.next')}</Button>
          </Row>
        ) : null}
      </Row> : null}
      </DeferredThread>
    </Box>
  )
})

const noAwards: readonly AwardEmoji[] = []

const FLASH_MS = 2000
const flashFade = keyframes`from { opacity: 0.2; } to { opacity: 0; }`

interface NoteItemProps {
  awards?: readonly AwardEmoji[]
  confirm: ReturnType<typeof useConfirm>
  currentUserId: string
  disabled: boolean
  divided: boolean
  /** When the body was last edited; null if it never was. */
  editedAt?: string | null
  /** Where the edit's text is kept while this comment is being edited; null otherwise. */
  editBufferKey: string | null
  /** Lit for a moment after a jump landed on this comment. */
  flash: boolean
  mentionParticipants?: GitLabUser[]
  note: Note
  onDelete: (note: Note) => Promise<boolean>
  onEdit: (note: Note, body: string) => Promise<boolean>
  onToggleReaction?: (note: Note, name: string, add: boolean) => Promise<boolean> | void
  onUploadAttachment?: (file: File) => Promise<string | null>
  reactionsDisabled: boolean
  sessionId?: string | null
  setEditing: (noteId: string | null) => void
  suggestionActions?: SuggestionActions
  unread: boolean
}

/** One comment. Memoized: a change to another comment (its reactions, its edit) does not render this one again. */
const NoteItem = memo(function NoteItem({ awards, confirm, currentUserId, disabled, divided, editBufferKey, editedAt, flash, mentionParticipants, note, onDelete, onEdit, onToggleReaction, onUploadAttachment, reactionsDisabled, sessionId, setEditing, suggestionActions, unread }: NoteItemProps) {
  const t = useT()
  const own = note.author.id === currentUserId
  const editing = editBufferKey !== null
  const itemRef = useRef<HTMLElement | null>(null)
  const editButtonRef = useRef<HTMLButtonElement | null>(null)
  // A saved edit shows at once; GitLab's copy takes over when a refetch brings a changed body.
  const [savedEdit, setSavedEdit] = useState<{ base: string; body: string } | null>(null)
  if (savedEdit && savedEdit.base !== note.body) setSavedEdit(null)
  const shown = useMemo(() => savedEdit ? { ...note, body: savedEdit.body } : note, [note, savedEdit])
  const saveEdit = async (body: string) => {
    const saved = await onEdit(note, body)
    if (saved && body !== note.body) setSavedEdit({ base: note.body, body })
    return saved
  }
  const closeEditor = () => {
    // Focus goes back to the edit button (or the comment), unless the reader already moved it elsewhere.
    const active = document.activeElement
    const returnFocus = !active || active === document.body || Boolean(itemRef.current?.contains(active))
    setEditing(null)
    if (returnFocus) (editButtonRef.current && !editButtonRef.current.disabled ? editButtonRef.current : itemRef.current)?.focus({ preventScroll: true })
  }
  return (
    <Box
      component="li"
      data-flash={flash || undefined}
      data-note-id={note.id}
      ref={itemRef}
      tabIndex={-1}
      sx={{
        ...(divided ? hairline('top', { position: false }) : {}),
        display: 'grid',
        columnGap: 1.5,
        gridTemplateColumns: '28px minmax(0, 1fr)',
        minWidth: 0,
        position: 'relative',
        px: 2,
        py: 1.5,
        '&:focus': { outline: 'none' },
        '&:focus-visible': { boxShadow: (theme) => `inset 0 0 0 2px ${theme.palette.primary.main}` },
        '&:hover .note-actions, &:focus-within .note-actions': { opacity: 1 },
        '&::before': unread ? { bgcolor: 'primary.main', bottom: 0, content: '""', left: 0, position: 'absolute', top: 0, width: 3 } : undefined,
        '&::after': flash ? { animation: `${flashFade} ${FLASH_MS}ms ease-out forwards`, bgcolor: 'primary.main', content: '""', inset: 0, pointerEvents: 'none', position: 'absolute', '@media (prefers-reduced-motion: reduce)': { animation: 'none', opacity: 0.12 } } : undefined,
      }}
    >
      <Box sx={firstLine(6)}><GitLabUserAvatar sessionId={sessionId} user={note.author} /></Box>
      <Box sx={{ minWidth: 0 }}>
        <Bar spacing={1} sx={{ minHeight: 24, minWidth: 0 }}>
          <Row spacing={1} sx={{ flex: 1, flexWrap: 'wrap', minWidth: 0, rowGap: 0 }}>
            <Typography sx={{ fontWeight: 600, overflowWrap: 'anywhere' }} variant="body2"><GitLabUserLink user={note.author} /></Typography>
            <Typography color="textSecondary" sx={{ overflowWrap: 'anywhere' }} variant="caption">@{note.author.username}</Typography>
            {own ? <Typography color="textSecondary" variant="caption">{t('review.note.own')}</Typography> : null}
            <RelativeTime value={note.createdAt} />
            {/* GitLab keeps created_at on an edit, so the edit's own time is shown beside it. */}
            {editedAt ? <RelativeTime prefix={t('review.note.edited')} value={editedAt} /> : null}
            {unread ? <Typography color="primary" sx={{ fontWeight: 600 }} variant="caption">{t('review.note.unread')}</Typography> : null}
          </Row>
          {own && !note.system ? (
            <Row className="note-actions" sx={{ flexShrink: 0, opacity: editing ? 1 : 0, transition: 'opacity 100ms', '@media (hover: none)': { opacity: 1 } }}>
              <IconButton label={t('review.note.edit', { author: note.author.name, excerpt: plainExcerpt(shown.body, 30) })} disabled={disabled} onClick={() => setEditing(note.id)} ref={editButtonRef} tooltip={t('review.note.editTooltip')}><EditOutlinedIcon /></IconButton>
              <IconButton label={t('review.note.delete', { author: note.author.name, excerpt: plainExcerpt(note.body, 30) })} disabled={disabled} onClick={() => void confirm({ cancelLabel: t('review.drafts.delete.cancel'), confirmLabel: t('review.drafts.delete.confirm'), destructive: true, message: plainExcerpt(note.body, 120), title: t('review.note.delete.title') }).then((ok) => { if (ok) void onDelete(note) })} tooltip={t('review.note.deleteTooltip')}><DeleteOutlineRoundedIcon /></IconButton>
            </Row>
          ) : null}
        </Bar>
        {editing ? (
          <NoteEditor bufferKey={editBufferKey} disabled={disabled} mentionParticipants={mentionParticipants} note={shown} onClose={closeEditor} onSave={saveEdit} onUploadAttachment={onUploadAttachment} sessionId={sessionId ?? null} />
        ) : <Box sx={{ color: 'text.primary', mt: 0.5, '& :is(p, ul, ol, blockquote, h1, h2, h3, h4, h5, h6)': { maxWidth: 760 } }}><NoteBody actions={suggestionActions} note={shown} size="body1" /></Box>}
        {!editing && onToggleReaction ? <Box sx={{ mt: 1 }}><ReactionBar awards={awards ?? noAwards} currentUserId={currentUserId} disabled={reactionsDisabled} label={t('review.note.reactions', { author: note.author.name })} onToggle={(name, add) => onToggleReaction(note, name, add)} /></Box> : null}
      </Box>
    </Box>
  )
})

/**
 * Edits an own comment. Its text is kept in the composer buffer, so closing
 * (Esc) or leaving the tab keeps it; cancelling a changed text asks first.
 */
function NoteEditor({ bufferKey, disabled, mentionParticipants, note, onClose, onSave, onUploadAttachment, sessionId }: { bufferKey: string; disabled: boolean; mentionParticipants?: GitLabUser[]; note: Note; onClose: () => void; onSave: (body: string) => Promise<boolean>; onUploadAttachment?: (file: File) => Promise<string | null>; sessionId: string | null }) {
  const t = useT()
  const { body, change, persistenceStatus } = useComposerBuffer(bufferKey, sessionId)
  const confirm = useConfirm()
  const [saving, setSaving] = useState(false)
  const seededRef = useRef(false)
  const editorRef = useRef<MarkdownEditorHandle | null>(null)
  const { containerRef: mentionContainerRef, editorProps: mentionEditorProps, handleKeyDown: handleMentionKeyDown, popup: mentionPopup } = useMentionSuggestions({ disabled: disabled || saving, editorRef, enabled: Boolean(sessionId), participants: mentionParticipants, value: body })
  const { onPasteImage, status: attachmentStatus, uploading } = useAttachmentPaste(editorRef, onUploadAttachment, (markdown) => { appendComposerBuffer(bufferKey, markdown) })
  useEffect(() => {
    // Start from the comment, or from the text kept when the edit was last closed.
    if (seededRef.current || persistenceStatus === 'hydrating') return
    seededRef.current = seedComposerBuffer(bufferKey, note.body)
  }, [bufferKey, note.body, persistenceStatus])
  const changed = body !== note.body
  const close = () => {
    // An unchanged copy of the comment is not worth keeping.
    if (!changed) change('')
    onClose()
  }
  const cancel = async () => {
    if (changed && !await confirm({ cancelLabel: t('review.editor.discard.cancel'), confirmLabel: t('review.editor.discard.confirm'), destructive: true, title: t('review.note.discard.title') })) return
    change('')
    onClose()
  }
  const save = async () => {
    const trimmed = body.trim()
    if (!trimmed || disabled || saving || uploading) return
    setSaving(true)
    return await withCleanup(async () => {
      try {
        if (await onSave(trimmed)) {
          change('')
          onClose()
        }
      } catch {
        // The text stays in the editor; the detail view reports the failure.
      }
    }, () => {
      setSaving(false)
    })
  }
  return (
    <Stack data-composer="" ref={mentionContainerRef} spacing={1} sx={{ mt: 1 }}>
      <MarkdownEditor
        {...mentionEditorProps}
        autoFocus
        disabled={disabled || saving}
        label={t('review.note.editTooltip')}
        onChange={change}
        onPasteImage={onPasteImage}
        onKeyDown={(event) => {
          if (handleMentionKeyDown(event)) return true
          if (event.key === 'Escape') { event.preventDefault(); close(); return true }
          if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) { event.preventDefault(); void save(); return true }
          return false
        }}
        ref={editorRef}
        value={body}
      />
      {mentionPopup}
      {attachmentStatus}
      <Row spacing={1} sx={{ justifyContent: 'flex-end' }}>
        <Typography color="textSecondary" sx={{ mr: 'auto' }} variant="caption">{t('review.editor.hint')}</Typography>
        <Button disabled={saving} onClick={() => void cancel()}>{t('review.editor.cancel')}</Button>
        <Button disabled={!body.trim() || disabled || saving || uploading} onClick={() => void save()} kind="primary">{saving ? t('review.editor.saving') : t('review.editor.save')}</Button>
      </Row>
    </Stack>
  )
}

function pageCount(total: number, pageSize: number): number {
  return Math.max(1, Math.ceil(total / pageSize))
}

function clampPage(page: number, totalPages: number): number {
  return Math.min(Math.max(page, 1), totalPages)
}

function noteRangeStart(page: number, pageSize: number): number {
  return (page - 1) * pageSize + 1
}

function noteRangeEnd(page: number, pageSize: number, total: number): number {
  return Math.min(page * pageSize, total)
}

function isResolved(notes: Note[]): boolean {
  const resolvableNotes = notes.filter((note) => note.resolvable)
  return resolvableNotes.length > 0 && resolvableNotes.every((note) => note.resolved)
}

function compareNotesChronologically(left: Note, right: Note): number {
  const leftDate = Date.parse(left.createdAt)
  const rightDate = Date.parse(right.createdAt)
  const leftTime = Number.isNaN(leftDate) ? Number.NEGATIVE_INFINITY : leftDate
  const rightTime = Number.isNaN(rightDate) ? Number.NEGATIVE_INFINITY : rightDate
  return leftTime - rightTime || left.id.localeCompare(right.id)
}

function captureScrollPosition(root: HTMLElement | null): { element: HTMLElement; top: number; left: number } | null {
  const element = findScrollContainer(root)
  if (element) return { element, left: element.scrollLeft, top: element.scrollTop }
  const scrollingElement = document.scrollingElement
  return scrollingElement ? { element: scrollingElement as HTMLElement, left: scrollingElement.scrollLeft, top: scrollingElement.scrollTop } : null
}

/** Threads (line comments, resolvable or with replies) can be folded; a single plain comment cannot. */
/**
 * Folds the replies between a thread's first comment and its latest ones. A comment `keep` picks stays in view and
 * splits the fold; a single reply is shown rather than folded.
 */
function foldReplies(notes: Note[], keep: (note: Note) => boolean): ({ note: Note } | { hidden: Note[] })[] {
  const rows: ({ note: Note } | { hidden: Note[] })[] = []
  let hidden: Note[] = []
  const flush = () => {
    if (hidden.length > 1) rows.push({ hidden })
    else rows.push(...hidden.map((note) => ({ note })))
    hidden = []
  }
  notes.forEach((note, index) => {
    if (index === 0 || index >= notes.length - LATEST_REPLIES_SHOWN || keep(note)) {
      flush()
      rows.push({ note })
    } else hidden.push(note)
  })
  flush()
  return rows
}

function isThreadCollapsible(notes: Note[]): boolean {
  return notes.length > 1 || notes.some((note) => note.resolvable || note.position)
}
