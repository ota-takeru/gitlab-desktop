import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { FeedbackContext, type NotifyOptions } from '../../components/feedbackContext'
import { appendComposerBuffer, clearComposerBufferStore, createComposerBackendKey, createComposerBufferKey, flushComposerBuffers, removeSentText, seedComposerBuffer } from '../../components/useComposerBuffer'
import { renderWithQueries as render } from '../../test/renderWithQueries'
import type { GitLabSession } from '../../types/gitlab'
import { BufferedReviewComposer } from './BufferedReviewComposer'
import { CommentEditor } from './CommentEditor'

const { getLocalDraftMock, session, setLocalDraftMock } = vi.hoisted(() => ({
  getLocalDraftMock: vi.fn(),
  session: { id: 'session-a', instanceUrl: 'https://gitlab.example.com', serverVersion: '18.0', user: { id: '1', name: 'A', username: 'a' } },
  setLocalDraftMock: vi.fn(),
}))

// The store itself is the real one: only its disk is replaced.
vi.mock('../../lib/localDrafts', () => ({ getLocalDraft: getLocalDraftMock, setLocalDraft: setLocalDraftMock }))
vi.mock('../../lib/runtime', () => ({ isTauri: () => true }))
vi.mock('../connections/connectionContext', async (importOriginal) => ({ ...await importOriginal<object>(), useConnection: () => ({ session }) }))
vi.mock('../shared/useGitLabQuery', () => ({ useGitLabQuery: () => ({ data: [], loading: false }) }))

const key = createComposerBufferKey(session as GitLabSession, 'project-1', '7', 'new')
const notices: NotifyOptions[] = []
const feedback = { choose: async () => 'cancel' as const, confirm: async () => true, notify: (notice: NotifyOptions) => { notices.push(notice); return () => undefined } }

function composer(onSubmitComment: () => Promise<boolean> = async () => true) {
  return <FeedbackContext.Provider value={feedback}>
    <BufferedReviewComposer bufferKey={key} onCancelReply={() => undefined} onClearPosition={() => undefined} onSaveDraft={async () => true} onSubmitComment={onSubmitComment} />
  </FeedbackContext.Provider>
}

const input = () => screen.getByRole('textbox', { name: 'コメント本文' })

describe('BufferedReviewComposer with the retained store', () => {
  beforeEach(() => {
    clearComposerBufferStore()
    notices.length = 0
    getLocalDraftMock.mockReset().mockResolvedValue(null)
    setLocalDraftMock.mockReset().mockResolvedValue(undefined)
  })

  it('keeps the text on disk after what was typed before it had been read', async () => {
    let resolveRead!: (draft: { body: string; updatedAt: number }) => void
    getLocalDraftMock.mockReturnValue(new Promise((resolve) => { resolveRead = resolve }))
    render(composer())

    await waitFor(() => expect(getLocalDraftMock).toHaveBeenCalled())
    fireEvent.change(input(), { target: { value: '先に入力した本文' } })
    // A save waits for the read, or it would replace the text still to be read.
    const flushed = flushComposerBuffers()
    await act(async () => { await Promise.resolve() })
    expect(setLocalDraftMock).not.toHaveBeenCalled()

    await act(async () => { resolveRead({ body: '前回の未送信本文', updatedAt: 1 }); await flushed })
    expect(input()).toHaveValue('先に入力した本文\n前回の未送信本文')
    await act(async () => { expect(await flushComposerBuffers()).toBe(true) })
    expect(setLocalDraftMock).toHaveBeenLastCalledWith(session.id, createComposerBackendKey(key), '先に入力した本文\n前回の未送信本文')
  })

  it('removes only the posted text when more was added to the input while posting', async () => {
    let resolvePost!: (success: boolean) => void
    render(composer(() => new Promise((resolve) => { resolvePost = resolve })))
    await waitFor(() => expect(input()).toBeEnabled())
    fireEvent.change(input(), { target: { value: '投稿する本文' } })
    fireEvent.click(screen.getByRole('button', { name: 'コメントを投稿' }))
    await waitFor(() => expect(resolvePost).toBeDefined())

    act(() => { appendComposerBuffer(key, '![a.png](/uploads/a.png)') })
    await act(async () => resolvePost(true))

    await waitFor(() => expect(input()).toHaveValue('![a.png](/uploads/a.png)'))
  })

  it('keeps the text of a post that failed', async () => {
    const post = vi.fn(async () => false)
    render(composer(post))
    await waitFor(() => expect(input()).toBeEnabled())
    fireEvent.change(input(), { target: { value: '投稿する本文' } })
    fireEvent.click(screen.getByRole('button', { name: 'コメントを投稿' }))
    await waitFor(() => expect(post).toHaveBeenCalled())
    await waitFor(() => expect(input()).toBeEnabled())
    expect(input()).toHaveValue('投稿する本文')
  })

  it('leaves text that is not the posted one, and never replaces kept text with a seed', () => {
    render(composer())
    act(() => { appendComposerBuffer(key, 'okay') })
    act(() => { removeSentText(key, 'ok') })
    expect(input()).toHaveValue('okay')
    act(() => { removeSentText(key, '別の本文') })
    act(() => { seedComposerBuffer(key, '元の本文') })
    expect(input()).toHaveValue('okay')
  })

  it('empties the input once its text was posted', async () => {
    render(composer())
    await waitFor(() => expect(input()).toBeEnabled())
    fireEvent.change(input(), { target: { value: '投稿する本文\n' } })
    fireEvent.click(screen.getByRole('button', { name: 'コメントを投稿' }))
    await waitFor(() => expect(input()).toHaveValue(''))
  })

  it('saves discarded text that is put back after the editor closed', async () => {
    const view = render(composer())
    await waitFor(() => expect(input()).toBeEnabled())
    fireEvent.change(input(), { target: { value: '破棄した本文' } })
    fireEvent.click(screen.getByRole('button', { name: '入力を破棄' }))
    view.unmount()
    await act(async () => { await flushComposerBuffers() })
    setLocalDraftMock.mockClear()

    act(() => notices[0].onAction?.())

    expect(await flushComposerBuffers()).toBe(true)
    expect(setLocalDraftMock).toHaveBeenCalledWith(session.id, createComposerBackendKey(key), '破棄した本文')
  })
})

describe('CommentEditor with the retained store', () => {
  beforeEach(() => {
    clearComposerBufferStore()
    setLocalDraftMock.mockReset().mockResolvedValue(undefined)
  })

  it('shows the edit kept on disk and keeps it when saving fails', async () => {
    let resolveRead!: (draft: { body: string; updatedAt: number }) => void
    getLocalDraftMock.mockReset().mockReturnValue(new Promise((resolve) => { resolveRead = resolve }))
    const save = vi.fn(async () => false)
    const close = vi.fn()
    render(<CommentEditor bufferKey={createComposerBufferKey(session as GitLabSession, 'project-1', '7', 'edit:1')} disabled={false} kind="note" onClose={close} onSave={save} original="元の本文" sessionId={session.id} />)
    const editor = () => screen.getByRole('textbox', { name: 'コメントを編集' })
    await waitFor(() => expect(getLocalDraftMock).toHaveBeenCalled())

    await act(async () => resolveRead({ body: '書きかけの修正', updatedAt: 1 }))
    await waitFor(() => expect(editor()).toBeEnabled())
    expect(editor()).toHaveValue('書きかけの修正')
    fireEvent.keyDown(editor(), { ctrlKey: true, key: 'Enter' })
    await waitFor(() => expect(save).toHaveBeenCalledWith('書きかけの修正'))
    await waitFor(() => expect(editor()).toBeEnabled())
    expect(editor()).toHaveValue('書きかけの修正')
    expect(close).not.toHaveBeenCalled()
  })
})
