import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import { Activity } from 'react'

import { renderWithQueries as render } from '../../test/renderWithQueries'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { Discussion, GitLabUser, Note } from '../../types/gitlab'
import type { Position } from '../../types/gitlab'
import { DiscussionList, type NoteReactions, type OlderDiscussions } from './DiscussionList'
import { clearComposerBufferStore } from './useComposerBuffer'

const currentUser: GitLabUser = { id: 'user-1', name: '自分', username: 'reviewer' }
const otherUser: GitLabUser = { id: 'user-2', name: '他の人', username: 'colleague' }

function createNote(id: string, author: GitLabUser, overrides: Partial<Note> = {}): Note {
  return {
    author,
    body: `${id} の本文`,
    createdAt: '2026-01-01T00:00:00.000Z',
    id,
    position: null,
    resolvable: false,
    resolved: false,
    system: false,
    ...overrides,
  }
}

function createDiscussion(notes: Note[], id = 'discussion-1'): Discussion {
  return { id, individualNote: false, notes }
}

function renderList(
  discussions: Discussion[],
  callbacks: {
    onDelete?: (note: Note) => Promise<boolean>
    onEdit?: (note: Note, body: string) => Promise<boolean>
    onMarkRead?: (notes: Note[]) => void
    onOpenPosition?: (position: Position) => void
    onReply?: (discussion: Discussion) => void
    onResolve?: (discussion: Discussion, resolved: boolean) => Promise<boolean>
    reactions?: NoteReactions
    replyDiscussionId?: string
    unreadNoteIds?: string[]
  } = {},
) {
  return render(
    <DiscussionList
      currentUserId={currentUser.id}
      discussions={discussions}
      onMarkRead={callbacks.onMarkRead}
      onOpenPosition={callbacks.onOpenPosition}
      reactions={callbacks.reactions}
      replyDiscussionId={callbacks.replyDiscussionId}
      unreadNoteIds={callbacks.unreadNoteIds}
      onDelete={callbacks.onDelete ?? vi.fn().mockResolvedValue(true)}
      onEdit={callbacks.onEdit ?? vi.fn().mockResolvedValue(true)}
      onReply={callbacks.onReply ?? vi.fn()}
      onResolve={callbacks.onResolve ?? vi.fn().mockResolvedValue(true)}
    />,
  )
}

describe('DiscussionList note ownership and resolution', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    globalThis.confirm = vi.fn(() => true)
    clearComposerBufferStore()
  })

  it('keeps an edit closed with Esc, also after the list unmounts, and saves it with Ctrl+Enter', async () => {
    const owned = createNote('owned', currentUser, { body: '元の本文' })
    const onEdit = vi.fn().mockResolvedValue(true)
    const first = renderList([createDiscussion([owned])], { onEdit })

    fireEvent.click(screen.getByRole('button', { name: '自分のコメント「元の本文」を編集' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'コメントを編集' }), { target: { value: '書きかけの修正' } })
    fireEvent.keyDown(screen.getByRole('textbox', { name: 'コメントを編集' }), { key: 'Escape' })
    expect(screen.queryByRole('textbox', { name: 'コメントを編集' })).not.toBeInTheDocument()
    first.unmount()

    // Leaving the tab unmounts the list; the edit text is kept like a new comment's.
    renderList([createDiscussion([owned])], { onEdit })
    fireEvent.click(screen.getByRole('button', { name: '自分のコメント「元の本文」を編集' }))
    expect(screen.getByRole('textbox', { name: 'コメントを編集' })).toHaveValue('書きかけの修正')
    fireEvent.keyDown(screen.getByRole('textbox', { name: 'コメントを編集' }), { ctrlKey: true, key: 'Enter' })

    await waitFor(() => expect(onEdit).toHaveBeenCalledWith(owned, '書きかけの修正'))
    await waitFor(() => expect(screen.queryByRole('textbox', { name: 'コメントを編集' })).not.toBeInTheDocument())
  })

  it('asks before cancelling a changed edit and before deleting', async () => {
    const owned = createNote('owned', currentUser, { body: '元の本文' })
    const onDelete = vi.fn().mockResolvedValue(true)
    globalThis.confirm = vi.fn(() => false)
    renderList([createDiscussion([owned])], { onDelete })

    fireEvent.click(screen.getByRole('button', { name: '自分のコメント「元の本文」を編集' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'コメントを編集' }), { target: { value: '変更あり' } })
    fireEvent.click(screen.getByRole('button', { name: '取消' }))
    await waitFor(() => expect(globalThis.confirm).toHaveBeenCalledTimes(1))
    expect(screen.getByRole('textbox', { name: 'コメントを編集' })).toHaveValue('変更あり')

    fireEvent.click(screen.getByRole('button', { name: '自分のコメント「元の本文」を削除' }))
    await waitFor(() => expect(globalThis.confirm).toHaveBeenCalledTimes(2))
    expect(onDelete).not.toHaveBeenCalled()
  })

  it('shows edit/delete controls for an owned reply, but hides them for other authors', () => {
    const ownedReply = createNote('reply-owned', currentUser)
    const otherRoot = createNote('root-other', otherUser)
    const otherReply = createNote('reply-other', otherUser)

    renderList([createDiscussion([otherRoot, ownedReply, otherReply])])

    expect(screen.getByRole('button', { name: '自分のコメント「reply-owned の本文」を編集' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '自分のコメント「reply-owned の本文」を削除' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '他の人のコメント「root-other の本文」を編集' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '他の人のコメント「root-other の本文」を削除' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '他の人のコメント「reply-other の本文」を編集' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '他の人のコメント「reply-other の本文」を削除' })).not.toBeInTheDocument()
  })

  it('shows when an edited comment was saved, not only when it was first posted', () => {
    const edited = createNote('edited', currentUser, { createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:06:00.000Z' })

    const { container } = renderList([createDiscussion([edited])])

    expect(container.querySelector('time[datetime="2026-01-01T00:00:00.000Z"]')).toBeInTheDocument()
    expect(container.querySelector('time[datetime="2026-01-01T00:06:00.000Z"]')).toHaveTextContent(/^編集済み /)
  })

  it('marks a comment edited only when its body was edited, not when a reaction or a resolve moved updated_at', () => {
    // GitLab's REST updated_at moves on reactions and resolves too; the edit time comes with the reactions.
    const reacted = createNote('reacted', currentUser, { updatedAt: '2026-01-01T00:03:00.000Z' })
    const edited = createNote('edited', currentUser, { updatedAt: '2026-01-01T00:09:00.000Z' })
    const reactions: NoteReactions = { awardsByNote: new Map(), disabled: false, editedAtByNote: new Map([['reacted', null], ['edited', '2026-01-01T00:06:00.000Z']]), onToggle: vi.fn() }

    const { container } = renderList([createDiscussion([reacted, edited])], { reactions })

    expect(screen.getAllByText(/編集済み/)).toHaveLength(1)
    expect(container.querySelector('li[data-note-id="edited"] time[datetime="2026-01-01T00:06:00.000Z"]')).toHaveTextContent(/^編集済み /)
    expect(container.querySelector('li[data-note-id="reacted"]')).not.toHaveTextContent('編集済み')
  })

  it('passes the edited reply body and note to onEdit', async () => {
    const ownedReply = createNote('reply-owned', currentUser, { body: '元の返信' })
    const onEdit = vi.fn().mockResolvedValue(true)
    renderList([createDiscussion([createNote('root-other', otherUser), ownedReply])], { onEdit })

    fireEvent.click(screen.getByRole('button', { name: '自分のコメント「元の返信」を編集' }))
    fireEvent.change(screen.getByRole('textbox'), { target: { value: '更新した返信' } })
    fireEvent.click(screen.getByRole('button', { name: '保存' }))

    await waitFor(() => expect(onEdit).toHaveBeenCalledWith(ownedReply, '更新した返信'))
  })

  it('shows resolve for partially unresolved notes and reopen when all are resolved', async () => {
    const resolvedRoot = createNote('root', otherUser, { resolvable: true, resolved: true })
    const unresolvedReply = createNote('reply', currentUser, { resolvable: true, resolved: false })
    const systemNote = createNote('system', otherUser, { resolvable: false, resolved: false, system: true })
    const discussion = createDiscussion([resolvedRoot, unresolvedReply, systemNote])
    const onResolve = vi.fn().mockResolvedValue(true)
    const view = renderList([discussion], { onResolve })

    fireEvent.click(screen.getByRole('button', { name: /: 解決する$/u }))
    await waitFor(() => expect(onResolve).toHaveBeenCalledWith(discussion, true))
    expect(screen.queryByRole('button', { name: /: 未解決に戻す$/u })).not.toBeInTheDocument()

    onResolve.mockClear()
    const allResolved = createDiscussion([
      { ...resolvedRoot, resolved: true },
      { ...unresolvedReply, resolved: true },
      systemNote,
    ])
    view.rerender(
      <DiscussionList
        currentUserId={currentUser.id}
        discussions={[allResolved]}
        onDelete={vi.fn().mockResolvedValue(true)}
        onEdit={vi.fn().mockResolvedValue(true)}
        onReply={vi.fn()}
        onResolve={onResolve}
      />,
    )

    expect(screen.getByRole('button', { name: /: 未解決に戻す$/u })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /: 解決する$/u })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /: 未解決に戻す$/u }))
    await waitFor(() => expect(onResolve).toHaveBeenCalledWith(allResolved, false))
  })

  it('hides system-only discussions and shows the comment-specific empty state', () => {
    const historyOnly = createDiscussion([
      createNote('history-only', otherUser, { body: '表示してはいけない履歴', system: true }),
    ])

    renderList([historyOnly])

    expect(screen.getByText('表示できるコメントはありません。')).toBeInTheDocument()
    expect(screen.queryByText('表示してはいけない履歴')).not.toBeInTheDocument()
    expect(screen.queryByText(/議論 \d/)).not.toBeInTheDocument()
    expect(screen.queryByText(/ノート \d/)).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '次の議論ページ' })).not.toBeInTheDocument()
  })

  it('hides history in mixed discussions and sends the original discussion to actions', async () => {
    const history = createNote('history-first', otherUser, { body: '表示してはいけない履歴', system: true })
    const comment = createNote('visible-comment', otherUser, { resolvable: true })
    const discussion = createDiscussion([history, comment])
    const onReply = vi.fn()
    const onResolve = vi.fn().mockResolvedValue(true)

    renderList([discussion], { onReply, onResolve })

    expect(screen.getByText('visible-comment の本文')).toBeInTheDocument()
    expect(screen.queryByText('表示してはいけない履歴')).not.toBeInTheDocument()
    expect(screen.queryByText('システム')).not.toBeInTheDocument()
    expect(screen.queryByText(/1–1 \/ 1/)).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '他の人のスレッドの次のコメント' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '次の議論ページ' })).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '返信' }))
    await waitFor(() => expect(onReply).toHaveBeenCalledWith(discussion))
    fireEvent.click(screen.getByRole('button', { name: /: 解決する$/u }))
    await waitFor(() => expect(onResolve).toHaveBeenCalledWith(discussion, true))
  })

  it('shows every loaded discussion with comments and hides history-only threads', () => {
    const comments = Array.from({ length: 21 }, (_, index) => createDiscussion([
      createNote(`comment-${index + 1}`, otherUser),
    ], `comment-discussion-${index + 1}`))
    const history = Array.from({ length: 25 }, (_, index) => createDiscussion([
      createNote(`history-${index + 1}`, otherUser, { body: `隠す履歴 ${index + 1}`, system: true }),
    ], `history-discussion-${index + 1}`))

    renderList([...history, ...comments])

    expect(screen.getByText('comment-1 の本文')).toBeInTheDocument()
    expect(screen.getByText('comment-21 の本文')).toBeInTheDocument()
    expect(screen.queryByText('隠す履歴 1')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '次の議論ページ' })).not.toBeInTheDocument()
  })

  it('does not count hidden history notes toward note pagination', () => {
    const visibleNotes = [createNote('comment-root', otherUser), createNote('comment-reply', currentUser)]
    const historyNotes = Array.from({ length: 60 }, (_, index) => createNote(`history-note-${index + 1}`, otherUser, {
      body: `隠すノート ${index + 1}`,
      system: true,
    }))

    renderList([createDiscussion([...historyNotes, ...visibleNotes])])

    expect(screen.getByText('comment-root の本文')).toBeInTheDocument()
    expect(screen.getByText('comment-reply の本文')).toBeInTheDocument()
    expect(screen.queryByText('隠すノート 1')).not.toBeInTheDocument()
    expect(screen.queryByText(/1–2 \/ 2/)).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '他の人のスレッドの次のコメント' })).not.toBeInTheDocument()
  })

  it('filters resolved discussions and keeps their collapsed comments expandable', () => {
    const resolved = createDiscussion([createNote('resolved-note', otherUser, { resolvable: true, resolved: true })], 'resolved')
    const unresolved = createDiscussion([createNote('unresolved-note', otherUser, { resolvable: true })], 'unresolved')

    renderList([resolved, unresolved])

    expect(screen.queryByText('resolved-note の本文')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: '表示 · 1件' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '未解決' }))
    expect(screen.queryByText('resolved-note の本文')).not.toBeInTheDocument()
    expect(screen.getByText('unresolved-note の本文')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'すべて' }))
    fireEvent.click(screen.getByRole('button', { name: '表示 · 1件' }))
    expect(screen.getByText('resolved-note の本文')).toBeInTheDocument()
  })

  it('folds an open thread when a refetch shows that someone else resolved it', () => {
    const open = createDiscussion([createNote('open-root', otherUser, { resolvable: true })], 'open')
    const view = renderList([open])
    expect(screen.getByText('open-root の本文')).toBeInTheDocument()

    const resolvedElsewhere = createDiscussion([createNote('open-root', otherUser, { resolvable: true, resolved: true })], 'open')
    view.rerender(<DiscussionList currentUserId={currentUser.id} discussions={[resolvedElsewhere]} onDelete={vi.fn()} onEdit={vi.fn()} onReply={vi.fn()} onResolve={vi.fn()} />)
    expect(screen.queryByText('open-root の本文')).not.toBeInTheDocument()
  })

  it('shows a saved edit at once and returns focus to the edit button after closing', async () => {
    const owned = createNote('owned', currentUser, { body: '元の本文' })
    renderList([createDiscussion([owned])])

    fireEvent.click(screen.getByRole('button', { name: '自分のコメント「元の本文」を編集' }))
    fireEvent.keyDown(screen.getByRole('textbox', { name: 'コメントを編集' }), { key: 'Escape' })
    expect(screen.getByRole('button', { name: '自分のコメント「元の本文」を編集' })).toHaveFocus()

    fireEvent.click(screen.getByRole('button', { name: '自分のコメント「元の本文」を編集' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'コメントを編集' }), { target: { value: '直した本文' } })
    fireEvent.keyDown(screen.getByRole('textbox', { name: 'コメントを編集' }), { ctrlKey: true, key: 'Enter' })
    await waitFor(() => expect(screen.queryByRole('textbox', { name: 'コメントを編集' })).not.toBeInTheDocument())
    // GitLab's copy has not been refetched yet; the saved text shows meanwhile.
    expect(screen.getByText('直した本文')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '自分のコメント「直した本文」を編集' })).toHaveFocus()
  })

  it('folds and reopens any thread, but not a single plain comment', () => {
    const thread = createDiscussion([createNote('thread-root', otherUser, { resolvable: true }), createNote('thread-reply', currentUser, { resolvable: true })], 'thread')
    const plain = createDiscussion([createNote('plain-note', otherUser)], 'plain')

    renderList([thread, plain])

    expect(screen.getByText('thread-reply の本文')).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: '折りたたむ' })).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: '折りたたむ' }))
    expect(screen.queryByText('thread-reply の本文')).not.toBeInTheDocument()
    expect(screen.getByText('plain-note の本文')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '表示 · 2件' }))
    expect(screen.getByText('thread-reply の本文')).toBeInTheDocument()
  })

  it('folds the replies between a long thread’s first comment and its latest ones, keeping unread replies in view', () => {
    const notes = Array.from({ length: 10 }, (_, index) => createNote(`long-${index + 1}`, otherUser))

    renderList([createDiscussion(notes)], { unreadNoteIds: ['long-5'] })

    const shown = () => Array.from(document.querySelectorAll('[data-note-id]'), (element) => element.getAttribute('data-note-id'))
    expect(shown()).toEqual(['long-1', 'long-5', 'long-8', 'long-9', 'long-10'])
    expect(screen.getByRole('button', { name: '3件の返信を表示' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '2件の返信を表示' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '3件の返信を表示' }))
    expect(shown()).toEqual(notes.map((note) => note.id))
    expect(document.activeElement).toHaveAttribute('data-note-id', 'long-2')
  })

  it('shows a single reply rather than fold it', () => {
    renderList([createDiscussion(Array.from({ length: 5 }, (_, index) => createNote(`short-${index + 1}`, otherUser)))])

    expect(document.querySelectorAll('[data-note-id]')).toHaveLength(5)
    expect(screen.queryByRole('button', { name: /件の返信を表示/ })).not.toBeInTheDocument()
  })

  it('jumps to the chronologically earliest unread and latest notes across loaded pages', () => {
    const discussions = Array.from({ length: 21 }, (_, index) => createDiscussion([
      createNote(`dated-${index + 1}`, otherUser, {
        createdAt: new Date(Date.UTC(2026, 0, index + 1)).toISOString(),
        resolvable: true,
      }),
    ], `dated-discussion-${index + 1}`))
    discussions[0] = createDiscussion([
      createNote('chronologically-latest', otherUser, { createdAt: '2026-04-01T00:00:00.000Z', resolvable: true }),
    ], 'dated-discussion-1')
    const onMarkRead = vi.fn()

    renderList(discussions, { onMarkRead, unreadNoteIds: ['dated-21', 'chronologically-latest'] })

    fireEvent.click(screen.getByRole('button', { name: /未読へ/ }))
    expect(screen.getByText('dated-21 の本文')).toBeInTheDocument()
    expect(document.activeElement).toHaveAttribute('data-note-id', 'dated-21')

    fireEvent.click(screen.getByRole('button', { name: '最新へ' }))
    expect(screen.getByText('chronologically-latest の本文')).toBeInTheDocument()
    expect(document.activeElement).toHaveAttribute('data-note-id', 'chronologically-latest')
  })

  it('lights the comment a jump lands on for a moment, moving to the next one jumped to', () => {
    vi.useFakeTimers()
    try {
      const discussions = [
        createDiscussion([createNote('older', otherUser, { createdAt: '2026-01-01T00:00:00.000Z' })], 'discussion-older'),
        createDiscussion([createNote('newest', otherUser, { createdAt: '2026-02-01T00:00:00.000Z' })], 'discussion-newest'),
      ]
      const { container } = renderList(discussions, { unreadNoteIds: ['older'] })
      const lit = () => [...container.querySelectorAll('[data-flash]')].map((item) => item.getAttribute('data-note-id'))
      expect(lit()).toEqual([])

      fireEvent.click(screen.getByRole('button', { name: /未読へ/ }))
      expect(lit()).toEqual(['older'])
      act(() => vi.advanceTimersByTime(1000))
      fireEvent.click(screen.getByRole('button', { name: '最新へ' }))
      expect(lit()).toEqual(['newest'])

      act(() => vi.advanceTimersByTime(1999))
      expect(lit()).toEqual(['newest'])
      act(() => vi.advanceTimersByTime(1))
      expect(lit()).toEqual([])
    } finally {
      vi.useRealTimers()
    }
  })

  it('marks every loaded note read, including other note pages and collapsed resolved threads', () => {
    const notes = Array.from({ length: 61 }, (_, index) => createNote(`read-${index + 1}`, otherUser))
    const resolvedNotes = [
      createNote('resolved-1', otherUser, { resolvable: true, resolved: true }),
      createNote('resolved-2', otherUser, { resolvable: true, resolved: true }),
    ]
    const onMarkRead = vi.fn()
    renderList([createDiscussion(notes), createDiscussion(resolvedNotes, 'resolved-discussion')], { onMarkRead, unreadNoteIds: ['resolved-2'] })

    fireEvent.click(screen.getByRole('button', { name: '読み込み済みを既読' }))

    expect(onMarkRead).toHaveBeenCalledTimes(1)
    expect(onMarkRead.mock.calls[0][0].map((note: Note) => note.id)).toEqual([...notes, ...resolvedNotes].map((note) => note.id))
  })

  it('sends a positioned comment location to the diff navigation callback', () => {
    const position: Position = { baseSha: 'base', headSha: 'head', newLine: 7, newPath: 'src/file.ts', oldPath: 'src/file.ts', positionType: 'text', startSha: 'start' }
    const note = createNote('positioned', otherUser, { position })
    const onOpenPosition = vi.fn()
    renderList([createDiscussion([note])], { onOpenPosition })

    fireEvent.click(screen.getByRole('button', { name: '差分へ移動: src/file.ts:7' }))

    expect(onOpenPosition).toHaveBeenCalledWith(position)
  })

  it('keeps the filter fixed while editing or replying to a discussion', () => {
    const discussion = createDiscussion([createNote('reply-target', otherUser)], 'target')
    const view = renderList([discussion], { replyDiscussionId: discussion.id })

    expect(screen.getByRole('button', { name: 'すべて' })).toBeDisabled()
    expect(screen.getByRole('button', { name: '未解決' })).toBeDisabled()
    view.unmount()

    renderList([createDiscussion([createNote('owned-note', currentUser)], 'owned')])
    fireEvent.click(screen.getByRole('button', { name: '自分のコメント「owned-note の本文」を編集' }))
    expect(screen.getByRole('button', { name: 'すべて' })).toBeDisabled()
    expect(screen.getByRole('button', { name: '未解決' })).toBeDisabled()
  })

  it('offers older discussions below a thread read on its own, between it and the loaded ones', () => {
    const discussions = [createDiscussion([createNote('linked-note', otherUser)], 'linked'), createDiscussion([createNote('newest-page-note', otherUser)], 'newest')]
    render(
      <DiscussionList currentUserId={currentUser.id} detachedDiscussionId="linked" discussions={discussions} older={{ error: null, hasOlder: true, limitReached: false, loading: false, onLoad: vi.fn(), onRetry: vi.fn() }} onDelete={vi.fn()} onEdit={vi.fn()} onReply={vi.fn()} onResolve={vi.fn()} />,
    )
    const [linked, newest] = screen.getAllByRole('article')
    const load = screen.getByRole('button', { name: '以前の議論を読み込む' })
    expect(linked.compareDocumentPosition(load) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(newest.compareDocumentPosition(load) & Node.DOCUMENT_POSITION_PRECEDING).toBeTruthy()
  })

  it('offers older discussions above the loaded ones and reports loading, errors and the limit', () => {
    const discussions = [createDiscussion([createNote('newest-page-note', otherUser)], 'newest')]
    const onLoad = vi.fn()
    const onRetry = vi.fn()
    const older: OlderDiscussions = { error: null, hasOlder: true, limitReached: false, loading: false, onLoad, onRetry }
    const view = render(
      <DiscussionList currentUserId={currentUser.id} discussions={discussions} older={older} onDelete={vi.fn()} onEdit={vi.fn()} onReply={vi.fn()} onResolve={vi.fn()} />,
    )
    const rerender = (next: typeof older) => view.rerender(
      <DiscussionList currentUserId={currentUser.id} discussions={discussions} older={next} onDelete={vi.fn()} onEdit={vi.fn()} onReply={vi.fn()} onResolve={vi.fn()} />,
    )

    fireEvent.click(screen.getByRole('button', { name: '以前の議論を読み込む' }))
    expect(onLoad).toHaveBeenCalledTimes(1)

    rerender({ ...older, loading: true })
    expect(screen.getByRole('status')).toHaveTextContent('以前の議論を読み込み中…')

    rerender({ ...older, error: 'network down' })
    expect(screen.getByText('以前の議論を読み込めませんでした: network down')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '再試行' }))
    expect(onRetry).toHaveBeenCalledTimes(1)

    rerender({ ...older, hasOlder: false, limitReached: true })
    expect(screen.getByText('読み込み上限に達しました。これより前の議論はGitLabで確認してください。')).toBeInTheDocument()
    expect(screen.getByText('newest-page-note の本文')).toBeInTheDocument()
  })

  it('limits notes to fifty rows and makes the final note page reachable', () => {
    const notes = Array.from({ length: 200 }, (_, index) => createNote(`note-${index + 1}`, otherUser))
    const discussion = createDiscussion(notes)

    renderList([discussion])

    expect(screen.getByText('note-1 の本文')).toBeInTheDocument()
    expect(screen.queryByText('note-51 の本文')).not.toBeInTheDocument()
    expect(screen.getByText('コメント 1–50 / 200')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '返信' })).toBeInTheDocument()

    const nextPage = screen.getByRole('button', { name: '他の人のスレッドの次のコメント' })
    fireEvent.click(nextPage)
    fireEvent.click(nextPage)
    fireEvent.click(nextPage)

    expect(screen.queryByText('note-1 の本文')).not.toBeInTheDocument()
    expect(screen.getByText('note-151 の本文')).toBeInTheDocument()
    expect(screen.getByText('note-200 の本文')).toBeInTheDocument()
    expect(screen.getByText('コメント 151–200 / 200')).toBeInTheDocument()
    expect(nextPage).toBeDisabled()
  })

  it('preserves edited text when save fails', async () => {
    const ownedNote = createNote('owned-note', currentUser, { body: '編集前の本文' })
    const discussions = [
      createDiscussion([ownedNote], 'discussion-1'),
      ...Array.from({ length: 20 }, (_, index) => createDiscussion([createNote(`other-${index + 1}`, otherUser)], `discussion-${index + 2}`)),
    ]
    const onEdit = vi.fn().mockRejectedValue(new Error('private save failure'))

    renderList(discussions, { onEdit })

    fireEvent.click(screen.getByRole('button', { name: '自分のコメント「編集前の本文」を編集' }))

    const editor = screen.getByRole('textbox')
    fireEvent.change(editor, { target: { value: '編集後も残る本文' } })
    fireEvent.click(screen.getByRole('button', { name: '保存' }))

    await waitFor(() => expect(onEdit).toHaveBeenCalledWith(ownedNote, '編集後も残る本文'))
    expect(screen.getByRole('textbox')).toHaveValue('編集後も残る本文')

    fireEvent.click(screen.getByRole('button', { name: '取消' }))
    await waitFor(() => expect(screen.queryByRole('textbox')).not.toBeInTheDocument())
  })

  it('follows shrinking discussions and clamps the note page when notes shrink', () => {
    const discussions = Array.from({ length: 41 }, (_, index) => {
      const discussionNumber = index + 1
      return createDiscussion([createNote(`discussion-${discussionNumber}-note`, otherUser)], `discussion-${discussionNumber}`)
    })
    const view = renderList(discussions)
    expect(screen.getByText('discussion-41-note の本文')).toBeInTheDocument()

    const shrunkDiscussions = discussions.slice(0, 3)
    view.rerender(
      <DiscussionList
        currentUserId={currentUser.id}
        discussions={shrunkDiscussions}
        onDelete={vi.fn().mockResolvedValue(true)}
        onEdit={vi.fn().mockResolvedValue(true)}
        onReply={vi.fn()}
        onResolve={vi.fn().mockResolvedValue(true)}
      />,
    )

    expect(screen.getByText('discussion-1-note の本文')).toBeInTheDocument()
    expect(screen.getByText('discussion-3-note の本文')).toBeInTheDocument()
    expect(screen.queryByText('discussion-41-note の本文')).not.toBeInTheDocument()
    expect(screen.queryByText('議論 1–3 / 3')).not.toBeInTheDocument()

    const manyNotes = Array.from({ length: 101 }, (_, index) => createNote(`shrinking-note-${index + 1}`, otherUser))
    const notesView = renderList([createDiscussion(manyNotes)])
    const noteNextPage = screen.getByRole('button', { name: '他の人のスレッドの次のコメント' })
    fireEvent.click(noteNextPage)
    fireEvent.click(noteNextPage)

    notesView.rerender(
      <DiscussionList
        currentUserId={currentUser.id}
        discussions={[createDiscussion([manyNotes[0]])]}
        onDelete={vi.fn().mockResolvedValue(true)}
        onEdit={vi.fn().mockResolvedValue(true)}
        onReply={vi.fn()}
        onResolve={vi.fn().mockResolvedValue(true)}
      />,
    )

    expect(screen.getByText('shrinking-note-1 の本文')).toBeInTheDocument()
    expect(screen.queryByText('shrinking-note-101 の本文')).not.toBeInTheDocument()
  })
})

describe('DiscussionList code beside line comments', () => {
  it('shows the code of an open line thread and loads none for a folded one', () => {
    const at = (newLine: number): Position => ({ baseSha: 'base', headSha: 'head', newLine, newPath: 'src/a.ts', oldPath: 'src/a.ts', positionType: 'text', startSha: 'base' })
    const open = createDiscussion([createNote('open-note', otherUser, { position: at(3), resolvable: true })], 'open')
    const folded = createDiscussion([createNote('folded-note', otherUser, { position: at(9), resolvable: true, resolved: true })], 'folded')
    const general = createDiscussion([createNote('general-note', otherUser)], 'general')
    const renderCodeContext = vi.fn((position: Position) => <div>code at {position.newLine}</div>)
    render(
      <DiscussionList currentUserId={currentUser.id} discussions={[open, folded, general]} onDelete={vi.fn()} onEdit={vi.fn()} onReply={vi.fn()} onResolve={vi.fn()} renderCodeContext={renderCodeContext} />,
    )

    expect(screen.getByText('code at 3')).toBeInTheDocument()
    expect(renderCodeContext.mock.calls.map(([position]) => position.newLine)).not.toContain(9)
    expect(screen.queryByText('code at 9')).not.toBeInTheDocument()
  })

  it('shows a linked comment, loading older threads until it is among them', async () => {
    const onLoad = vi.fn()
    const onFocusNoteDone = vi.fn()
    const newer = [createDiscussion([createNote('newer', otherUser)], 'discussion-new')]
    const linked = createDiscussion([createNote('first', otherUser, { resolvable: true, resolved: true }), createNote('linked', otherUser, { resolvable: true, resolved: true })], 'discussion-old')
    const older: OlderDiscussions = { error: null, hasOlder: true, limitReached: false, loading: false, onLoad, onRetry: vi.fn() }
    const list = (discussions: Discussion[], next: OlderDiscussions) => (
      <DiscussionList currentUserId={currentUser.id} discussions={discussions} focusNoteId="linked" older={next} onDelete={vi.fn()} onEdit={vi.fn()} onFocusNoteDone={onFocusNoteDone} onReply={vi.fn()} onResolve={vi.fn()} />
    )
    const view = render(list(newer, older))
    await waitFor(() => expect(onLoad).toHaveBeenCalledTimes(1))
    expect(onFocusNoteDone).not.toHaveBeenCalled()

    view.rerender(list(newer, { ...older, loading: true }))
    expect(onLoad).toHaveBeenCalledTimes(1)

    // The resolved thread it is in opens, and the comment takes the focus.
    view.rerender(list([linked, ...newer], { ...older, hasOlder: false }))
    await waitFor(() => expect(onFocusNoteDone).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(document.activeElement).toHaveAttribute('data-note-id', 'linked'))
    expect(document.activeElement).toHaveAttribute('data-flash', 'true')
  })

  it('stops looking for a linked comment that is not among all the threads', async () => {
    const onFocusNoteDone = vi.fn()
    render(
      <DiscussionList currentUserId={currentUser.id} discussions={[createDiscussion([createNote('other', otherUser)])]} focusNoteId="missing" older={{ error: null, hasOlder: false, limitReached: false, loading: false, onLoad: vi.fn(), onRetry: vi.fn() }} onDelete={vi.fn()} onEdit={vi.fn()} onFocusNoteDone={onFocusNoteDone} onReply={vi.fn()} onResolve={vi.fn()} />,
    )
    await waitFor(() => expect(onFocusNoteDone).toHaveBeenCalledTimes(1))
  })

  it('waits for pages being read again before giving up on a linked comment', async () => {
    const onFocusNoteDone = vi.fn()
    const list = (discussions: ReturnType<typeof createDiscussion>[], reading: boolean) => (
      <DiscussionList currentUserId={currentUser.id} discussions={discussions} focusNoteId="fresh" older={{ error: null, hasOlder: false, limitReached: false, loading: false, reading, onLoad: vi.fn(), onRetry: vi.fn() }} onDelete={vi.fn()} onEdit={vi.fn()} onFocusNoteDone={onFocusNoteDone} onReply={vi.fn()} onResolve={vi.fn()} />
    )
    const cached = [createDiscussion([createNote('other', otherUser)])]
    const view = render(list(cached, true))
    expect(onFocusNoteDone).not.toHaveBeenCalled()

    view.rerender(list([...cached, createDiscussion([createNote('fresh', otherUser)], 'fresh-thread')], false))
    await waitFor(() => expect(onFocusNoteDone).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(document.activeElement).toHaveAttribute('data-note-id', 'fresh'))
  })

  it('keeps a linked comment where the jump left it when a thread above it in view grows', async () => {
    // Content positions; each element's top on screen is its position less the scroll.
    const layout: Record<string, { top: number; height: number }> = {
      'discussion-above': { top: 0, height: 300 }, above: { top: 0, height: 300 },
      'discussion-middle': { top: 700, height: 200 }, middle: { top: 700, height: 200 },
      'discussion-target': { top: 1000, height: 100 }, target: { top: 1000, height: 100 },
    }
    let scrollTop = 0
    const resized: (() => void)[] = []
    vi.stubGlobal('ResizeObserver', class {
      constructor(callback: () => void) { resized.push(callback) }
      disconnect() {}
      observe() {}
    })
    const rect = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      if (this.dataset.testid === 'host') return { bottom: 500, height: 500, left: 0, right: 0, top: 0, width: 0, x: 0, y: 0, toJSON: () => ({}) }
      const place = layout[this.dataset.noteId ?? this.dataset.discussionId ?? '']
      const top = place ? place.top - scrollTop : 0
      return { bottom: top + (place?.height ?? 0), height: place?.height ?? 0, left: 0, right: 0, top, width: 0, x: 0, y: 0, toJSON: () => ({}) }
    })
    // The jump scrolls only as far as needed: a comment below the view ends at its bottom edge.
    HTMLElement.prototype.scrollIntoView = function (this: HTMLElement) {
      const place = layout[this.dataset.noteId ?? '']
      if (place) scrollTop = Math.max(scrollTop, place.top + place.height - 500)
    }
    try {
      const discussions = [
        createDiscussion([createNote('above', otherUser)], 'discussion-above'),
        createDiscussion([createNote('middle', otherUser)], 'discussion-middle'),
        createDiscussion([createNote('target', otherUser)], 'discussion-target'),
      ]
      render(
        <div data-testid="host" ref={(host) => { if (host) Object.defineProperty(host, 'scrollTop', { configurable: true, get: () => scrollTop, set: (value: number) => { scrollTop = value } }) }} style={{ overflowY: 'auto' }}>
          <DiscussionList currentUserId={currentUser.id} discussions={discussions} focusNoteId="target" onDelete={vi.fn()} onEdit={vi.fn()} onFocusNoteDone={vi.fn()} onReply={vi.fn()} onResolve={vi.fn()} />
        </div>,
      )
      await waitFor(() => expect(document.activeElement).toHaveAttribute('data-note-id', 'target'))
      const landed = layout.target.top - scrollTop
      expect(landed).toBeLessThan(500)

      // Code arriving in the thread between the top edge and the comment.
      layout['discussion-middle'].height += 200
      layout['discussion-target'].top += 200
      layout.target.top += 200
      act(() => resized.forEach((callback) => callback()))
      expect(layout.target.top - scrollTop).toBe(landed)
    } finally {
      rect.mockRestore()
      delete (HTMLElement.prototype as Partial<HTMLElement>).scrollIntoView
      vi.unstubAllGlobals()
    }
  })

  it('puts nothing back when shown again after being hidden, with nothing changed meanwhile', async () => {
    // A kept tab shown again runs its layout effects anew. Its own scroll box kept its place, so putting the
    // held comment back would only make the browser lay out the tab in the middle of the commit.
    const layout: Record<string, { top: number; height: number }> = {
      'discussion-above': { top: 0, height: 300 }, above: { top: 0, height: 300 },
      'discussion-target': { top: 1000, height: 100 }, target: { top: 1000, height: 100 },
    }
    let scrollTop = 0
    const scrolled = vi.fn()
    const rect = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      if (this.dataset.testid === 'host') return { bottom: 500, height: 500, left: 0, right: 0, top: 0, width: 0, x: 0, y: 0, toJSON: () => ({}) }
      const place = layout[this.dataset.noteId ?? this.dataset.discussionId ?? '']
      const top = place ? place.top - scrollTop : 0
      return { bottom: top + (place?.height ?? 0), height: place?.height ?? 0, left: 0, right: 0, top, width: 0, x: 0, y: 0, toJSON: () => ({}) }
    })
    HTMLElement.prototype.scrollIntoView = function (this: HTMLElement) {
      const place = layout[this.dataset.noteId ?? '']
      if (place) scrollTop = Math.max(scrollTop, place.top + place.height - 500)
    }
    try {
      const discussions = [
        createDiscussion([createNote('above', otherUser)], 'discussion-above'),
        createDiscussion([createNote('target', otherUser)], 'discussion-target'),
      ]
      const list = (mode: 'visible' | 'hidden', focusNoteId?: string) => (
        <div data-testid="host" ref={(host) => { if (host) Object.defineProperty(host, 'scrollTop', { configurable: true, get: () => scrollTop, set: (value: number) => { scrolled(value); scrollTop = value } }) }} style={{ overflowY: 'auto' }}>
          <Activity mode={mode}>
            <DiscussionList currentUserId={currentUser.id} discussions={discussions} focusNoteId={focusNoteId} onDelete={vi.fn()} onEdit={vi.fn()} onFocusNoteDone={vi.fn()} onReply={vi.fn()} onResolve={vi.fn()} />
          </Activity>
        </div>
      )
      const { rerender } = render(list('visible', 'target'))
      // The jump holds the comment it landed on, as the opening comment is held. Once done, the caller lets the link go.
      await waitFor(() => expect(document.activeElement).toHaveAttribute('data-note-id', 'target'))
      rerender(list('visible'))
      rerender(list('hidden'))
      rect.mockClear()
      scrolled.mockClear()
      rerender(list('visible'))
      expect(rect).not.toHaveBeenCalled()
      expect(scrolled).not.toHaveBeenCalled()
    } finally {
      rect.mockRestore()
      delete (HTMLElement.prototype as Partial<HTMLElement>).scrollIntoView
    }
  })

  it('keeps the comment a short discussion opened at still when code arrives before the page has scrolled', () => {
    // Content positions; each element's top on screen is its position less the scroll.
    const layout: Record<string, { top: number; height: number }> = {
      'discussion-above': { top: 0, height: 300 }, above: { top: 0, height: 300 },
      'discussion-middle': { top: 700, height: 200 }, middle: { top: 700, height: 200 },
      'discussion-opening': { top: 1000, height: 100 }, opening: { top: 1000, height: 100 },
    }
    let scrollTop = 0
    const resized: (() => void)[] = []
    vi.stubGlobal('ResizeObserver', class {
      constructor(callback: () => void) { resized.push(callback) }
      disconnect() {}
      observe() {}
    })
    const rect = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      if (this.dataset.testid === 'host') return { bottom: 500, height: 500, left: 0, right: 0, top: 0, width: 0, x: 0, y: 0, toJSON: () => ({}) }
      const place = layout[this.dataset.noteId ?? this.dataset.discussionId ?? '']
      const top = place ? place.top - scrollTop : 0
      return { bottom: top + (place?.height ?? 0), height: place?.height ?? 0, left: 0, right: 0, top, width: 0, x: 0, y: 0, toJSON: () => ({}) }
    })
    try {
      const discussions = [
        createDiscussion([createNote('above', otherUser)], 'discussion-above'),
        createDiscussion([createNote('middle', otherUser)], 'discussion-middle'),
        createDiscussion([createNote('opening', otherUser)], 'discussion-opening'),
      ]
      const openingRef: { current: HTMLElement | null } = { current: null }
      const list = (settled: boolean) => (
        <div data-testid="host" ref={(host) => { if (host) Object.defineProperty(host, 'scrollTop', { configurable: true, get: () => scrollTop, set: (value: number) => { scrollTop = value } }) }} style={{ overflowY: 'auto' }}>
          <DiscussionList currentUserId={currentUser.id} discussions={discussions} onDelete={vi.fn()} onEdit={vi.fn()} onReply={vi.fn()} onResolve={vi.fn()} openingNoteId="opening" openingRef={openingRef} settled={settled} />
        </div>
      )
      const view = render(list(false))
      // The detail view places the opening comment near the top and settles; no scroll event has been handled yet.
      scrollTop = 900
      openingRef.current = document.querySelector<HTMLElement>('[data-note-id="opening"]')
      view.rerender(list(true))
      const placed = layout.opening.top - scrollTop

      // Code arriving in the thread above, between the top edge and the opening comment.
      layout['discussion-middle'].height += 200
      layout['discussion-opening'].top += 200
      layout.opening.top += 200
      act(() => resized.forEach((callback) => callback()))
      expect(layout.opening.top - scrollTop).toBe(placed)
    } finally {
      rect.mockRestore()
      vi.unstubAllGlobals()
    }
  })

  it('uploads an image pasted into an edit and puts its Markdown in the text', async () => {
    const owned = createNote('owned', currentUser, { body: '元の本文' })
    const file = new File(['image'], 'clipboard.png', { type: 'image/png' })
    const onUploadAttachment = vi.fn(async () => '![clipboard.png](/uploads/clipboard.png)')
    render(
      <DiscussionList currentUserId={currentUser.id} discussions={[createDiscussion([owned])]} onDelete={vi.fn()} onEdit={vi.fn()} onReply={vi.fn()} onResolve={vi.fn()} onUploadAttachment={onUploadAttachment} />,
    )
    fireEvent.click(screen.getByRole('button', { name: '自分のコメント「元の本文」を編集' }))
    fireEvent.paste(screen.getByRole('textbox', { name: 'コメントを編集' }), {
      clipboardData: { getData: () => '', items: [{ getAsFile: () => file, kind: 'file', type: 'image/png' }] },
    })

    await waitFor(() => expect(onUploadAttachment).toHaveBeenCalledWith(file))
    await waitFor(() => expect(screen.getByRole('textbox', { name: 'コメントを編集' })).toHaveValue('元の本文\n![clipboard.png](/uploads/clipboard.png)'))
  })

  describe('a long discussion opened for the first time', () => {
    const threads = (count: number) => Array.from({ length: count }, (_, index) => createDiscussion([
      createNote(`long-${index}`, otherUser, { createdAt: new Date(Date.UTC(2026, 0, index + 1)).toISOString() }),
    ], `long-discussion-${index}`))
    const mountedNotes = () => Array.from(document.querySelectorAll<HTMLElement>('li[data-note-id]'), (note) => note.dataset.noteId)
    const renderLong = (discussions: Discussion[], props: { deferOffscreen?: boolean; focusNoteId?: string; openingNoteId?: string; settled?: boolean } = {}) => render(
      <DiscussionList currentUserId={currentUser.id} deferOffscreen discussions={discussions} onDelete={vi.fn()} onEdit={vi.fn()} onFocusNoteDone={vi.fn()} onReply={vi.fn()} onResolve={vi.fn()} settled {...props} />,
    )

    beforeEach(() => {
      vi.stubGlobal('IntersectionObserver', class {
        disconnect() {}
        observe() {}
        unobserve() {}
      })
      return () => { vi.unstubAllGlobals() }
    })

    it('mounts the threads around the newest first, keeps every thread in place, and the rest follow', async () => {
      renderLong(threads(20))
      expect(mountedNotes()).toEqual(['long-15', 'long-16', 'long-17', 'long-18', 'long-19'])
      expect(document.querySelectorAll('[data-discussion-id]')).toHaveLength(20)
      await waitFor(() => expect(mountedNotes()).toHaveLength(20), { timeout: 15_000 })
      expect(document.querySelector('[aria-busy]')).toBeNull()
    })

    it('waits until the discussion has settled at its opening position', async () => {
      const view = renderLong(threads(20), { settled: false })
      await act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)) })
      expect(mountedNotes()).toHaveLength(5)
      view.rerender(
        <DiscussionList currentUserId={currentUser.id} deferOffscreen discussions={threads(20)} onDelete={vi.fn()} onEdit={vi.fn()} onReply={vi.fn()} onResolve={vi.fn()} settled />,
      )
      await waitFor(() => expect(mountedNotes()).toHaveLength(20), { timeout: 15_000 })
    })

    it('mounts the threads around the comment it opens at, and around the last thread', () => {
      const discussions = threads(30)
      renderLong(discussions, { openingNoteId: 'long-10', settled: false })
      expect(mountedNotes()).toContain('long-10')
      expect(mountedNotes()).toContain('long-29')
      expect(mountedNotes()).toContain('long-6')
      expect(mountedNotes()).not.toContain('long-3')
    })

    it('mounts a linked comment far from the start at once', async () => {
      renderLong(threads(30), { focusNoteId: 'long-2', settled: false })
      await waitFor(() => expect(document.activeElement).toHaveAttribute('data-note-id', 'long-2'))
      expect(document.activeElement?.tagName).toBe('LI')
    })

    it('hands the focus to the comment when moving to a thread not mounted yet', () => {
      renderLong(threads(20), { settled: false })
      const thread = document.querySelector<HTMLElement>('[data-discussion-id="long-discussion-1"]')
      const target = thread?.querySelector<HTMLElement>('[data-note-id]')
      expect(target?.tagName).toBe('DIV')
      act(() => target?.focus())
      expect(document.activeElement?.tagName).toBe('LI')
      expect(document.activeElement).toHaveAttribute('data-note-id', 'long-1')
    })

    it('does not answer for a comment of a folded thread, which is not on the page once mounted', () => {
      const discussions = threads(20)
      discussions[3] = createDiscussion([createNote('folded', otherUser, { resolvable: true, resolved: true })], 'folded-discussion')
      renderLong(discussions, { settled: false })
      expect(document.querySelector('[data-discussion-id="folded-discussion"] [aria-busy]')).not.toBeNull()
      expect(document.querySelector('[data-note-id="folded"]')).toBeNull()
    })

    it('mounts a discussion of a few threads together', () => {
      renderLong(threads(12), { settled: false })
      expect(mountedNotes()).toHaveLength(12)
    })

    it('mounts every thread together when reopened at a saved place', () => {
      renderLong(threads(20), { deferOffscreen: false, settled: false })
      expect(mountedNotes()).toHaveLength(20)
    })
  })
})
