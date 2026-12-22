import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render as renderView, screen, waitFor, within } from '@testing-library/react'
import type { ReactElement, ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { FeedbackProvider } from './Feedback'
import { UPDATE_CHECK_INTERVAL_MS, UpdatePanel, UpdateSidebarButton } from './UpdatePanel'

const { invokeMock, flushMock } = vi.hoisted(() => ({ invokeMock: vi.fn(), flushMock: vi.fn() }))
vi.mock('./useComposerBuffer', () => ({ composerTargetName: () => ({}), flushComposerBuffers: flushMock, listUnsafeComposerTargets: () => [{ iid: '12', inputs: ['返信'], projectId: '3', projectPath: 'group/app', title: 'ログイン修正' }] }))

vi.mock('../lib/releaseNotes', async (importOriginal) => ({ ...await importOriginal<typeof import('../lib/releaseNotes')>(), CURRENT_RELEASE_NOTES: '- 通知をアイコンに表示\n- メンション候補を Tab で選択' }))

vi.mock('@tauri-apps/api/core', () => ({
  invoke: invokeMock,
  isTauri: () => Boolean(window.__TAURI_INTERNALS__ ?? window.__TAURI__),
}))

function setTauriEnvironment(enabled: boolean) {
  if (enabled) {
    Object.defineProperty(window, '__TAURI_INTERNALS__', {
      configurable: true,
      value: {},
    })
    return
  }
  Reflect.deleteProperty(window, '__TAURI_INTERNALS__')
  Reflect.deleteProperty(window, '__TAURI__')
}

function createDeferred<T>() {
  let resolve!: (value: T | PromiseLike<T>) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise
    reject = rejectPromise
  })
  return { promise, resolve, reject }
}

// Each test is a new launch of the app, with the app's query defaults.
let queryClient: QueryClient
function newLaunch() {
  queryClient = new QueryClient({ defaultOptions: { queries: { gcTime: 15 * 60_000, refetchOnWindowFocus: false, retry: false, staleTime: 30_000 } } })
}
function render(ui: ReactElement) {
  const client = queryClient
  return renderView(ui, { wrapper: ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider> })
}

const checks = () => invokeMock.mock.calls.filter(([command]) => command === 'check_app_update')
const returnToWindow = () => act(async () => { globalThis.dispatchEvent(new Event('visibilitychange')) })

function renderPanel(autoInstallAllowed = false, card = false, withBackgroundInput = false, notificationOnly = false) {
  return render(withBackgroundInput ? <><input aria-label="background input" /><UpdatePanel autoInstallAllowed={autoInstallAllowed} layout={card ? 'card' : 'section'} notificationOnly={notificationOnly} /></> : <UpdatePanel autoInstallAllowed={autoInstallAllowed} layout={card ? 'card' : 'section'} notificationOnly={notificationOnly} />)
}

describe('UpdatePanel', () => {
  afterEach(() => vi.useRealTimers())
  beforeEach(() => {
    invokeMock.mockReset()
    flushMock.mockReset().mockResolvedValue(true)
    setTauriEnvironment(true)
    newLaunch()
  })

  it('checks for updates when the desktop panel mounts and offers an explicit install action', async () => {
    invokeMock.mockResolvedValue({
      configured: true,
      version: '0.2.0',
      notes: '改善と修正',
    })
    renderPanel(true)

    await waitFor(() => expect(invokeMock).toHaveBeenCalledWith('check_app_update'))
    expect(await screen.findByText('v0.2.0')).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'v0.2.0 の変更内容' })).getByRole('listitem')).toHaveTextContent('改善と修正')

    fireEvent.click(screen.getByRole('button', { name: '再起動して更新' }))

    await waitFor(() => expect(invokeMock).toHaveBeenCalledWith('install_app_update'))
    expect(await screen.findByText('更新を適用しました')).toBeInTheDocument()
  })

  it('runs the first check once a window that opened hidden becomes visible', async () => {
    invokeMock.mockResolvedValue({ configured: true, version: '0.2.0', notes: null })
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
    renderPanel(true)
    await act(async () => { await new Promise((resolve) => globalThis.setTimeout(resolve, 0)) })
    expect(invokeMock).not.toHaveBeenCalledWith('check_app_update')

    visibility.mockReturnValue('visible')
    await act(async () => { document.dispatchEvent(new Event('visibilitychange', { bubbles: true })) })

    expect(await screen.findByText('v0.2.0')).toBeInTheDocument()
    visibility.mockRestore()
  })

  it('does not invoke desktop commands in the browser preview', async () => {
    setTauriEnvironment(false)
    renderPanel()

    expect(screen.getByText('デスクトップで更新を確認できます')).toBeInTheDocument()
    await new Promise((resolve) => window.setTimeout(resolve, 0))
    expect(invokeMock).not.toHaveBeenCalled()
  })

  it('hides the current-version state in notification-only mode', async () => {
    invokeMock.mockResolvedValue({ configured: true, version: null, notes: null })
    renderPanel(true, true, false, true)

    await waitFor(() => expect(invokeMock).toHaveBeenCalledWith('check_app_update'))
    await waitFor(() => expect(screen.queryByRole('region', { name: 'アプリの更新' })).not.toBeInTheDocument())
  })

  it('lists the changes of the running version', async () => {
    invokeMock.mockImplementation((command: string) => Promise.resolve(command === 'runtime_info' ? { appVersion: '0.1.0' } : { configured: true, version: null, notes: null }))
    renderPanel(true)

    const notes = await screen.findByRole('region', { name: 'v0.1.0 の変更内容' })
    expect(within(notes).getAllByRole('listitem').map((item) => item.textContent)).toEqual(['通知をアイコンに表示', 'メンション候補を Tab で選択'])
  })

  it('leaves an available update to the sidebar button and still shows the install guard in notification-only mode', async () => {
    const installation = createDeferred<void>()
    invokeMock.mockImplementation((command: string) => command === 'install_app_update'
      ? installation.promise
      : Promise.resolve({ configured: true, version: '0.2.0', notes: '改善と修正' }))
    const panel = render(<><UpdatePanel notificationOnly /><UpdateSidebarButton autoInstallAllowed collapsed={false} /></>)

    await waitFor(() => expect(invokeMock).toHaveBeenCalledWith('check_app_update'))
    const button = await screen.findByRole('button', { name: '再起動して v0.2.0 に更新' })
    expect(screen.queryByRole('region', { name: 'アプリの更新' })).not.toBeInTheDocument()
    fireEvent.click(button)
    expect(await screen.findByRole('dialog')).toHaveTextContent('更新中…完了後再起動')
    await act(async () => installation.resolve(undefined))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    panel.unmount()
  })

  it('hides the browser preview label in notification-only mode', async () => {
    setTauriEnvironment(false)
    renderPanel(false, true, false, true)

    expect(screen.queryByText('デスクトップで更新を確認できます')).not.toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'アプリの更新' })).not.toBeInTheDocument()
    await new Promise((resolve) => window.setTimeout(resolve, 0))
    expect(invokeMock).not.toHaveBeenCalled()
  })

  it('waits for local draft persistence and stops updating if it fails', async () => {
    const saving = createDeferred<boolean>()
    flushMock.mockReturnValue(saving.promise)
    invokeMock.mockResolvedValue({ configured: true, version: '0.2.0', notes: null })
    renderPanel(true)
    fireEvent.click(await screen.findByRole('button', { name: '再起動して更新' }))
    await waitFor(() => expect(flushMock).toHaveBeenCalledOnce())
    expect(invokeMock).not.toHaveBeenCalledWith('install_app_update')
    await act(async () => saving.resolve(false))
    expect(await screen.findByText(/未送信コメントを端末に保存できないため/u)).toBeInTheDocument()
    expect(invokeMock).not.toHaveBeenCalledWith('install_app_update')
  })

  it('lets a notification card recover from an initial check failure', async () => {
    invokeMock.mockRejectedValueOnce(new Error('offline')).mockResolvedValue({ configured: true, version: null, notes: null })
    render(<UpdatePanel layout="card" autoInstallAllowed />)
    expect(await screen.findByText('offline')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '更新を確認' }))
    expect(await screen.findByText('最新バージョンです')).toBeInTheDocument()
    expect(invokeMock).toHaveBeenCalledTimes(2)
  })

  it('never installs or restarts by itself, and keeps the install action available while unsent work holds the app back', async () => {
    vi.useFakeTimers()
    invokeMock.mockResolvedValue({ configured: true, version: '0.2.0', notes: null })
    const panel = renderPanel(true)
    await act(async () => { await vi.advanceTimersByTimeAsync(0) })
    expect(screen.getByRole('button', { name: '再起動して更新' })).toBeEnabled()
    await act(async () => { await vi.advanceTimersByTimeAsync(30 * 60 * 1000) })
    expect(invokeMock).toHaveBeenCalledWith('download_app_update')
    expect(invokeMock).not.toHaveBeenCalledWith('install_app_update')

    panel.rerender(<UpdatePanel autoInstallAllowed={false} />)
    expect(screen.getByRole('button', { name: '再起動して更新' })).toBeEnabled()
    expect(invokeMock).not.toHaveBeenCalledWith('install_app_update')
  })

  it('names the screens with unsent work and installs only after the user confirms', async () => {
    invokeMock.mockResolvedValue({ configured: true, version: '0.2.0', notes: null, downloaded: true })
    render(<FeedbackProvider><UpdatePanel autoInstallAllowed={false} /></FeedbackProvider>)

    fireEvent.click(await screen.findByRole('button', { name: '再起動して更新' }))
    const dialog = await screen.findByRole('dialog', { name: '未送信の内容があります' })
    expect(dialog).toHaveTextContent('group/app !12 ログイン修正')
    fireEvent.click(within(dialog).getByRole('button', { name: '戻る' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(flushMock).not.toHaveBeenCalled()
    expect(invokeMock).not.toHaveBeenCalledWith('install_app_update')

    fireEvent.click(screen.getByRole('button', { name: '再起動して更新' }))
    fireEvent.click(within(await screen.findByRole('dialog', { name: '未送信の内容があります' })).getByRole('button', { name: '再起動して更新' }))
    await waitFor(() => expect(invokeMock).toHaveBeenCalledWith('install_app_update'))
    expect(flushMock).toHaveBeenCalled()
  })

  it('goes to a screen the confirmation names, closing it without installing', async () => {
    invokeMock.mockResolvedValue({ configured: true, version: '0.2.0', notes: null, downloaded: true })
    const onOpenUnsent = vi.fn()
    render(<FeedbackProvider><UpdateSidebarButton collapsed={false} onOpenUnsent={onOpenUnsent} /></FeedbackProvider>)

    fireEvent.click(await screen.findByRole('button', { name: '再起動して v0.2.0 に更新' }))
    const dialog = await screen.findByRole('dialog', { name: '未送信の内容があります' })
    fireEvent.click(within(dialog).getByRole('button', { name: 'group/app !12 ログイン修正' }))

    expect(onOpenUnsent).toHaveBeenCalledWith({ iid: '12', kind: 'mergeRequest', projectId: '3' })
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(invokeMock).not.toHaveBeenCalledWith('install_app_update')
  })

  it('downloads a found update in the background and only installs on a click', async () => {
    const download = createDeferred<void>()
    invokeMock.mockImplementation((command: string) => (
      command === 'download_app_update' ? download.promise : Promise.resolve({ configured: true, version: '0.2.0', notes: null })
    ))
    renderPanel(true)

    await waitFor(() => expect(invokeMock).toHaveBeenCalledWith('download_app_update'))
    expect(screen.queryByText('ダウンロード済み')).not.toBeInTheDocument()
    await act(async () => download.resolve(undefined))
    expect(await screen.findByText('ダウンロード済み')).toBeInTheDocument()
    expect(invokeMock).not.toHaveBeenCalledWith('install_app_update')
    expect(invokeMock.mock.calls.filter(([command]) => command === 'download_app_update')).toHaveLength(1)
  })

  it('skips the download when Rust already holds the package of the found version', async () => {
    invokeMock.mockResolvedValue({ configured: true, version: '0.2.0', notes: null, downloaded: true })
    renderPanel(true)

    expect(await screen.findByText('ダウンロード済み')).toBeInTheDocument()
    await act(async () => { await new Promise((resolve) => globalThis.setTimeout(resolve, 0)) })
    expect(invokeMock).not.toHaveBeenCalledWith('download_app_update')
  })

  it('shows a failed download as a dismissible footer notice and keeps the update installable', async () => {
    invokeMock.mockImplementation((command: string) => (
      command === 'download_app_update'
        ? Promise.reject({ code: 'NETWORK', message: '署名付き更新をダウンロードできませんでした。現在のバージョンは引き続き使用できます。' })
        : Promise.resolve({ configured: true, version: '0.2.0', notes: null })
    ))
    render(<><UpdatePanel notificationOnly /><UpdateSidebarButton autoInstallAllowed collapsed={false} /></>)

    expect(await screen.findByText('署名付き更新をダウンロードできませんでした。現在のバージョンは引き続き使用できます。')).toBeInTheDocument()
    expect(invokeMock).not.toHaveBeenCalledWith('install_app_update')
    fireEvent.click(screen.getByRole('button', { name: '更新の通知を閉じる' }))
    expect(screen.queryByText(/ダウンロードできませんでした/u)).not.toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'アプリの更新' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: '再起動して v0.2.0 に更新' })).toBeEnabled()
  })

  it('shows a failed check as a dismissible footer notice with the message Tauri sent', async () => {
    localStorage.removeItem('gitlab-desktop:device:update-check-error-dismissed-at')
    invokeMock.mockRejectedValue({ code: 'NETWORK', message: '更新を確認できませんでした。現在のバージョンは引き続き使用できます。' })
    const first = renderPanel(true, false, false, true)

    expect(await screen.findByText('更新を確認できませんでした。現在のバージョンは引き続き使用できます。')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '更新の通知を閉じる' }))
    expect(screen.queryByText(/更新を確認できませんでした/u)).not.toBeInTheDocument()
    first.unmount()

    // The next launch fails again, but the notice stays dismissed for a while.
    newLaunch()
    renderPanel(true, false, false, true)
    await waitFor(() => expect(invokeMock).toHaveBeenCalledTimes(2))
    expect(screen.queryByText(/更新を確認できませんでした/u)).not.toBeInTheDocument()
    localStorage.removeItem('gitlab-desktop:device:update-check-error-dismissed-at')
  })

  it('shares one check between the footer and the settings', async () => {
    invokeMock.mockImplementation((command: string) => command === 'runtime_info'
      ? Promise.resolve({ appVersion: '0.1.0', arch: 'x86_64', os: 'windows' })
      : Promise.resolve({ configured: true, version: null, notes: null }))
    render(<><UpdatePanel notificationOnly /><UpdatePanel /></>)

    expect(await screen.findByText('最新バージョンです')).toBeInTheDocument()
    expect(await screen.findByText('現在のバージョン v0.1.0')).toBeInTheDocument()
    expect(invokeMock.mock.calls.filter(([command]) => command === 'check_app_update')).toHaveLength(1)
  })

  it('blocks background interaction until an install finishes', async () => {
    const install = createDeferred<void>()
    invokeMock.mockImplementation((command: string) => (
      command === 'check_app_update'
        ? Promise.resolve({ configured: true, version: '0.2.0', notes: null })
        : install.promise
    ))
    renderPanel(true, false, true)

    fireEvent.click(await screen.findByRole('button', { name: '再起動して更新' }))
    const dialog = await screen.findByRole('dialog')
    expect(dialog).toHaveTextContent('更新中…完了後再起動')

    fireEvent.keyDown(dialog, { key: 'Escape' })
    expect(screen.getByRole('dialog')).toBe(dialog)
    expect(screen.queryByRole('textbox', { name: 'background input' })).not.toBeInTheDocument()
  })

  it('closes the install guard after an install failure in the notification and restores background access', async () => {
    const install = createDeferred<void>()
    invokeMock.mockImplementation((command: string) => (
      command === 'check_app_update'
        ? Promise.resolve({ configured: true, version: '0.2.0', notes: null })
        : install.promise
    ))
    render(<><input aria-label="background input" /><UpdatePanel notificationOnly /><UpdateSidebarButton autoInstallAllowed collapsed={false} /></>)

    fireEvent.click(await screen.findByRole('button', { name: '再起動して v0.2.0 に更新' }))
    expect(await screen.findByRole('dialog')).toHaveTextContent('更新中…完了後再起動')

    await act(async () => {
      install.reject(new Error('download failed'))
      await Promise.resolve()
    })

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(screen.getByRole('textbox', { name: 'background input' })).toBeInTheDocument()
    expect(screen.getByText('download failed')).toBeInTheDocument()
  })

  it('shows the sidebar button only while an update is available and installs from it', async () => {
    invokeMock.mockResolvedValue({ configured: true, version: '0.2.0', notes: null, downloaded: true })
    render(<><UpdatePanel notificationOnly autoInstallAllowed /><UpdateSidebarButton autoInstallAllowed collapsed={false} /></>)

    const button = await screen.findByRole('button', { name: '再起動して v0.2.0 に更新' })
    expect(button).toHaveTextContent('v0.2.0 に更新')
    fireEvent.click(button)
    await waitFor(() => expect(invokeMock).toHaveBeenCalledWith('install_app_update'))
    await waitFor(() => expect(screen.queryByRole('button', { name: '再起動して v0.2.0 に更新' })).not.toBeInTheDocument())
  })

  it('keeps the sidebar button clickable while unsent work holds the app back, asking before it installs', async () => {
    invokeMock.mockResolvedValue({ configured: true, version: '0.2.0', notes: null, downloaded: true })
    render(<FeedbackProvider><UpdateSidebarButton collapsed /></FeedbackProvider>)

    const button = await screen.findByRole('button', { name: '再起動して v0.2.0 に更新' })
    expect(button).toBeEnabled()
    fireEvent.click(button)
    const dialog = await screen.findByRole('dialog', { name: '未送信の内容があります' })
    fireEvent.click(within(dialog).getByRole('button', { name: '再起動して更新' }))
    await waitFor(() => expect(invokeMock).toHaveBeenCalledWith('install_app_update'))
  })

  it('hides the sidebar button when the app is current', async () => {
    invokeMock.mockResolvedValue({ configured: true, version: null, notes: null })
    render(<UpdateSidebarButton autoInstallAllowed collapsed={false} />)

    await waitFor(() => expect(invokeMock).toHaveBeenCalledWith('check_app_update'))
    expect(screen.queryByRole('button', { name: /に更新$/u })).not.toBeInTheDocument()
  })

  it('checks again when the window regains focus after a while, keeping the found update meanwhile', async () => {
    vi.useFakeTimers()
    const recheck = createDeferred<unknown>()
    invokeMock
      .mockResolvedValueOnce({ configured: true, version: '0.2.0', notes: null, downloaded: true })
      .mockReturnValueOnce(recheck.promise)
    render(<UpdateSidebarButton autoInstallAllowed collapsed={false} />)
    await act(async () => { await vi.advanceTimersByTimeAsync(0) })
    expect(screen.getByRole('button', { name: '再起動して v0.2.0 に更新' })).toBeInTheDocument()

    // A quick return does not check again.
    await returnToWindow()
    expect(invokeMock).toHaveBeenCalledTimes(1)

    await act(async () => { await vi.advanceTimersByTimeAsync(15 * 60 * 1000) })
    await returnToWindow()
    expect(invokeMock).toHaveBeenCalledTimes(2)
    expect(screen.getByRole('button', { name: '再起動して v0.2.0 に更新' })).toBeInTheDocument()

    // A failed re-check keeps the update offered.
    await act(async () => { recheck.reject(new Error('offline')); await vi.advanceTimersByTimeAsync(0) })
    expect(screen.getByRole('button', { name: '再起動して v0.2.0 に更新' })).toBeInTheDocument()
  })

  it('checks once for every panel mounted together, on mount, on return and on the interval', async () => {
    vi.useFakeTimers()
    const first = createDeferred<unknown>()
    invokeMock.mockImplementation((command: string) => command === 'check_app_update'
      ? (checks().length === 1 ? first.promise : Promise.resolve({ configured: true, version: null, notes: null }))
      : Promise.resolve({ appVersion: '0.1.0' }))
    render(<><UpdatePanel notificationOnly /><UpdatePanel /><UpdatePanel layout="card" /><UpdateSidebarButton collapsed={false} /></>)
    await act(async () => { await vi.advanceTimersByTimeAsync(0) })
    expect(checks()).toHaveLength(1)

    // Clicking 「更新を確認」 joins the check already running.
    fireEvent.click(screen.getAllByRole('button', { name: '更新を確認' })[0])
    await act(async () => { first.resolve({ configured: true, version: null, notes: null }); await vi.advanceTimersByTimeAsync(0) })
    expect(checks()).toHaveLength(1)

    await act(async () => { await vi.advanceTimersByTimeAsync(15 * 60 * 1000) })
    await returnToWindow()
    expect(checks()).toHaveLength(2)

    // A panel opened later neither checks on mount nor keeps a timer of its own.
    await act(async () => { await vi.advanceTimersByTimeAsync(10 * 60 * 1000) })
    render(<UpdatePanel />)
    await act(async () => { await vi.advanceTimersByTimeAsync(0) })
    expect(checks()).toHaveLength(2)
    await act(async () => { await vi.advanceTimersByTimeAsync(50 * 60 * 1000) })
    expect(checks()).toHaveLength(3)
    await act(async () => { await vi.advanceTimersByTimeAsync(59 * 60 * 1000) })
    expect(checks()).toHaveLength(3)
  })

  it('does not check while the background download runs, and installs only after it', async () => {
    vi.useFakeTimers()
    const download = createDeferred<void>()
    invokeMock.mockImplementation((command: string) => command === 'download_app_update'
      ? download.promise
      : Promise.resolve(command === 'check_app_update' ? { configured: true, version: '0.2.0', notes: null } : undefined))
    render(<><UpdatePanel autoInstallAllowed notificationOnly /><UpdatePanel autoInstallAllowed /></>)
    await act(async () => { await vi.advanceTimersByTimeAsync(0) })
    expect(invokeMock.mock.calls.filter(([command]) => command === 'download_app_update')).toHaveLength(1)

    await act(async () => { await vi.advanceTimersByTimeAsync(UPDATE_CHECK_INTERVAL_MS) })
    await returnToWindow()
    fireEvent.click(screen.getByRole('button', { name: '更新を確認' }))
    await act(async () => { await vi.advanceTimersByTimeAsync(0) })
    expect(checks()).toHaveLength(1)

    fireEvent.click(screen.getAllByRole('button', { name: '再起動して更新' })[0])
    await act(async () => { await vi.advanceTimersByTimeAsync(0) })
    expect(screen.getByRole('dialog')).toHaveTextContent('更新中…完了後再起動')
    expect(invokeMock).not.toHaveBeenCalledWith('install_app_update')

    await act(async () => { download.resolve(undefined); await vi.advanceTimersByTimeAsync(0) })
    expect(invokeMock).toHaveBeenCalledWith('install_app_update')
    expect(invokeMock.mock.calls.map(([command]) => command).filter((command) => command !== 'runtime_info')).toEqual(['check_app_update', 'download_app_update', 'install_app_update'])
  })
})
