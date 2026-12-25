import { registerScrollItem, scrollController } from '../../ui/scrollController'
import { CommentEditor } from './CommentEditor'
import { ReplyField, UnsentEditMark, UnsentReplyMark } from './ReplyField'
import { returnFocus } from '../../app/commands/returnFocus'
import DeleteOutlineRoundedIcon from '../../ui/icons/DeleteOutlineRounded'
import EditOutlinedIcon from '../../ui/icons/EditOutlined'
import ExpandLessRoundedIcon from '../../ui/icons/ExpandLessRounded'
import ForumOutlinedIcon from '../../ui/icons/ForumOutlined'
import InsertDriveFileOutlinedIcon from '../../ui/icons/InsertDriveFileOutlined'
import UnfoldMoreRoundedIcon from '../../ui/icons/UnfoldMoreRounded'
import { Button } from '../../ui/Button'
import { Code, ItemTitle, Meta, StatusText } from '../../ui/Text'
import { TextLink } from '../../ui/TextLink'
import { CountBadge } from '../../ui/CountBadge'
import styles from './DiscussionList.module.css'
import { IconButton } from '../../ui/IconButton'
import { ToggleGroup, ToggleGroupItem } from '../../ui/ToggleGroup'
import { Tooltip } from '../../ui/Tooltip'
import { Fragment, memo, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from 'react'

import { WindowedList } from '../../components/WindowedList'
import { useConfirm } from '../../components/feedbackContext'
import { ReactionBar } from '../../components/ReactionBar'
import { RelativeTime } from '../../components/RelativeTime'
import { ResolveToggle } from '../../components/ResolveToggle'
import type { AwardEmoji, Discussion, GitLabUser, Note, Position } from '../../types/gitlab'
import { GitLabUserAvatar } from '../shared/GitLabUserAvatar'
import { GitLabUserLink } from '../../components/GitLabUserLink'
import { anchorAt, captureAnchor, restoreAnchor, scrolledIntoList, type ScrollAnchor } from './discussionScroll'
import { useScrollElement } from '../../ui/useScrollElement'
import { onReaderMove } from '../../components/scrolling'
import { CommentChangeStatus } from './CommentChangeStatus'
import { positionLabel as formatPositionLabel } from './diffLineThreads'
import { plainExcerpt } from './discussionText'
import { NoteBody, type SuggestionActions } from './SuggestionBlock'
import { useT } from '../../i18n/useT'
import { Bar, Media, Row } from '../../ui/Row'
import { Surface } from '../../ui/Surface'

const NOTES_PER_PAGE = 50
/** Replies kept in view at the end of a long thread while the ones before them are folded. */
const LATEST_REPLIES_SHOWN = 3

export type DiscussionFilter = 'all' | 'unresolved' | null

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
  /** The comments marked as new: the unread ones, with those read since the MR was opened; the unread ones by default. */
  newNoteIds?: string[]
  replyDiscussionId?: string
  /** The reply editor, shown inside the thread being replied to. */
  replyComposer?: React.ReactNode
  confirmDelete?: ReturnType<typeof useConfirm>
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
  /** What the discussion was placed at, kept still while the threads around it mount, until the reader moves. */
  openingRef?: React.RefObject<HTMLElement | null>
}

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

/** Start loading older threads when the reader scrolls up to within this distance of the start of the list. */
const LOAD_OLDER_THRESHOLD = 600

// Memoized: MergeRequestDetail renders often, and the list rendered with it, every thread included (3,278 renders when
// the Discussion tab showed again, in the render audit of 2026-12-11). DiscussionTab holds its props still.
export const DiscussionList = memo(function DiscussionList({ confirmDelete, projectId, iid, headSha, sessionId, currentUserId, openingRef, detachedDiscussionId, discussions, disabled = false, editingNoteId, filter: filterProp, focusNoteId, mentionParticipants, noteEditBufferKey, older, onDelete, onEdit, onEditingNoteChange, onFilterChange, onFocusNoteDone, onMarkRead, onOpenPosition, onReply, onResolve, onUploadAttachment, reactions, renderCodeContext, replyComposer, replyDiscussionId, settled = false, suggestionActions, unreadNoteIds = [], newNoteIds = unreadNoteIds }: DiscussionListProps) {
  const t = useT()
  const [localEditingId, setLocalEditingId] = useState<string | null>(null)
  const editing = onEditingNoteChange ? editingNoteId ?? null : localEditingId
  const setEditing = onEditingNoteChange ?? setLocalEditingId
  const confirm = useConfirm()
  const [notePages, setNotePages] = useState<Record<string, number>>({})
  const [localFilter, setLocalFilter] = useState<DiscussionFilter>('all')
  const filter = onFilterChange ? filterProp ?? null : localFilter
  const setFilter = onFilterChange ?? setLocalFilter
  const [collapsedThreads, setCollapsedThreads] = useState<Record<string, boolean>>({})
  const [expandedReplies, setExpandedReplies] = useState<Record<string, boolean>>({})
  const [pendingJumpNoteId, setPendingJumpNoteId] = useState<string | null>(null)
  // The comment a jump landed on, lit for a moment so the reader sees which one it is.
  const [flash, setFlash] = useState<{ noteId: string; at: number } | null>(null)
  const listRef = useRef<HTMLDivElement | null>(null)
  const scrollRef = useScrollElement()
  const restoreScrollRef = useRef<(() => void) | null>(null)
  const anchorRef = useRef<ScrollAnchor | null>(null)
  const olderRef = useRef(older)
  const commentDiscussions = discussions
    .map((discussion) => ({ discussion, notes: discussion.notes.filter((note) => !note.system) }))
    .filter(({ notes }) => notes.length > 0)
  const unresolvedDiscussions = useMemo(() => commentDiscussions.filter(({ notes }) => !isResolved(notes)), [commentDiscussions])
  const filteredDiscussions = filter === 'unresolved' ? unresolvedDiscussions : commentDiscussions
  const visibleDiscussions = filteredDiscussions
  const paginationDisabled = Boolean(editing || replyDiscussionId)
  const unreadIds = new Set(unreadNoteIds)
  const newIds = new Set(newNoteIds)
  const loadedCommentNotes = commentDiscussions.flatMap(({ discussion, notes }) => notes.map((note) => ({ discussion, note })))
  const latestNote = useMemo(() => [...loadedCommentNotes].sort((left, right) => compareNotesChronologically(left.note, right.note)).at(-1), [loadedCommentNotes])
  const unreadNotes = loadedCommentNotes.filter(({ note }) => unreadIds.has(note.id))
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

  useEffect(() => {
    olderRef.current = older
  }, [older])


  // Threads mounting and code arriving around where the discussion opens would otherwise push it out of view,
  // as what is kept still is the thread at the top edge. This holds in a short discussion too: until the first
  // scroll event is handled nothing is kept still, and code arriving in that time would move the opening comment.
  const holdOpening = useEffectEvent(() => {
    const host = scrollRef?.current
    const opening = openingRef?.current
    if (!host || !opening) return
    const anchor = anchorAt(host, opening)
    if (!anchor) return
    scrollController(host).hold(anchor)
    anchorRef.current = anchor
  })
  useEffect(() => {
    if (settled) holdOpening()
  }, [settled])

  // Track the thread at the top of the view so content inserted above it
  // (older pages, refreshed threads) never moves what the reader is looking at.
  // While the reader is still at the description above the list, nothing in the list is held: threads added to it come
  // in below the description. Older pages load automatically only as the reader scrolls back up the threads, not on the
  // way down from the description, where they would come in unseen above.
  useEffect(() => {
    const host = scrollRef?.current
    const root = listRef.current
    if (!host || !root) return
    let userIntent = false
    let frame = 0
    let lastTop = host.scrollTop
    const controller = scrollController(host)
    const release = () => controller.release()
    const keepTop = (into = scrolledIntoList(host, root)) => { anchorRef.current = into < 0 ? null : captureAnchor(host) }
    const markIntent = () => {
      userIntent = true
      // What was held, such as the start of the threads while they are read, can be far from the thread kept still last.
      if (controller.holding) keepTop()
      release()
    }
    const onScroll = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        // Taken again here, what is held would be measured after a thread above it has grown, before it is put back.
        const into = scrolledIntoList(host, root)
        const up = host.scrollTop < lastTop
        lastTop = host.scrollTop
        if (!controller.holding) keepTop(into)
        const current = olderRef.current
        if (userIntent && up && into >= 0 && into < LOAD_OLDER_THRESHOLD && current?.hasOlder && !current.loading && !current.error) current.onLoad()
      })
    }
    host.addEventListener('scroll', onScroll, { passive: true })
    const stopWatchingReader = onReaderMove(host, markIntent)
    // N / P, the outline and jumps move to a comment by focusing it.
    root.addEventListener('focusin', release)
    // Content that changes size by itself (an image loading, a code context arriving) is kept from moving the reading position
    // too, in the description above the list as well: the page around both is observed with it.
    const resizes = new ResizeObserver(() => { if (anchorRef.current) restoreAnchor(host, anchorRef.current) })
    resizes.observe(root)
    for (const page of host.children) resizes.observe(page)
    return () => {
      resizes.disconnect()
      release()
      cancelAnimationFrame(frame)
      host.removeEventListener('scroll', onScroll)
      stopWatchingReader()
      root.removeEventListener('focusin', release)
    }
  }, [scrollRef])

  useLayoutEffect(() => {
    // Finding the scroll container reads styles, which makes the browser restyle the threads just mounted in the middle
    // of the commit. A commit with no jump, no position to restore and nothing held has no use for it.
    if (!pendingJumpNoteId && !restoreScrollRef.current && !anchorRef.current) return
    const host = scrollRef?.current
    if (pendingJumpNoteId) {
      const area = host ?? listRef.current
      const controller = area && scrollController(area)
      const id = 'note:' + pendingJumpNoteId
      const target = controller?.element(id)
      if (target && controller) {
        controller.reveal(id, { align: 'nearest', focus: true })
        if (host) {
          const anchor = anchorAt(host, target)
          if (anchor) controller.hold(anchor)
          anchorRef.current = anchor
        }
        setPendingJumpNoteId(null)
        setFlash({ noteId: pendingJumpNoteId, at: Date.now() })
        restoreScrollRef.current = null
        return
      }
    }
    const restore = restoreScrollRef.current
    if (restore) {
      restore()
      restoreScrollRef.current = null
      if (host && listRef.current) anchorRef.current = captureAnchor(host)
      return
    }
    const anchor = anchorRef.current
    if (host && listRef.current && anchor) restoreAnchor(host, anchor)
  }, [scrollRef, collapsedThreads, expandedReplies, filter, notePages, pendingJumpNoteId, visibleDiscussions, older?.loading, older?.hasOlder, older?.error])

  useEffect(() => {
    if (!flash) return
    // Shown again after being hidden, a highlight that has run its time is not lit again.
    const timer = setTimeout(() => setFlash(null), Math.max(0, flash.at + FLASH_MS - Date.now()))
    return () => clearTimeout(timer)
  }, [flash])

  const updatePreservingScroll = (update: () => void): void => {
    const host = scrollRef?.current ?? document.scrollingElement as HTMLElement | null
    restoreScrollRef.current = host ? scrollController(host).snapshot() : null
    update()
  }
  // For the memoized threads: one identity, and it runs from their clicks only.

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
  const focusDone = useEffectEvent(() => onFocusNoteDone?.())
  const focusJump = useEffectEvent(jumpToNote)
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
  }, [canLoadOlder, focusDiscussion, focusNoteId, loadingOlder])

  // The older pages are loaded where they belong: above the threads read, or below a thread read on its own.
  const items = useMemo(() => visibleDiscussions.map(({ discussion, notes }, index) => ({
    slotId: 'thread-slot:' + discussion.id,
    start: index,
    lines: 1,
    rows: new Map([[index, ['thread:' + discussion.id, ...notes.map(note => 'note:' + note.id)]]]),
  })), [visibleDiscussions])
  const keep: number[] = []
  const heights = visibleDiscussions.map(({ discussion, notes }, index) => {
    const id = discussion.id
    // Opening and explicit jumps read the target in a layout effect. Editors must survive scrolling away.
    if (visibleDiscussions.length <= 12 || id === latestNote?.discussion.id || id === earliestUnreadNote?.discussion.id
      || id === detachedDiscussionId || id === replyDiscussionId
      || notes.some(note => note.id === editing || note.id === pendingJumpNoteId || note.id === focusNoteId)) keep.push(index)
    if (collapsedThreads[id] && isThreadCollapsible(notes)) return 40
    const count = Math.min(notes.length, expandedReplies[id] ? NOTES_PER_PAGE : 1 + LATEST_REPLIES_SHOWN)
    return 40 + count * 160
  })

  const detachedShown = visibleDiscussions.some(({ discussion }) => discussion.id === detachedDiscussionId)
  const olderRow = older && (older.hasOlder || older.loading || older.limitReached || older.error) ? (
    <Row className={styles.olderRow} gap={8}>
      {older.loading ? <StatusText as="span" role="status" size="sm">{t('review.discussion.older.loading')}</StatusText>
        : older.error ? <><StatusText as="span" size="sm" tone="danger">{t('review.discussion.older.error', { message: older.error })}</StatusText><Button onClick={older.onRetry}>{t('review.discussion.older.retry')}</Button></>
          : older.hasOlder ? <Button onClick={() => { const host = scrollRef?.current; const list = listRef.current; if (host && list) anchorRef.current = scrolledIntoList(host, list) < 0 ? null : captureAnchor(host); older.onLoad() }} icon={<ExpandLessRoundedIcon />}>{t('review.discussion.older.load')}</Button>
            : <StatusText as="span" size="sm">{t('review.discussion.older.limit')}</StatusText>}
    </Row>
  ) : null

  return (
    <div className={styles.list} data-scroll-area={scrollRef ? undefined : ''} ref={listRef}>
      <Bar className={styles.toolbar}>
        <ToggleGroup
          disabled={paginationDisabled}
          label={t('review.discussion.filter')}
          onValueChange={(value: DiscussionFilter) => updatePreservingScroll(() => setFilter(value))}
          value={filter}
        >
          <ToggleGroupItem value="all">{t('review.discussion.filter.all')}</ToggleGroupItem>
          <ToggleGroupItem value="unresolved">{t('review.discussion.filter.unresolved')}</ToggleGroupItem>
        </ToggleGroup>
        <Row className={styles.wrap} gap={4}>
          {latestNote ? <Button disabled={disabled || paginationDisabled} onClick={() => jumpToNote(latestNote)}>{t('review.discussion.latest')}</Button> : null}
          {earliestUnreadNote ? <Button disabled={disabled || paginationDisabled} onClick={() => jumpToNote(earliestUnreadNote)}>{t('review.discussion.unread')} <CountBadge className={styles.unreadCount} count={unreadNotes.length} label={String(unreadNotes.length)} /></Button> : null}
          {onMarkRead ? <Button disabled={disabled || unreadNotes.length === 0} onClick={() => onMarkRead(loadedCommentNotes.map(({ note }) => note))}>{t('review.discussion.markRead')}</Button> : null}
        </Row>
      </Bar>
      {detachedShown ? null : olderRow}
      {items.length > 0 && <WindowedList className={styles.threads} items={items} heights={heights} keep={keep}>
        {index => {
          const { discussion, notes } = visibleDiscussions[index]
          const editingHere = editing && notes.some((note) => note.id === editing) ? editing : null
          const replying = discussion.id === replyDiscussionId && Boolean(replyComposer)
          const thread = (
            <ThreadItem
              collapsedOverride={collapsedThreads[discussion.id]}
              confirm={confirmDelete ?? confirm}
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
              noteSuggestionActions={suggestionActions}
              onDelete={onDelete}
              onEdit={onEdit}
              onOpenPosition={onOpenPosition}
              onReply={onReply}
              onResolve={onResolve}
              onToggleReaction={reactions?.onToggle}
              onUploadAttachment={onUploadAttachment}
              paginationDisabled={paginationDisabled}
              preserveScroll={updatePreservingScroll}
              projectId={projectId}
              reactions={reactions}
              renderCodeContext={renderCodeContext}
              replyComposer={replying ? replyComposer : null}
              replying={replying}
              requestedNotePage={notePages[discussion.id] ?? 1}
              sessionId={sessionId}
              setCollapsedThreads={setCollapsedThreads}
              setEditing={setEditing}
              setExpandedReplies={setExpandedReplies}
              setNotePages={setNotePages}
              setPendingJumpNoteId={setPendingJumpNoteId}
              newIds={newIds}
            />
          )
          return discussion.id === detachedDiscussionId && olderRow ? <Fragment key={discussion.id}>{thread}{olderRow}</Fragment> : thread
        }}
      </WindowedList>}
      {commentDiscussions.length === 0 ? <Surface outline="panel" className={styles.empty}><StatusText>{t('review.discussion.empty')}</StatusText></Surface> : null}
      {commentDiscussions.length > 0 && filteredDiscussions.length === 0 ? <Surface outline="panel" className={styles.empty}><StatusText>{t('review.discussion.noMatch')}</StatusText></Surface> : null}
    </div>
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
  sessionId?: string | null
  setCollapsedThreads: Dispatch<SetStateAction<Record<string, boolean>>>
  setEditing: (noteId: string | null) => void
  setExpandedReplies: Dispatch<SetStateAction<Record<string, boolean>>>
  setNotePages: Dispatch<SetStateAction<Record<string, number>>>
  setPendingJumpNoteId: Dispatch<SetStateAction<string | null>>
  newIds: ReadonlySet<string>
}

// One thread, memoized: the list renders as threads are revealed, as the reader scrolls and when the tab shows again,
// and every thread rendered with it (3,598 renders when the Discussion tab showed again, in the render audit of
// 2026-12-11). Now a thread renders when something of its own changes.
const ThreadItem = memo(function ThreadItem({ collapsedOverride, confirm, currentUserId, disabled, discussion, editing, expanded, flashNoteId, headSha, iid, mentionParticipants, noteEditBufferKey, notes, noteSuggestionActions, onDelete, onEdit, onOpenPosition, onReply, onResolve, onToggleReaction, onUploadAttachment, paginationDisabled, preserveScroll, projectId, reactions, renderCodeContext, replyComposer, replying, requestedNotePage, sessionId, setCollapsedThreads, setEditing, setExpandedReplies, setNotePages, setPendingJumpNoteId, newIds }: ThreadItemProps) {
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
  // A long thread shows where it started and its latest replies; new replies and the one being edited stay in view.
  const noteRows = expanded ? pageNotes.map((note) => ({ note })) : foldReplies(pageNotes, (note) => newIds.has(note.id) || note.id === editing)
  const containsEditingNote = editingNoteIndex >= 0
  // Resolved threads start collapsed and fold when they turn resolved (see unseenThreads); any thread can be folded or opened.
  const isCollapsed = isThreadCollapsible(notes) && (collapsedOverride ?? resolved) && !containsEditingNote && !replying
  const position = notes.find((note) => note.position)?.position ?? null
  const positionLabel = position ? formatPositionLabel(position, t) : null
  const firstNote = notes[0]
  const threadLabel = positionLabel ?? t('review.discussion.threadLabel', { author: firstNote?.author.name ?? '' })
  const codeContext = position && !isCollapsed ? renderCodeContext?.(position) : null
  return (
    // A thread skipped out of view keeps the height it was last laid out at; one added since takes an estimate
    // until shown, and the anchor above keeps the thread being read still when that changes.
    <Surface renderAs="article" outline="panel" lineTone={resolved ? undefined : 'strong'} className={styles.thread} ref={element => registerScrollItem(element, 'thread:' + discussion.id)} tabIndex={-1} data-discussion-id={discussion.id}>
      {isThreadCollapsible(notes) ? (
        <Surface renderAs={Bar} divider={!isCollapsed ? 'bottom' : undefined} className={styles.threadHeader} gap={8}>
          <Row className={styles.threadTitle} gap={8}>
            {position ? <InsertDriveFileOutlinedIcon className={styles.threadIcon} /> : <ForumOutlinedIcon className={styles.threadIcon} />}
            {/* A long path gives way with an ellipsis (full path in the tooltip) rather than run under the controls. */}
            {position && positionLabel ? <Tooltip describes content={positionLabel}>{onOpenPosition ? (
              <Code className={styles.positionLink} size="md" weight="medium">
                <TextLink
                  aria-label={t('review.discussion.goToDiff', { place: positionLabel })}
                  disabled={disabled || paginationDisabled}
                  onClick={() => onOpenPosition(position)}
                  truncate
                >{positionLabel}</TextLink>
              </Code>
            ) : <Meta className={styles.positionLabel} mono truncate>{positionLabel}</Meta>}</Tooltip> : <Meta className={styles.noShrink}>{t('review.discussion.overview')}</Meta>}
            {position && position.headSha !== headSha && headSha && sessionId && projectId ? <CommentChangeStatus headSha={headSha} iid={iid} position={position} projectId={projectId} sessionId={sessionId} /> : null}
            {isCollapsed && firstNote ? <Tooltip describes content={plainExcerpt(firstNote.body, 300)}><Meta className={styles.excerpt} truncate>— {firstNote.author.name}: {plainExcerpt(firstNote.body, 80)}</Meta></Tooltip> : null}
            {/* Folded comments are not read by being passed, so the header says they are there. */}
            {isCollapsed && notes.some((note) => newIds.has(note.id)) ? <Meta className={styles.noShrink} tone="primary" weight="bold">{t('review.note.new')}</Meta> : null}
            {isCollapsed ? <UnsentReplyMark className={styles.noShrink} discussionId={discussion.id} /> : null}
          </Row>
          <Row className={styles.noShrink} gap={8}>
            {canResolve ? <ResolveToggle disabled={disabled} onToggle={(resolve) => void onResolve(discussion, resolve).then((ok) => { if (ok) setCollapsedThreads((current) => ({ ...current, [discussion.id]: resolve })) })} resolved={resolved} /> : null}
            <Button
              aria-expanded={!isCollapsed}
              disabled={containsEditingNote || replying}
              onClick={() => preserveScroll(() => setCollapsedThreads((current) => ({ ...current, [discussion.id]: !isCollapsed })))}
            >{isCollapsed ? t('review.discussion.expand', { count: notes.length }) : t('review.discussion.collapse')}</Button>
          </Row>
        </Surface>
      ) : null}
      {!isCollapsed ? <div className={styles.threadBody}><div className={codeContext ? `${styles.threadGrid} ${styles.withCode}` : styles.threadGrid}>
      {/* Narrow threads put the code above the comments; wide ones keep the comments where
          every thread starts and the code on their right, kept in view while reading. */}
      {codeContext ? <Surface divider="bottom" positioned className={styles.code}>{codeContext}</Surface> : null}
      <ol className={styles.notes}>
        {noteRows.map((row, index) => 'hidden' in row ? (
          <Surface renderAs="li" divider="top" positioned className={styles.fold} key={`fold-${row.hidden[0].id}`}>
            <Button
              // The first reply shown takes the focus the button had.
              onClick={() => preserveScroll(() => { setExpandedReplies((current) => ({ ...current, [discussion.id]: true })); setPendingJumpNoteId(row.hidden[0].id) })}
              icon={<UnfoldMoreRoundedIcon />}
            >{t('review.discussion.hiddenReplies', { count: row.hidden.length })}</Button>
          </Surface>
        ) : <NoteItem
          divided={index > 0}
          awards={reactions?.awardsByNote.get(row.note.id)}
          editedAt={reactions?.editedAtByNote ? reactions.editedAtByNote.get(row.note.id) ?? null : row.note.updatedAt !== row.note.createdAt ? row.note.updatedAt : null}
          confirm={confirm}
          currentUserId={currentUserId}
          disabled={disabled}
          editBufferKey={row.note.author.id === currentUserId && !row.note.system ? noteEditBufferKey?.(row.note) ?? JSON.stringify({ noteEdit: row.note.id }) : null}
          editing={editing === row.note.id}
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
          isNew={newIds.has(row.note.id)}
        />)}
      </ol>
      </div></div> : null}
      {/* A folded thread shows only its header; replying starts from the open thread. */}
      {!isCollapsed ? <Surface renderAs={Row} divider="top" className={styles.replyBar} gap={8}>
        {replying ? <div className={styles.replyComposer}>{replyComposer}</div> : (
          <ReplyField className={styles.replyField} disabled={disabled} discussionId={discussion.id} onReply={() => onReply(discussion)} />
        )}
        {notePageCount > 1 ? (
          <Row className={styles.notePager} gap={2}>
            <Button aria-label={t('review.discussion.previousComments', { thread: threadLabel })} disabled={disabled || paginationDisabled || notePage <= 1} onClick={() => preserveScroll(() => setNotePages((current) => ({ ...current, [discussion.id]: notePage - 1 })))}>{t('review.diff.page.previous')}</Button>
            <Meta>{t('review.discussion.commentRange', { start: noteRangeStart(notePage, NOTES_PER_PAGE), end: noteRangeEnd(notePage, NOTES_PER_PAGE, notes.length), total: notes.length })}</Meta>
            <Button aria-label={t('review.discussion.nextComments', { thread: threadLabel })} disabled={disabled || paginationDisabled || notePage >= notePageCount} onClick={() => preserveScroll(() => setNotePages((current) => ({ ...current, [discussion.id]: notePage + 1 })))}>{t('review.diff.page.next')}</Button>
          </Row>
        ) : null}
      </Surface> : null}
    </Surface>
  )
})

const noAwards: readonly AwardEmoji[] = []

/** How long a comment a jump landed on stays lit; the fade in DiscussionList.module.css (.flash) runs as long. */
const FLASH_MS = 2000

interface NoteItemProps {
  awards?: readonly AwardEmoji[]
  confirm: ReturnType<typeof useConfirm>
  currentUserId: string
  disabled: boolean
  /** Drawn with a line above, between it and the row before it in the thread. */
  divided: boolean
  /** When the body was last edited; null if it never was. */
  editedAt?: string | null
  /** Where the text of an edit of the user's own comment is kept; null for the comments of others. */
  editBufferKey: string | null
  editing: boolean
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
  /** Not read when the MR was opened. */
  isNew: boolean
}

/** One comment. Memoized: a change to another comment (its reactions, its edit) does not render this one again. */
const NoteItem = memo(function NoteItem({ awards, confirm, currentUserId, disabled, divided, editBufferKey, editedAt, editing: editRequested, flash, isNew, mentionParticipants, note, onDelete, onEdit, onToggleReaction, onUploadAttachment, reactionsDisabled, sessionId, setEditing, suggestionActions }: NoteItemProps) {
  const t = useT()
  const own = note.author.id === currentUserId
  const editing = editRequested && editBufferKey !== null
  const itemRef = useRef<HTMLLIElement | null>(null)
  const editButtonRef = useRef<HTMLButtonElement | null>(null)
  const closeEditor = (editorHadFocus: boolean) => {
    // Focus goes back to the edit button (or the comment), unless the reader already moved it elsewhere.
    setEditing(null)
    if (editorHadFocus) returnFocus(editButtonRef.current && !editButtonRef.current.disabled ? editButtonRef.current : itemRef.current, itemRef.current)
  }
  return (
    <Surface renderAs="li" divider={divided ? 'top' : undefined} positioned
      className={[styles.note, isNew && styles.newNote, flash && styles.flash].filter(Boolean).join(' ')}
      data-flash={flash || undefined}
      data-note-id={note.id}
      ref={element => {
        itemRef.current = element
        const remove = registerScrollItem(element, 'note:' + note.id)
        return () => { remove?.(); itemRef.current = null }
      }}
      tabIndex={-1}
    >
      <Media line={6}><GitLabUserAvatar sessionId={sessionId} user={note.author} /></Media>
      <div className={styles.noteMain}>
        <Bar className={styles.noteHeader} gap={8}>
          <Row className={styles.noteMeta} gap={8}>
            <ItemTitle size="sm" wrap="anywhere"><GitLabUserLink user={note.author} /></ItemTitle>
            <Meta wrap="anywhere">@{note.author.username}</Meta>
            {own ? <Meta>{t('review.note.own')}</Meta> : null}
            <RelativeTime value={note.createdAt} />
            {/* GitLab keeps created_at on an edit, so the edit's own time is shown beside it. */}
            {editedAt ? <RelativeTime prefix={t('review.note.edited')} value={editedAt} /> : null}
            {isNew ? <Meta tone="primary" weight="bold">{t('review.note.new')}</Meta> : null}
            {editBufferKey !== null && !editing ? <UnsentEditMark bufferKey={editBufferKey} original={note.body} /> : null}
          </Row>
          {own && !note.system ? (
            <Row className={editing ? `${styles.noteActions} ${styles.shown}` : styles.noteActions}>
              <IconButton label={t('review.note.edit', { author: note.author.name, excerpt: plainExcerpt(note.body, 30) })} disabled={disabled} onClick={() => setEditing(note.id)} ref={editButtonRef} tooltip={t('review.note.editTooltip')}><EditOutlinedIcon /></IconButton>
              <IconButton label={t('review.note.delete', { author: note.author.name, excerpt: plainExcerpt(note.body, 30) })} disabled={disabled} onClick={() => void confirm({ cancelLabel: t('review.drafts.delete.cancel'), confirmLabel: t('review.drafts.delete.confirm'), destructive: true, message: plainExcerpt(note.body, 120), title: t('review.note.delete.title') }).then((ok) => { if (ok) void onDelete(note) })} tooltip={t('review.note.deleteTooltip')}><DeleteOutlineRoundedIcon /></IconButton>
            </Row>
          ) : null}
        </Bar>
        {editing ? (
          <CommentEditor kind="note" bufferKey={editBufferKey} disabled={disabled} mentionParticipants={mentionParticipants} original={note.body} onClose={closeEditor} onSave={(body) => onEdit(note, body)} onUploadAttachment={onUploadAttachment} sessionId={sessionId ?? null} />
        ) : <div className={styles.noteBody}><NoteBody actions={suggestionActions} note={note} size="body1" /></div>}
        {!editing && onToggleReaction ? <div className={styles.reactions}><ReactionBar awards={awards ?? noAwards} currentUserId={currentUserId} disabled={reactionsDisabled} label={t('review.note.reactions', { author: note.author.name })} onToggle={(name, add) => onToggleReaction(note, name, add)} /></div> : null}
      </div>
    </Surface>
  )
})

/**
 * Edits an own comment. Its text is kept in the composer buffer, so closing
 * (Esc) or leaving the tab keeps it; cancelling a changed text asks first.
 */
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
