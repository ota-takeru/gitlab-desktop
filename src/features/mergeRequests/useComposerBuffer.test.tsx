import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Activity, useEffect } from 'react'

import { appendToDescription, useDescriptionEdit, useMergeMessage } from '../../components/editorSession'
import type { GitLabSession, Position } from '../../types/gitlab'
import { AutoUpdateSafetyProvider } from '../shared/AutoUpdateSafety'
import { useAutoUpdateAllowed, useAutoUpdateSafety } from '../../components/autoUpdateSafetyContext'
import { appendComposerBuffer, clearCommentBuffers, clearComposerBuffer, clearComposerBufferStore, createComposerBackendKey, createComposerBufferKey, flushComposerBuffers, listUnsafeComposerTargets, moveComposerBuffer, rememberComposerTarget, seedComposerBuffer, useComposerBuffer, useRetainedComposerUnsafe } from '../../components/useComposerBuffer'

const { getLocalDraftMock, isTauriMock, setLocalDraftMock } = vi.hoisted(() => ({
  getLocalDraftMock: vi.fn(),
  isTauriMock: vi.fn(),
  setLocalDraftMock: vi.fn(),
}))

vi.mock('../../lib/localDrafts', () => ({
  getLocalDraft: getLocalDraftMock,
  setLocalDraft: setLocalDraftMock,
}))
vi.mock('../../lib/runtime', () => ({ isTauri: isTauriMock }))

const sessionA: GitLabSession = {
  id: 'session-a',
  instanceUrl: 'https://gitlab.example.com',
  serverVersion: '18.0',
  user: { id: '1', name: 'A', username: 'a' },
}
const sessionB: GitLabSession = {
  ...sessionA,
  id: 'session-b',
  user: { id: '2', name: 'B', username: 'b' },
}
const position: Position = {
  baseSha: 'a'.repeat(40),
  headSha: 'b'.repeat(40),
  newLine: 12,
  newPath: 'new.ts',
  oldLine: 10,
  oldPath: 'old.ts',
  positionType: 'text',
  startSha: 'c'.repeat(40),
}

function Indicator() {
  return <output data-testid="safe">{useAutoUpdateAllowed() ? 'safe' : 'unsafe'}</output>
}

function Composer({ bufferKey, label = 'body', sessionId = null }: { bufferKey: string; label?: string; sessionId?: string | null }) {
  const buffer = useComposerBuffer(bufferKey, sessionId)
  return <><textarea aria-label={label} onChange={(event) => buffer.change(event.target.value)} value={buffer.body} /><output data-testid={`${label}-status`}>{buffer.persistenceStatus}</output><button onClick={buffer.discard}>discard</button>{buffer.error ? <output>{buffer.error}</output> : null}</>
}

function RetainedComposerSafetyBridge() {
  const retainedUnsafe = useRetainedComposerUnsafe()
  const { setUnsafe } = useAutoUpdateSafety('retained-composers', { persistOnUnmount: true })
  useEffect(() => setUnsafe(retainedUnsafe), [retainedUnsafe, setUnsafe])
  return <output data-testid="retained-safe">{useAutoUpdateAllowed() ? 'safe' : 'unsafe'}</output>
}

describe('useComposerBuffer', () => {
beforeEach(() => {
  clearComposerBufferStore()
  isTauriMock.mockReturnValue(false)
  getLocalDraftMock.mockReset().mockResolvedValue(null)
  setLocalDraftMock.mockReset().mockResolvedValue(undefined)
})

afterEach(() => {
  vi.useRealTimers()
})

  it('retains actual buffered text and updater safety across unmount/remount', () => {
    const key = createComposerBufferKey(sessionA, 'project-1', '7', 'new', position)
    const view = render(<AutoUpdateSafetyProvider><Composer bufferKey={key} /><Indicator /></AutoUpdateSafetyProvider>)
    fireEvent.change(screen.getByRole('textbox', { name: 'body' }), { target: { value: '未送信の本文' } })
    expect(screen.getByTestId('safe')).toHaveTextContent('unsafe')

    view.rerender(<AutoUpdateSafetyProvider><Indicator /></AutoUpdateSafetyProvider>)
    expect(screen.getByTestId('safe')).toHaveTextContent('unsafe')

    view.rerender(<AutoUpdateSafetyProvider><Composer bufferKey={key} /><Indicator /></AutoUpdateSafetyProvider>)
    expect(screen.getByRole('textbox', { name: 'body' })).toHaveValue('未送信の本文')
    fireEvent.click(screen.getByRole('button', { name: 'discard' }))
    expect(screen.getByTestId('safe')).toHaveTextContent('safe')
  })

  it('isolates buffers by account and clearing logout state clears safety', () => {
    const keyA = createComposerBufferKey(sessionA, 'project-1', '7', 'new', position)
    const keyB = createComposerBufferKey(sessionB, 'project-1', '7', 'new', position)
    const view = render(<AutoUpdateSafetyProvider><Composer bufferKey={keyA} /><Indicator /></AutoUpdateSafetyProvider>)
    fireEvent.change(screen.getByRole('textbox', { name: 'body' }), { target: { value: 'Aだけの本文' } })

    view.rerender(<AutoUpdateSafetyProvider><Composer key={keyB} bufferKey={keyB} /><Indicator /></AutoUpdateSafetyProvider>)
    expect(screen.getByRole('textbox', { name: 'body' })).toHaveValue('')
    expect(screen.getByTestId('safe')).toHaveTextContent('unsafe')

    act(() => clearComposerBufferStore())
    expect(screen.getByTestId('safe')).toHaveTextContent('safe')
  })

  it('restores retained composer safety after the provider remounts', () => {
    const key = createComposerBufferKey(sessionA, 'project-1', '7', 'new', position)
    const view = render(<><Composer bufferKey={key} /><AutoUpdateSafetyProvider key="first"><RetainedComposerSafetyBridge /></AutoUpdateSafetyProvider></>)
    fireEvent.change(screen.getByRole('textbox', { name: 'body' }), { target: { value: 'Provider再生成後も保持する本文' } })
    expect(screen.getByTestId('retained-safe')).toHaveTextContent('unsafe')

    view.rerender(<><Composer bufferKey={key} /><AutoUpdateSafetyProvider key="second"><RetainedComposerSafetyBridge /></AutoUpdateSafetyProvider></>)
    expect(screen.getByTestId('retained-safe')).toHaveTextContent('unsafe')

    act(() => clearComposerBufferStore())
    expect(screen.getByTestId('retained-safe')).toHaveTextContent('safe')
  })

  it('keeps retained safety after a persisted draft save fails', async () => {
    vi.useFakeTimers()
    isTauriMock.mockReturnValue(true)
    setLocalDraftMock.mockRejectedValue(new Error('secret backend details'))
    const key = createComposerBufferKey(sessionA, 'project-1', '7', 'new', position)
    const view = render(<><Composer bufferKey={key} sessionId={sessionA.id} /><AutoUpdateSafetyProvider key="first"><RetainedComposerSafetyBridge /></AutoUpdateSafetyProvider></>)

    fireEvent.change(screen.getByRole('textbox', { name: 'body' }), { target: { value: '保存失敗後も保持する本文' } })
    await act(async () => {
      vi.advanceTimersByTime(500)
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(screen.getByTestId('body-status')).toHaveTextContent('error')
    expect(screen.getByTestId('retained-safe')).toHaveTextContent('unsafe')

    view.rerender(<><Composer bufferKey={key} sessionId={sessionA.id} /><AutoUpdateSafetyProvider key="second"><RetainedComposerSafetyBridge /></AutoUpdateSafetyProvider></>)
    expect(screen.getByTestId('retained-safe')).toHaveTextContent('unsafe')
  })

  it('refuses oversized input without silently truncating retained text', () => {
    const key = createComposerBufferKey(sessionA, 'project-1', '7', 'new', position)
    render(<AutoUpdateSafetyProvider><Composer bufferKey={key} /></AutoUpdateSafetyProvider>)
    fireEvent.change(screen.getByRole('textbox', { name: 'body' }), { target: { value: 'keep' } })
    fireEvent.change(screen.getByRole('textbox', { name: 'body' }), { target: { value: 'あ'.repeat(Math.floor((64 * 1024) / 3) + 1) } })
    expect(screen.getByRole('textbox', { name: 'body' })).toHaveValue('keep')
    expect(screen.getByText(/64 KiB/)).toBeInTheDocument()
  })

  it('refuses a 101st nonempty buffer instead of evicting an existing draft', () => {
    render(<AutoUpdateSafetyProvider>{Array.from({ length: 101 }, (_, index) => <Composer key={index} bufferKey={`buffer-${index}`} label={`body-${index}`} />)}</AutoUpdateSafetyProvider>)
    const textboxes = screen.getAllByRole('textbox')
    for (let index = 0; index < 100; index += 1) {
      fireEvent.change(textboxes[index], { target: { value: `draft-${index}` } })
    }
    fireEvent.change(textboxes[100], { target: { value: 'must-not-evict' } })

    expect(textboxes[100]).toHaveValue('')
    expect(textboxes[0]).toHaveValue('draft-0')
    expect(screen.getByText(/100件まで/)).toBeInTheDocument()
  })

  it('hydrates a persisted draft after the in-memory store is cleared', async () => {
    isTauriMock.mockReturnValue(true)
    getLocalDraftMock.mockResolvedValue({ body: '再起動後に戻った本文', updatedAt: 1791072000000 })
    const key = createComposerBufferKey(sessionA, 'project-1', '7', 'new', position)

    const first = render(<AutoUpdateSafetyProvider><Composer bufferKey={key} sessionId={sessionA.id} /></AutoUpdateSafetyProvider>)
    fireEvent.change(screen.getByRole('textbox', { name: 'body' }), { target: { value: '一時入力' } })
    first.unmount()
    clearComposerBufferStore()

    render(<AutoUpdateSafetyProvider><Composer bufferKey={key} sessionId={sessionA.id} /></AutoUpdateSafetyProvider>)

    await waitFor(() => expect(screen.getByRole('textbox', { name: 'body' })).toHaveValue('再起動後に戻った本文'))
    expect(getLocalDraftMock).toHaveBeenCalledWith(sessionA.id, createComposerBackendKey(key))
  })

  it('loads the end line before moving and saves both texts before clearing the source', async () => {
    isTauriMock.mockReturnValue(true)
    const from = createComposerBufferKey(sessionA, '1', '7', 'new', { ...position, newLine: 10 })
    const to = createComposerBufferKey(sessionA, '1', '7', 'new', position)
    const view = render(<AutoUpdateSafetyProvider><Composer bufferKey={from} sessionId={sessionA.id} /></AutoUpdateSafetyProvider>)
    await waitFor(() => expect(screen.getByTestId('body-status')).toHaveTextContent('saved'))
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'B' } })
    await act(async () => { await flushComposerBuffers(from) })
    let finish!: () => void
    const saved = new Promise<void>((resolve) => { finish = resolve })
    getLocalDraftMock.mockResolvedValueOnce({ body: 'A', updatedAt: 1 })
    setLocalDraftMock.mockReturnValueOnce(saved)
    let moving!: Promise<boolean>
    await act(async () => { moving = moveComposerBuffer(from, to) })
    expect(setLocalDraftMock).toHaveBeenLastCalledWith(sessionA.id, createComposerBackendKey(to), 'A\nB')
    expect(screen.getByRole('textbox')).toHaveValue('B')
    expect(await moveComposerBuffer(from, to)).toBe(false)
    await act(async () => {
      finish()
      expect(await moving).toBe(true)
      await flushComposerBuffers()
    })
    expect(setLocalDraftMock).toHaveBeenLastCalledWith(sessionA.id, createComposerBackendKey(from), '')
    view.rerender(<AutoUpdateSafetyProvider><Composer bufferKey={to} sessionId={sessionA.id} /></AutoUpdateSafetyProvider>)
    expect(screen.getByRole('textbox')).toHaveValue('A\nB')
  })

  it('keeps the source on read or save failure and does not duplicate it on retry', async () => {
    isTauriMock.mockReturnValue(true)
    render(<AutoUpdateSafetyProvider><Composer bufferKey="from" sessionId={sessionA.id} /></AutoUpdateSafetyProvider>)
    await waitFor(() => expect(screen.getByTestId('body-status')).toHaveTextContent('saved'))
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'B' } })
    await act(async () => { await flushComposerBuffers('from') })
    getLocalDraftMock.mockRejectedValueOnce(new Error('read')).mockResolvedValueOnce({ body: 'A', updatedAt: 1 })
    await act(async () => { expect(await moveComposerBuffer('from', 'to')).toBe(false) })
    expect(setLocalDraftMock).toHaveBeenCalledTimes(1)
    setLocalDraftMock.mockRejectedValueOnce(new Error('write'))
    await act(async () => { expect(await moveComposerBuffer('from', 'to')).toBe(false) })
    expect(screen.getByRole('textbox')).toHaveValue('B')
    await act(async () => { expect(await moveComposerBuffer('from', 'to')).toBe(true) })
    expect(setLocalDraftMock).toHaveBeenLastCalledWith(sessionA.id, 'to', 'A\nB')
    expect(screen.getByRole('textbox')).toHaveValue('')
  })

  it('does not block a different input on a failed save, while close still checks both', async () => {
    isTauriMock.mockReturnValue(true)
    render(<AutoUpdateSafetyProvider><Composer bufferKey="one" label="one" sessionId={sessionA.id} /><Composer bufferKey="two" label="two" sessionId={sessionA.id} /></AutoUpdateSafetyProvider>)
    await waitFor(() => expect(screen.getByTestId('two-status')).toHaveTextContent('saved'))
    setLocalDraftMock.mockRejectedValueOnce(new Error('write'))
    fireEvent.change(screen.getByLabelText('one'), { target: { value: 'A' } })
    await act(async () => { expect(await flushComposerBuffers('one')).toBe(false) })
    fireEvent.change(screen.getByLabelText('two'), { target: { value: 'B' } })
    await act(async () => { expect(await flushComposerBuffers('two')).toBe(true) })
    expect(await flushComposerBuffers()).toBe(false)
  })

  it('does not reread an empty editor when its tab is revealed again', async () => {
    isTauriMock.mockReturnValue(true)
    const editor = (visible: boolean) => <AutoUpdateSafetyProvider><Activity mode={visible ? 'visible' : 'hidden'}><Composer bufferKey="empty" sessionId={sessionA.id} /></Activity></AutoUpdateSafetyProvider>
    const view = render(editor(true))
    await waitFor(() => expect(screen.getByTestId('body-status')).toHaveTextContent('saved'))
    view.rerender(editor(false))
    view.rerender(editor(true))
    expect(screen.getByTestId('body-status')).toHaveTextContent('saved')
    expect(getLocalDraftMock).toHaveBeenCalledTimes(1)
  })

  it('releases empty saved entries so remounting checks for a local copy again', async () => {
    isTauriMock.mockReturnValue(true)
    const editor = <AutoUpdateSafetyProvider><Composer bufferKey="empty" sessionId={sessionA.id} /></AutoUpdateSafetyProvider>
    const view = render(editor)
    await waitFor(() => expect(screen.getByTestId('body-status')).toHaveTextContent('saved'))
    view.unmount()
    getLocalDraftMock.mockResolvedValueOnce({ body: 'A', updatedAt: 1 })
    render(editor)
    await waitFor(() => expect(screen.getByRole('textbox')).toHaveValue('A'))
  })

  it('keeps a pending debounce alive when the composer unmounts', async () => {
    vi.useFakeTimers()
    isTauriMock.mockReturnValue(true)
    const key = createComposerBufferKey(sessionA, 'project-1', '7', 'new', position)
    const view = render(<AutoUpdateSafetyProvider><Composer bufferKey={key} sessionId={sessionA.id} /></AutoUpdateSafetyProvider>)

    fireEvent.change(screen.getByRole('textbox', { name: 'body' }), { target: { value: '画面遷移前の本文' } })
    view.unmount()
    await act(async () => {
      vi.advanceTimersByTime(500)
      await Promise.resolve()
    })

    expect(setLocalDraftMock).toHaveBeenCalledWith(sessionA.id, createComposerBackendKey(key), '画面遷移前の本文')
    vi.useRealTimers()
  })

  it('appends a late attachment link to an unmounted buffer and saves it', async () => {
    vi.useFakeTimers()
    isTauriMock.mockReturnValue(true)
    const key = createComposerBufferKey(sessionA, 'project-1', '7', 'new', position)
    const view = render(<AutoUpdateSafetyProvider><Composer bufferKey={key} sessionId={sessionA.id} /></AutoUpdateSafetyProvider>)
    fireEvent.change(screen.getByRole('textbox', { name: 'body' }), { target: { value: '本文' } })
    view.unmount()

    expect(appendComposerBuffer(key, '![a.png](https://gitlab.example.com/uploads/a.png)')).toBe(true)
    await act(async () => {
      vi.advanceTimersByTime(500)
      await Promise.resolve()
    })

    expect(setLocalDraftMock).toHaveBeenLastCalledWith(sessionA.id, createComposerBackendKey(key), '本文\n![a.png](https://gitlab.example.com/uploads/a.png)')
    vi.useRealTimers()
    render(<AutoUpdateSafetyProvider><Composer bufferKey={key} sessionId={sessionA.id} /></AutoUpdateSafetyProvider>)
    expect(screen.getByRole('textbox', { name: 'body' })).toHaveValue('本文\n![a.png](https://gitlab.example.com/uploads/a.png)')
  })

  it('does not let late hydration overwrite text entered by the user', async () => {
    isTauriMock.mockReturnValue(true)
    let resolveHydration: (draft: { body: string; updatedAt: number }) => void = () => undefined
    getLocalDraftMock.mockReturnValue(new Promise((resolve) => { resolveHydration = resolve }))
    const key = createComposerBufferKey(sessionA, 'project-1', '7', 'new', position)
    render(<AutoUpdateSafetyProvider><Composer bufferKey={key} sessionId={sessionA.id} /></AutoUpdateSafetyProvider>)

    await waitFor(() => expect(getLocalDraftMock).toHaveBeenCalled())
    fireEvent.change(screen.getByRole('textbox', { name: 'body' }), { target: { value: 'ユーザーが入力した本文' } })
    await act(async () => resolveHydration({ body: '古い保存本文', updatedAt: 1791072000000 }))

    expect(screen.getByRole('textbox', { name: 'body' })).toHaveValue('ユーザーが入力した本文\n古い保存本文')
  })

  it('does not repeat its own text when typing goes on while the account reconnects', async () => {
    isTauriMock.mockReturnValue(true)
    const key = createComposerBufferKey(sessionA, 'project-1', '7', 'new', position)
    const view = render(<AutoUpdateSafetyProvider><Composer bufferKey={key} sessionId={sessionA.id} /></AutoUpdateSafetyProvider>)
    await waitFor(() => expect(screen.getByTestId('body-status')).toHaveTextContent('saved'))
    fireEvent.change(screen.getByRole('textbox', { name: 'body' }), { target: { value: '本文' } })
    let resolveHydration: (draft: { body: string; updatedAt: number }) => void = () => undefined
    getLocalDraftMock.mockReturnValue(new Promise((resolve) => { resolveHydration = resolve }))
    view.rerender(<AutoUpdateSafetyProvider><Composer bufferKey={key} sessionId="session-a-again" /></AutoUpdateSafetyProvider>)
    fireEvent.change(screen.getByRole('textbox', { name: 'body' }), { target: { value: '本文の続き' } })
    await act(async () => resolveHydration({ body: '本文', updatedAt: 1 }))
    expect(screen.getByRole('textbox', { name: 'body' })).toHaveValue('本文の続き')
  })

  it('releases updater safety when hydration finishes after the composer unmounts', async () => {
    isTauriMock.mockReturnValue(true)
    let resolveHydration: (draft: null) => void = () => undefined
    getLocalDraftMock.mockReturnValue(new Promise((resolve) => { resolveHydration = resolve }))
    const key = createComposerBufferKey(sessionA, 'project-1', '7', 'new', position)
    const view = render(<AutoUpdateSafetyProvider><Composer bufferKey={key} sessionId={sessionA.id} /><Indicator /></AutoUpdateSafetyProvider>)

    await waitFor(() => expect(getLocalDraftMock).toHaveBeenCalled())
    expect(screen.getByTestId('safe')).toHaveTextContent('unsafe')
    view.rerender(<AutoUpdateSafetyProvider><Indicator /></AutoUpdateSafetyProvider>)
    await act(async () => resolveHydration(null))

    expect(screen.getByTestId('safe')).toHaveTextContent(/^safe$/u)
  })

  it('releases updater safety of an unmounted composer when logout clears its text', () => {
    const key = createComposerBufferKey(sessionA, 'project-1', '7', 'new', position)
    const view = render(<AutoUpdateSafetyProvider><Composer bufferKey={key} /><Indicator /></AutoUpdateSafetyProvider>)
    fireEvent.change(screen.getByRole('textbox', { name: 'body' }), { target: { value: '未送信の本文' } })
    view.rerender(<AutoUpdateSafetyProvider><Indicator /></AutoUpdateSafetyProvider>)
    expect(screen.getByTestId('safe')).toHaveTextContent('unsafe')

    act(() => clearComposerBufferStore())
    expect(screen.getByTestId('safe')).toHaveTextContent(/^safe$/u)
  })

  it('seeds an edit only after hydration found no kept text, so a kept edit is not overwritten', async () => {
    isTauriMock.mockReturnValue(true)
    let resolveHydration: (draft: { body: string; updatedAt: number } | null) => void = () => undefined
    getLocalDraftMock.mockReturnValue(new Promise((resolve) => { resolveHydration = resolve }))
    const key = createComposerBufferKey(sessionA, 'project-1', '7', 'note-edit:1')
    render(<AutoUpdateSafetyProvider><Composer bufferKey={key} sessionId={sessionA.id} /></AutoUpdateSafetyProvider>)

    await waitFor(() => expect(getLocalDraftMock).toHaveBeenCalled())
    // The editor's first render still saw 'memory'; the store knows the read is in flight.
    expect(seedComposerBuffer(key, 'GitLab の本文')).toBe(false)
    await act(async () => resolveHydration({ body: '前回の編集', updatedAt: 1791072000000 }))
    expect(screen.getByRole('textbox', { name: 'body' })).toHaveValue('前回の編集')
    expect(seedComposerBuffer(key, 'GitLab の本文')).toBe(true)
    expect(screen.getByRole('textbox', { name: 'body' })).toHaveValue('前回の編集')
    expect(setLocalDraftMock).not.toHaveBeenCalled()
  })

  it('does not report text as saved when the session ended before its save', async () => {
    isTauriMock.mockReturnValue(true)
    const key = createComposerBufferKey(sessionA, 'project-1', '7', 'new', position)
    const view = render(<AutoUpdateSafetyProvider><Composer bufferKey={key} sessionId={sessionA.id} /></AutoUpdateSafetyProvider>)
    await waitFor(() => expect(screen.getByTestId('body-status')).toHaveTextContent('saved'))
    fireEvent.change(screen.getByRole('textbox', { name: 'body' }), { target: { value: '保存前の本文' } })
    view.rerender(<AutoUpdateSafetyProvider><Composer bufferKey={key} /></AutoUpdateSafetyProvider>)

    expect(await flushComposerBuffers()).toBe(false)
    expect(setLocalDraftMock).not.toHaveBeenCalled()

    view.rerender(<AutoUpdateSafetyProvider><Composer bufferKey={key} sessionId="session-a-again" /></AutoUpdateSafetyProvider>)
    await act(async () => { expect(await flushComposerBuffers()).toBe(true) })
    expect(setLocalDraftMock).toHaveBeenLastCalledWith('session-a-again', createComposerBackendKey(key), '保存前の本文')

    // Saved text stays saved when the session ends.
    view.rerender(<AutoUpdateSafetyProvider><Composer bufferKey={key} /></AutoUpdateSafetyProvider>)
    expect(await flushComposerBuffers()).toBe(true)
  })

  it('serializes a pending save before the subsequent empty-body deletion', async () => {
    vi.useFakeTimers()
    isTauriMock.mockReturnValue(true)
    let resolveSave: () => void = () => undefined
    setLocalDraftMock.mockImplementationOnce(() => new Promise<void>((resolve) => { resolveSave = resolve })).mockResolvedValue(undefined)
    const key = createComposerBufferKey(sessionA, 'project-1', '7', 'new', position)
    render(<AutoUpdateSafetyProvider><Composer bufferKey={key} sessionId={sessionA.id} /></AutoUpdateSafetyProvider>)

    fireEvent.change(screen.getByRole('textbox', { name: 'body' }), { target: { value: '先に保存する本文' } })
    await act(async () => {
      vi.advanceTimersByTime(500)
      await Promise.resolve()
    })
    fireEvent.change(screen.getByRole('textbox', { name: 'body' }), { target: { value: '' } })
    await act(async () => {
      vi.advanceTimersByTime(500)
      await Promise.resolve()
    })

    expect(setLocalDraftMock).toHaveBeenCalledTimes(1)
    await act(async () => {
      resolveSave()
      await Promise.resolve()
    })
    expect(setLocalDraftMock).toHaveBeenNthCalledWith(2, sessionA.id, createComposerBackendKey(key), '')
    vi.useRealTimers()
  })

  it('keeps input and shows a generic error when persistence fails', async () => {
    vi.useFakeTimers()
    isTauriMock.mockReturnValue(true)
    setLocalDraftMock.mockRejectedValue(new Error('secret backend details'))
    const key = createComposerBufferKey(sessionA, 'project-1', '7', 'new', position)
    render(<AutoUpdateSafetyProvider><Composer bufferKey={key} sessionId={sessionA.id} /></AutoUpdateSafetyProvider>)

    fireEvent.change(screen.getByRole('textbox', { name: 'body' }), { target: { value: '保持する本文' } })
    await act(async () => {
      vi.advanceTimersByTime(500)
      await Promise.resolve()
      await Promise.resolve()
    })

    expect(screen.getByRole('textbox', { name: 'body' })).toHaveValue('保持する本文')
    expect(screen.getByText('この端末への保存に失敗しました。入力は保持されています。')).toBeInTheDocument()
    expect(screen.queryByText('secret backend details')).not.toBeInTheDocument()
    vi.useRealTimers()
  })

  it('keeps the same account across reauthentication while separating another account', () => {
    const reauthenticated = { ...sessionA, id: 'session-a-renewed' }
    const keyA = createComposerBufferKey(sessionA, 'project-1', '7', 'new', position)
    const keyAAfterReauth = createComposerBufferKey(reauthenticated, 'project-1', '7', 'new', position)
    const keyB = createComposerBufferKey(sessionB, 'project-1', '7', 'new', position)

    expect(keyAAfterReauth).toBe(keyA)
    expect(keyB).not.toBe(keyA)
    expect(createComposerBackendKey(keyAAfterReauth)).toBe(createComposerBackendKey(keyB))
  })

  it('lists each MR with unsent text once, named by the title remembered for it', () => {
    rememberComposerTarget(sessionA, 'project-1', '7', { projectPath: 'group/app', title: '検索を速くする' })
    appendComposerBuffer(createComposerBufferKey(sessionA, 'project-1', '7', 'new'), '本文')
    appendComposerBuffer(createComposerBufferKey(sessionA, 'project-1', '7', 'new', position), '行への指摘')
    seedComposerBuffer(createComposerBufferKey(sessionA, 'project-2', '3', 'draft-edit:9'), '下書きの編集')
    // An emptied input and an opaque memory-only key are not MRs with unsent text.
    appendComposerBuffer(createComposerBufferKey(sessionA, 'project-3', '1', 'new'), '消す')
    clearComposerBuffer(createComposerBufferKey(sessionA, 'project-3', '1', 'new'))
    appendComposerBuffer('opaque-key', 'メモ')

    expect(listUnsafeComposerTargets()).toEqual([
      { iid: '7', inputs: ['新しいコメント', '行コメント（new.ts:12）'], projectId: 'project-1', projectPath: 'group/app', title: '検索を速くする' },
      { iid: '3', inputs: ['未公開レビューの編集'], projectId: 'project-2' },
    ])

    clearComposerBufferStore()
    appendComposerBuffer(createComposerBufferKey(sessionA, 'project-1', '7', 'new'), '本文')
    // Logging out forgets the titles too.
    expect(listUnsafeComposerTargets()).toEqual([{ iid: '7', inputs: ['新しいコメント'], projectId: 'project-1' }])
  })
})

describe('MR editor sessions', () => {
  afterEach(clearComposerBufferStore)

  it('retains text and mode through a remount and scopes edits to account, MR and kind', () => {
    const first = renderHook(() => useDescriptionEdit(sessionA, '1', '7'))
    act(() => first.result.current[1]({ body: 'draft', expected: 'original' }))
    first.result.current[0]?.editorSession?.selectMode('source')
    first.unmount()
    const restored = renderHook(() => useDescriptionEdit(sessionA, '1', '7'))
    expect(restored.result.current[0]).toMatchObject({ body: 'draft', expected: 'original', editorSession: { mode: 'source' } })
    const otherAccount = { ...sessionA, user: { ...sessionA.user, id: 'other' } }
    expect(renderHook(() => useDescriptionEdit(otherAccount, '1', '7')).result.current[0]).toBeNull()
    expect(renderHook(() => useDescriptionEdit(sessionA, '1', '8')).result.current[0]).toBeNull()
    const merge = renderHook(() => useMergeMessage(sessionA, '1', '7'))
    expect(merge.result.current.body).toBe('')
    act(() => merge.result.current.change('message'))
    act(clearCommentBuffers)
    expect(merge.result.current.body).toBe('message')
    expect(restored.result.current[0]?.body).toBe('draft')
    const detached = restored.result.current[0]?.editorSession
    act(() => appendToDescription(detached, '![screenshot](attachment)'))
    expect(restored.result.current[0]?.body).toBe('draft\n![screenshot](attachment)')
    act(clearComposerBufferStore)
    act(() => appendToDescription(detached, 'late upload'))
    expect(restored.result.current[0]).toBeNull()
    expect(merge.result.current.body).toBe('')
  })

  it('keeps update protection until the edit is discarded', () => {
    const { result } = renderHook(() => ({ merge: useMergeMessage(sessionA, '1', '7'), safe: useAutoUpdateAllowed() }),
      { wrapper: AutoUpdateSafetyProvider })
    act(() => result.current.merge.change('commit'))
    expect(result.current.safe).toBe(false)
    act(() => result.current.merge.discard())
    expect(result.current.safe).toBe(true)
  })
})
