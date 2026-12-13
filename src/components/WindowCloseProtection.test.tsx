import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { useEffect } from 'react'
import { describe, expect, it, vi } from 'vitest'

import { AutoUpdateSafetyProvider } from '../features/shared/AutoUpdateSafety'
import { useAutoUpdateSafety } from '../features/shared/autoUpdateSafetyContext'
import { FeedbackProvider } from './Feedback'
import { WindowCloseProtection } from './WindowCloseProtection'

const { destroyMock, discardMock, flushMock, isTauriMock, listenMock, listTargetsMock, retainedComposerUnsafeMock } = vi.hoisted(() => ({
  discardMock: vi.fn(),
  flushMock: vi.fn(),
  listTargetsMock: vi.fn(),
  destroyMock: vi.fn(),
  isTauriMock: vi.fn(),
  listenMock: vi.fn(),
  retainedComposerUnsafeMock: { value: false },
}))

vi.mock('@tauri-apps/api/core', () => ({ isTauri: isTauriMock }))
vi.mock('@tauri-apps/api/window', () => ({ getCurrentWindow: () => ({ destroy: destroyMock, onCloseRequested: listenMock }) }))
vi.mock('../features/mergeRequests/useComposerBuffer', () => ({
  composerTargetName: (projectId: string, iid: string) => projectId === '7' && iid === '12' ? { projectPath: 'group/app', title: '検索を速くする' } : {},
  discardComposerBuffers: discardMock,
  flushComposerBuffers: flushMock,
  listUnsafeComposerTargets: listTargetsMock,
  useRetainedComposerUnsafe: () => retainedComposerUnsafeMock.value,
}))

type CloseCallback = (event: { preventDefault: () => void }) => void

let closeCallback: CloseCallback | null = null

function SafetyHarness({ source = 'window-test', unsafe }: { source?: string; unsafe: boolean }) {
  const { setUnsafe } = useAutoUpdateSafety(source, { persistOnUnmount: true })
  useEffect(() => setUnsafe(unsafe), [setUnsafe, unsafe])
  return <WindowCloseProtection />
}

function renderProtection(unsafe = false) {
  return render(<AutoUpdateSafetyProvider><SafetyHarness unsafe={unsafe} /></AutoUpdateSafetyProvider>)
}

const preventDefaultMock = vi.fn()

/** The listener lives as long as the module, so only the first test that renders registers it. */
async function listening() {
  await waitFor(() => expect(closeCallback).not.toBeNull())
}

async function emitClose() {
  if (!closeCallback) throw new Error('close listener was not registered')
  closeCallback({ preventDefault: preventDefaultMock })
  await Promise.resolve()
}

describe('WindowCloseProtection', () => {
  beforeEach(() => {
    retainedComposerUnsafeMock.value = false
    destroyMock.mockReset().mockResolvedValue(undefined)
    preventDefaultMock.mockReset()
    flushMock.mockReset().mockResolvedValue(true)
    discardMock.mockReset().mockResolvedValue(true)
    listTargetsMock.mockReset().mockReturnValue([])
    isTauriMock.mockReset().mockReturnValue(true)
    listenMock.mockReset().mockImplementation(async (callback: CloseCallback) => {
      closeCallback = callback
      return vi.fn()
    })
    vi.spyOn(globalThis, 'confirm').mockReturnValue(true)
    vi.spyOn(globalThis, 'alert').mockImplementation(() => undefined)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('does not enable native interception when event registration fails and allows retry', async () => {
    listenMock.mockRejectedValueOnce(new Error('event unavailable'))
    renderProtection()

    expect(await screen.findByRole('status')).toHaveTextContent('終了保護を有効にできませんでした')
    expect(destroyMock).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: '再試行' }))
    await waitFor(() => expect(listenMock).toHaveBeenCalledTimes(2))
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('keeps the window until the flow decides, so Tauri does not destroy it on its own', async () => {
    renderProtection()
    await listening()

    await emitClose()
    expect(preventDefaultMock).toHaveBeenCalledTimes(1)
    await waitFor(() => expect(destroyMock).toHaveBeenCalledTimes(1))
  })

  it('keeps an unsafe close open when the user cancels', async () => {
    vi.spyOn(globalThis, 'confirm').mockReturnValue(false)
    renderProtection(true)
    await listening()

    await emitClose()
    // Without the app's dialog provider the browser's confirm carries the same question.
    expect(globalThis.confirm).toHaveBeenCalledWith(expect.stringContaining('未送信の内容があります'))
    expect(flushMock).not.toHaveBeenCalled()
    expect(destroyMock).not.toHaveBeenCalled()
  })

  it('flushes before closing even when nothing is unsent', async () => {
    const order: string[] = []
    flushMock.mockImplementation(async () => { order.push('flush'); return true })
    destroyMock.mockImplementation(async () => { order.push('close') })
    renderProtection()
    await listening()

    await emitClose()
    await waitFor(() => expect(destroyMock).toHaveBeenCalled())
    expect(order).toEqual(['flush', 'close'])
    expect(globalThis.confirm).not.toHaveBeenCalled()
  })

  it('requires an explicit loss confirmation after a save failure', async () => {
    vi.spyOn(globalThis, 'confirm').mockReturnValue(false)
    flushMock.mockResolvedValue(false)
    renderProtection()
    await listening()

    await emitClose()
    await waitFor(() => expect(globalThis.confirm).toHaveBeenCalledWith(expect.stringContaining('入力を保存できませんでした')))
    expect(destroyMock).not.toHaveBeenCalled()
  })

  it('deduplicates repeated close requests while flushing', async () => {
    let resolveFlush: ((value: boolean) => void) | undefined
    flushMock.mockImplementation(() => new Promise<boolean>((resolve) => { resolveFlush = resolve }))
    renderProtection(true)
    await listening()

    await emitClose()
    await emitClose()
    expect(flushMock).toHaveBeenCalledTimes(1)
    resolveFlush?.(true)
    await waitFor(() => expect(destroyMock).toHaveBeenCalled())
    expect(destroyMock).toHaveBeenCalledTimes(1)
  })

  it('keeps the module-lifetime listener after the component unmounts', async () => {
    const listenerCallsBefore = listenMock.mock.calls.length
    const view = renderProtection(true)
    await listening()
    view.unmount()

    await emitClose()
    await waitFor(() => expect(destroyMock).toHaveBeenCalled())
    expect(listenMock).toHaveBeenCalledTimes(listenerCallsBefore)
  })

  it('asks with the app dialog when one is mounted', async () => {
    render(<FeedbackProvider><AutoUpdateSafetyProvider><SafetyHarness unsafe /></AutoUpdateSafetyProvider></FeedbackProvider>)
    await listening()

    await emitClose()
    const dialog = await screen.findByRole('dialog', { name: '未送信の内容があります' })
    expect(globalThis.confirm).not.toHaveBeenCalled()
    expect(flushMock).not.toHaveBeenCalled()
    fireEvent.click(within(dialog).getByRole('button', { name: '保存して終了' }))
    await waitFor(() => expect(destroyMock).toHaveBeenCalled())
    expect(flushMock).toHaveBeenCalledTimes(1)
  })

  it('names each screen with unsent work and what in it is not sent, ten at most', async () => {
    listTargetsMock.mockReturnValue([
      { iid: '12', inputs: ['新しいコメント', '行コメント（src/a.ts:4）'], projectId: '7', projectPath: 'group/app', title: '検索を速くする' },
      { iid: '3', inputs: ['返信'], projectId: '8' },
      ...Array.from({ length: 10 }, (_, index) => ({ iid: String(100 + index), inputs: ['コメントの編集'], projectId: '9', projectPath: 'group/other', title: `MR ${index}` })),
    ])
    // An edit of the description holds the window too, though it is no stored input.
    render(<FeedbackProvider><AutoUpdateSafetyProvider><SafetyHarness source="description-edit:session-1:7:12" unsafe /></AutoUpdateSafetyProvider></FeedbackProvider>)
    await listening()

    await emitClose()
    const dialog = await screen.findByRole('dialog', { name: '未送信の内容があります' })
    const items = within(within(dialog).getByRole('list', { name: '未送信の内容がある画面' })).getAllByRole('listitem').map((item) => item.textContent)
    expect(items).toHaveLength(11)
    expect(items.slice(0, 2)).toEqual(['group/app !12 検索を速くする新しいコメント、行コメント（src/a.ts:4）、説明の編集', 'プロジェクト 8 !3返信'])
    expect(items.at(-1)).toBe('ほか2件')
    fireEvent.click(within(dialog).getByRole('button', { name: '戻る' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(flushMock).not.toHaveBeenCalled()
    expect(destroyMock).not.toHaveBeenCalled()
  })

  it('closes without saving on request, discarding the unsent input instead of saving it', async () => {
    render(<FeedbackProvider><AutoUpdateSafetyProvider><SafetyHarness unsafe /></AutoUpdateSafetyProvider></FeedbackProvider>)
    await listening()

    await emitClose()
    const dialog = await screen.findByRole('dialog', { name: '未送信の内容があります' })
    expect(within(dialog).getAllByRole('button').map((button) => button.textContent)).toEqual(['戻る', '保存せずに終了', '保存して終了'])
    fireEvent.click(within(dialog).getByRole('button', { name: '保存せずに終了' }))
    await waitFor(() => expect(destroyMock).toHaveBeenCalled())
    expect(discardMock).toHaveBeenCalledTimes(1)
    expect(flushMock).not.toHaveBeenCalled()
  })

  it('does not call Tauri APIs in the browser preview', async () => {
    isTauriMock.mockReturnValue(false)
    const before = listenMock.mock.calls.length
    renderProtection(true)
    await Promise.resolve()

    expect(listenMock).toHaveBeenCalledTimes(before)
    expect(destroyMock).not.toHaveBeenCalled()
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })
})
