import { useReviewCommands } from './MergeRequestController'
import { ReadView } from '../../components/ReadView'
import { listRead } from '../../components/read'
import { Alert } from '../../ui/Alert'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { useConfirm } from '../../components/feedbackContext'
import { useScrollElement } from '../../ui/useScrollElement'
import { useT } from '../../i18n/useT'
import type { Discussion, Draft, GitLabUser, Note, Position } from '../../types/gitlab'
import { useConnection } from '../connections/connectionContext'
import { revealThread } from './discussionScroll'
import { scrollController } from '../../ui/scrollController'
import { DiscussionCodeProvider } from './discussionCodeProvider'
import { isMissingOlder } from './discussionStatus'
import { DiscussionList, type DiscussionFilter, type NoteReactions, type OlderDiscussions } from './DiscussionList'
import { DiscussionLayout } from './DiscussionLayout'
import { ThreadOutline } from './ThreadOutline'
import type { SuggestionActions } from './SuggestionBlock'
import { DraftList, type DraftStatus } from './DraftList'
import { OutdatedLineComments, type OutdatedLineCommentsProps } from './OutdatedLineComments'
import { LoadingSkeleton } from '../../components/LoadingPanel'
import { ScreenShown } from '../../app/timing/ScreenShown'
import { BufferedReviewComposer } from './BufferedReviewComposer'
import type { LineCommentText } from '../../components/useComposerBuffer'

export function DiscussionTab({ confirmDelete, settled, openingRef, focusNoteId, detachedDiscussionId, projectId, iid, headSha, suggestionUserId, renderCodeContext, awardsByNote, editedAtByNote, reactionsDisabled, attachmentTargetKey, composerKey, replyComposer, currentUserId, mentionParticipants, templateProjectPath, unreadNoteIds, discussionError, older, discussions, draftEditBufferKey, draftEditId, draftError, draftLoading, draftNextPage, draftPage, draftStatuses, drafts, editingNoteId, loading, readingSaved, mutationLocked, mutationPending, noteEditBufferKey, onCancelReply, onDeleteDraft, onEditDraft, onEditingNoteChange, onNextDraftPage, onPrevDraftPage, onPublishAllDrafts, onPublishDraft, onPublishSelectedDrafts, onReply, onSaveDraft, onSelectDraft, onAddReviewers, onSetReviewers, onSetDraftEdit, onSubmitComment, outdatedComments, publishingAll, replyDiscussion, selectedDrafts }: DiscussionTabProps) {
  const t = useT()
  const { session } = useConnection()
  const { onMarkRead, onOpenPosition, onDeleteNote, onEditNote, onResolve, onUploadAttachment, onFocusNoteDone,
    onLoadOlder, onRetryOlder, onApplySuggestion, onOpenSuggestion, onToggleNoteReaction } = useReviewCommands()
  const mutationDisabled = mutationLocked || mutationPending
  const [filter, setFilter] = useState<DiscussionFilter>('all')
  // While a new comment is sent, the composer keeps its place on screen and the comment appears above it,
  // instead of pushing the composer down. The place is released once a note not there at the post has been shown:
  // the refresh the post waits for ends when the threads are read, but React shows them later, in a transition.
  // A failed post, or the reader scrolling meanwhile, releases it too.
  const composerRef = useRef<HTMLDivElement | null>(null)
  const composerScroll = useScrollElement()
  const composerInput = useRef<{ focus: () => void } | null>(null)
  const composerPinRef = useRef<{ release: () => void; noteIds: Set<string> } | null>(null)
  const releaseComposer = () => {
    composerPinRef.current?.release()
    composerPinRef.current = null
  }
  const submitFromComposer: typeof onSubmitComment = async (...args) => {
    releaseComposer()
    const composer = composerRef.current
    const host = composerScroll?.current
    if (composer && host) {
      const noteIds = new Set(discussions.flatMap((discussion) => discussion.notes.map((note) => note.id)))
      const controller = scrollController(host)
      const unregister = controller.register('composer', composer)
      const anchor = controller.anchorAt('composer', composer)
      controller.hold(anchor)
      composerPinRef.current = { noteIds, release: () => { controller.release(anchor); unregister() } }
    }
    return onSubmitComment(...args).then(success => {
      if (!success) releaseComposer()
      return success
    }, error => { releaseComposer(); throw error })
  }
  useLayoutEffect(() => {
    const pinned = composerPinRef.current
    if (!pinned) return
    if (discussions.some((discussion) => discussion.notes.some((note) => !pinned.noteIds.has(note.id)))) releaseComposer()
  }, [discussions])
  useEffect(() => releaseComposer, [])
  const listSuggestionActions: SuggestionActions | undefined = suggestionUserId ? {
    currentUserId: suggestionUserId, headSha, disabled: mutationDisabled,
    onApply: onApplySuggestion, onOpenInGitLab: onOpenSuggestion,
  } : undefined
  const reactions: NoteReactions = { awardsByNote, editedAtByNote, disabled: reactionsDisabled, onToggle: onToggleNoteReaction }
  const listOlder = { ...older, onLoad: onLoadOlder, onRetry: onRetryOlder }
  const openThread = (discussionId: string) => {
    const host = composerScroll?.current
    if (host) revealThread(host, discussionId)
  }
  // Outside the render callback below, so it stays the same function between renders.
  const shownSize = () => ({ threads: discussions.length })
  return (
    <DiscussionCodeProvider discussions={discussions} headSha={headSha} iid={iid} projectId={projectId} sessionId={session?.id ?? null}>
    <DiscussionLayout
      composer={(
        <div ref={composerRef}><BufferedReviewComposer focusRef={composerInput} onUploadAttachment={onUploadAttachment} attachmentTargetKey={`${attachmentTargetKey}:${composerKey}`} enableMentions={Boolean(currentUserId)} key={composerKey} mentionParticipants={mentionParticipants} templateProjectPath={templateProjectPath} bufferKey={composerKey} disabled={mutationLocked} onCancelReply={onCancelReply} onClearPosition={() => undefined} onAddReviewers={onAddReviewers} onSaveDraft={onSaveDraft} onSetReviewers={onSetReviewers} onSubmitComment={submitFromComposer} pending={mutationPending} /></div>
      )}
      navigator={discussions.length ? <ThreadOutline discussions={discussions} filter={filter} olderNotLoaded={isMissingOlder(older)} onSelect={openThread} unreadNoteIds={unreadNoteIds} /> : null}
      side={<><OutdatedLineComments {...outdatedComments} onMoveToNewComment={(comment) => void outdatedComments.onMoveToNewComment(comment).then((moved) => { if (moved) composerInput.current?.focus() })} /><ReadView state={listRead(drafts, draftLoading, draftError)}
        failed={error => <Alert tone="danger">{t('mergeRequest.drafts.loadFailed', { error: error.message })}</Alert>}
        warning={error => <Alert tone="warning">{t('mergeRequest.drafts.refreshFailed', { error: error.message })}</Alert>}>
        {() => <DraftList disabled={mutationDisabled} onUploadAttachment={onUploadAttachment} draftEditBufferKey={draftEditBufferKey} draftEditId={draftEditId} mentionParticipants={mentionParticipants} drafts={drafts} nextPage={draftNextPage} page={draftPage} publishingAll={publishingAll} statuses={draftStatuses} selected={selectedDrafts} confirmDelete={confirmDelete} onDelete={onDeleteDraft} onEdit={onEditDraft} onNextPage={onNextDraftPage} onOpenPosition={onOpenPosition} onPrevPage={onPrevDraftPage} onPublish={onPublishDraft} onPublishAll={onPublishAllDrafts} onPublishSelected={onPublishSelectedDrafts} onSelect={onSelectDraft} onSetEdit={onSetDraftEdit} sessionId={session?.id ?? null} />}
      </ReadView></>}
      threads={<ReadView state={listRead(discussions, loading, discussionError)}
        failed={error => <Alert tone="danger">{error.message}</Alert>}
        warning={error => <Alert tone="warning">{t('mergeRequest.detail.discussionRefreshFailed', { error: error.message })}</Alert>}
        loading={<LoadingSkeleton label={t('mergeRequest.detail.discussionLoading')} readingSaved={readingSaved} variant="discussion" />}>
        {() => <div><ScreenShown content="discussion" size={shownSize} /><DiscussionList settled={settled} openingRef={openingRef} filter={filter} onFilterChange={setFilter} focusNoteId={focusNoteId} detachedDiscussionId={detachedDiscussionId} onFocusNoteDone={onFocusNoteDone} onUploadAttachment={onUploadAttachment} projectId={projectId} iid={iid} headSha={headSha} reactions={reactions} editingNoteId={editingNoteId} mentionParticipants={mentionParticipants} noteEditBufferKey={noteEditBufferKey} onEditingNoteChange={onEditingNoteChange} older={listOlder} renderCodeContext={renderCodeContext} sessionId={session?.id ?? null} unreadNoteIds={unreadNoteIds} onMarkRead={onMarkRead} onOpenPosition={onOpenPosition} replyComposer={replyComposer} replyDiscussionId={replyDiscussion?.id} currentUserId={currentUserId} disabled={mutationDisabled} discussions={discussions} confirmDelete={confirmDelete} onDelete={onDeleteNote} onEdit={onEditNote} onReply={onReply} onResolve={onResolve} suggestionActions={listSuggestionActions} /></div>}
      </ReadView>}
    />
    </DiscussionCodeProvider>
  )
}

interface DiscussionTabProps {
  confirmDelete: ReturnType<typeof useConfirm>
  openingRef: React.RefObject<HTMLElement | null>
  iid: string
  projectId: string
  headSha?: string
  suggestionUserId?: string
  renderCodeContext?: (position: Position) => React.ReactNode
  awardsByNote: NoteReactions['awardsByNote']
  editedAtByNote: NoteReactions['editedAtByNote']
  reactionsDisabled: boolean
  attachmentTargetKey: string
  unreadNoteIds: string[]
  composerKey: string
  /** The editor of the reply being written in a thread, if any. */
  replyComposer: React.ReactNode
  currentUserId: string
  /** The discussion has loaded and been placed at its opening position. */
  settled: boolean
  focusNoteId?: string
  /** The linked comment's thread, read on its own and shown above the threads read with older pages between. */
  detachedDiscussionId?: string
  mentionParticipants: GitLabUser[]
  /** Sets these people as the reviewers; set while the MR has no reviewers. */
  onAddReviewers?: (users: GitLabUser[]) => void
  /** Opens the reviewer editor; set while the MR has no reviewers. */
  onSetReviewers?: () => void
  /** The project whose comment templates the composer offers. */
  templateProjectPath?: string
  discussionError: Error | null
  older: Omit<OlderDiscussions, 'onLoad' | 'onRetry'>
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
  /** The unsent line comments of older versions; moving one to the new comment leaves the caret there. */
  outdatedComments: Omit<OutdatedLineCommentsProps, 'onMoveToNewComment'> & { onMoveToNewComment: (comment: LineCommentText) => Promise<boolean> }
  publishingAll: boolean
  loading: boolean
  readingSaved: boolean
  mutationLocked: boolean
  mutationPending: boolean
  onCancelReply: () => void
  onDeleteDraft: (draft: Draft) => Promise<boolean>
  onEditDraft: (draft: Draft, body: string) => Promise<boolean>
  onNextDraftPage: () => void
  onPublishDraft: (draft: Draft) => Promise<boolean>
  onPublishSelectedDrafts: () => Promise<void>
  onPublishAllDrafts: () => Promise<void>
  onReply: (discussion: Discussion) => void
  onSaveDraft: (body: string, position?: Position) => Promise<boolean>
  onSelectDraft: (id: string) => void
  onSetDraftEdit: (draftId: string | null) => void
  onSubmitComment: (body: string, thread: boolean, position?: Position) => Promise<boolean>
  replyDiscussion: Discussion | null
  selectedDrafts: string[]
}
