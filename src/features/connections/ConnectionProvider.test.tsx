import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { localReviewScope, readPinnedProjectIds, readRecentProjectIds, readSavedSearches, scopedKey, writePinnedProjectIds, writeRecentProjectIds, writeSavedSearches } from '../shared/preferences'
import { ConnectionProvider } from './ConnectionProvider'
import { useConnection } from './connectionContext'
import { ConnectionView } from './ConnectionView'
import type { GitLabSession } from '../../types/gitlab'

const { invokeMock } = vi.hoisted(() => ({ invokeMock: vi.fn() }))

vi.mock('@tauri-apps/api/core', () => ({
  invoke: invokeMock,
  isTauri: () => Boolean(window.__TAURI_INTERNALS__ ?? window.__TAURI__),
}))

const gitlabComSession: GitLabSession = {
  id: 'session-gitlab-com',
  instanceUrl: 'https://gitlab.com',
  user: { id: '42', username: 'reviewer', name: 'Review User' },
  serverVersion: '18.0.0',
}

const otherAccountSession: GitLabSession = {
  id: 'session-other-account',
  instanceUrl: 'https://gitlab.example.com',
  user: { id: '84', username: 'another-reviewer', name: 'Another Review User' },
  serverVersion: '18.0.0',
}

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

function ConnectionHarness() {
  const { connect, disconnect, error, restore, session, status } = useConnection()

  return (
    <div>
      <output data-testid="status">{status}</output>
      <output data-testid="instance-url">{session?.instanceUrl ?? ''}</output>
      <output data-testid="error-code">{error?.code ?? ''}</output>
      <button onClick={() => void restore()}>restore</button>
      <button onClick={() => void connect({ token: 'fixture-token', url: 'https://gitlab.com' })}>connect</button>
      <button onClick={() => void disconnect()}>disconnect</button>
    </div>
  )
}

function renderConnectionView() {
  return render(
    <ConnectionProvider>
      <ConnectionView />
    </ConnectionProvider>,
  )
}

function mockDefaultCommands() {
  invokeMock.mockImplementation((command: string, args?: { input?: { url?: string } }) => {
    if (command === 'restore_session') return Promise.resolve(null)
    if (command === 'list_glab_connections') return Promise.resolve([gitlabComSession.instanceUrl])
    if (command === 'connect_gitlab') {
      const url = args?.input?.url ?? gitlabComSession.instanceUrl
      return Promise.resolve({ ...gitlabComSession, instanceUrl: url })
    }
    if (command === 'connect_gitlab_from_glab') {
      const url = (args as { url?: string } | undefined)?.url ?? gitlabComSession.instanceUrl
      return Promise.resolve({ ...gitlabComSession, instanceUrl: url })
    }
    if (command === 'disconnect_gitlab') return Promise.resolve(undefined)
    if (command === 'verify_session') return Promise.resolve(undefined)
    throw new Error(`Unexpected IPC command: ${command}`)
  })
}

/**
 * Reports the connected session as expired until the provider reacts. The provider
 * listens with the new session in an effect that can run just after the connected
 * state is on screen, so an event sent in between would reach the previous listener.
 */
async function expireSession(reacted: () => void) {
  await waitFor(() => {
    act(() => {
      window.dispatchEvent(new CustomEvent('gitlab-auth-required', { detail: { sessionId: gitlabComSession.id } }))
    })
    reacted()
  })
}

describe('GitLab connection IPC and lifecycle', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    invokeMock.mockReset()
    setTauriEnvironment(true)
    localStorage.clear()
    vi.spyOn(globalThis, 'confirm').mockReturnValue(true)
    mockDefaultCommands()
  })

  it('restores a typed saved session through the Rust IPC command', async () => {
    invokeMock.mockImplementation((command: string) => {
      if (command === 'restore_session') return Promise.resolve(gitlabComSession)
      if (command === 'verify_session') return Promise.resolve(undefined)
      throw new Error(`Unexpected IPC command: ${command}`)
    })

    render(
      <ConnectionProvider>
        <ConnectionHarness />
      </ConnectionProvider>,
    )

    await waitFor(() => expect(invokeMock).toHaveBeenCalledWith('restore_session'))
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('connected'))
    expect(screen.getByTestId('instance-url')).toHaveTextContent('https://gitlab.com')
    expect(screen.getByTestId('error-code')).toHaveTextContent('')
  })

  it('shows a restored session before GitLab confirms its account', async () => {
    let confirm: (() => void) | undefined
    invokeMock.mockImplementation((command: string) => {
      if (command === 'restore_session') return Promise.resolve(gitlabComSession)
      if (command === 'verify_session') return new Promise<void>((resolve) => { confirm = resolve })
      throw new Error(`Unexpected IPC command: ${command}`)
    })

    render(
      <ConnectionProvider>
        <ConnectionHarness />
      </ConnectionProvider>,
    )

    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('connected'))
    expect(invokeMock).toHaveBeenCalledWith('verify_session', { sessionId: gitlabComSession.id })
    act(() => confirm?.())
    expect(screen.getByTestId('status')).toHaveTextContent('connected')
  })

  it('asks to sign in again when GitLab refuses a restored session', async () => {
    invokeMock.mockImplementation((command: string) => {
      if (command === 'restore_session') return Promise.resolve(gitlabComSession)
      if (command === 'verify_session') return Promise.reject({ code: 'AUTH_REQUIRED', message: 'expired' })
      throw new Error(`Unexpected IPC command: ${command}`)
    })

    render(
      <ConnectionProvider>
        <ConnectionHarness />
      </ConnectionProvider>,
    )

    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('disconnected'))
    expect(screen.getByTestId('instance-url')).toHaveTextContent('')
    expect(screen.getByTestId('error-code')).toHaveTextContent('AUTH_REQUIRED')
  })

  it('leaves a restored session when GitLab answers its check with another failure', async () => {
    invokeMock.mockImplementation((command: string) => {
      if (command === 'restore_session') return Promise.resolve(gitlabComSession)
      if (command === 'verify_session') return Promise.reject({ code: 'UNSUPPORTED', message: 'not GitLab' })
      throw new Error(`Unexpected IPC command: ${command}`)
    })

    render(
      <ConnectionProvider>
        <ConnectionHarness />
      </ConnectionProvider>,
    )

    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('error'))
    expect(screen.getByTestId('instance-url')).toHaveTextContent('')
    expect(screen.getByTestId('error-code')).toHaveTextContent('UNSUPPORTED')
  })

  it('ignores an auth-required event for a different session', async () => {
    invokeMock.mockImplementation((command: string) => {
      if (command === 'restore_session') return Promise.resolve(gitlabComSession)
      if (command === 'verify_session') return Promise.resolve(undefined)
      throw new Error(`Unexpected IPC command: ${command}`)
    })

    render(
      <ConnectionProvider>
        <ConnectionHarness />
      </ConnectionProvider>,
    )

    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('connected'))
    act(() => {
      window.dispatchEvent(new CustomEvent('gitlab-auth-required', { detail: { sessionId: 'other-session' } }))
    })

    expect(screen.getByTestId('status')).toHaveTextContent('connected')
    expect(screen.getByTestId('instance-url')).toHaveTextContent(gitlabComSession.instanceUrl)
    expect(screen.getByTestId('error-code')).toHaveTextContent('')
  })

  it('ends the session but keeps the account preferences for a matching auth-required event', async () => {
    const scope = { instanceUrl: gitlabComSession.instanceUrl, userId: gitlabComSession.user.id }
    writePinnedProjectIds(scope, ['project-1'])
    writeRecentProjectIds(scope, ['project-2'])
    writeSavedSearches(scope, [{ id: 'search-1', label: 'Mine', query: 'is:opened', state: 'opened' }])
    invokeMock.mockImplementation((command: string) => {
      if (command === 'restore_session') return Promise.resolve(gitlabComSession)
      if (command === 'verify_session') return Promise.resolve(undefined)
      throw new Error(`Unexpected IPC command: ${command}`)
    })

    render(
      <ConnectionProvider>
        <ConnectionHarness />
      </ConnectionProvider>,
    )
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('connected'))

    await expireSession(() => expect(screen.getByTestId('status')).toHaveTextContent('disconnected'))
    expect(screen.getByTestId('instance-url')).toHaveTextContent('')
    expect(screen.getByTestId('error-code')).toHaveTextContent('AUTH_REQUIRED')
    expect(readPinnedProjectIds(scope)).toEqual(['project-1'])
    expect(readRecentProjectIds(scope)).toEqual(['project-2'])
    expect(readSavedSearches(scope)).toHaveLength(1)
  })

  it.each([
    ['GitLab.com', 'https://gitlab.com'],
    ['Self-Managed', 'https://gitlab.example.com/gitlab'],
  ])('connects to %s using the URL entered in the form', async (_label, url) => {
    renderConnectionView()

    await waitFor(() => expect(invokeMock).toHaveBeenCalledWith('restore_session'))
    fireEvent.change(screen.getByLabelText('GitLab URL'), { target: { value: url } })
    fireEvent.change(screen.getByLabelText('Personal Access Token'), { target: { value: 'fixture-token' } })
    fireEvent.click(screen.getByRole('button', { name: '接続する' }))

    await waitFor(() => expect(screen.getByText(url)).toBeInTheDocument())
    expect(invokeMock).toHaveBeenCalledWith('connect_gitlab', {
      input: { token: 'fixture-token', url },
    })
    expect(screen.queryByDisplayValue('fixture-token')).not.toBeInTheDocument()
  })

  it('clears the PAT field when a connect attempt fails', async () => {
    invokeMock.mockImplementation((command: string) => {
      if (command === 'restore_session') return Promise.resolve(null)
      if (command === 'connect_gitlab') return Promise.reject({ code: 'AUTH_REQUIRED', message: 'トークンを確認してください。' })
      throw new Error(`Unexpected IPC command: ${command}`)
    })

    renderConnectionView()
    await waitFor(() => expect(invokeMock).toHaveBeenCalledWith('restore_session'))
    const tokenField = screen.getByLabelText('Personal Access Token')
    fireEvent.change(tokenField, { target: { value: 'fixture-token' } })
    fireEvent.click(screen.getByRole('button', { name: '接続する' }))

    await waitFor(() => expect(screen.getByText('トークンを確認してください。')).toBeInTheDocument())
    expect(screen.getByLabelText('Personal Access Token')).toHaveValue('')
    expect(screen.queryByDisplayValue('fixture-token')).not.toBeInTheDocument()
  })

  it('reads glab targets only on demand and ignores the manual PAT URL', async () => {
    renderConnectionView()
    await waitFor(() => expect(invokeMock).toHaveBeenCalledWith('restore_session'))
    expect(invokeMock).not.toHaveBeenCalledWith('list_glab_connections')
    fireEvent.change(screen.getByLabelText('GitLab URL'), { target: { value: 'https://unrelated.example.invalid' } })
    fireEvent.click(screen.getByRole('button', { name: 'glabの認証情報で接続' }))

    expect(await screen.findByRole('dialog', { name: 'glabに保存された接続先' })).toBeInTheDocument()
    await waitFor(() => expect(invokeMock).toHaveBeenCalledWith('list_glab_connections'))
    expect(invokeMock.mock.calls.some(([command]) => command === 'connect_gitlab_from_glab')).toBe(false)

    fireEvent.click(screen.getByRole('button', { name: 'キャンセル' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(screen.getByLabelText('Personal Access Token')).toBeInTheDocument()
    expect(invokeMock.mock.calls.some(([command]) => command === 'connect_gitlab_from_glab')).toBe(false)
    fireEvent.click(screen.getByRole('button', { name: 'glabの認証情報で接続' }))
    await waitFor(() => expect(invokeMock.mock.calls.filter(([command]) => command === 'list_glab_connections')).toHaveLength(2))

    fireEvent.click(screen.getByRole('button', { name: 'この接続先に接続' }))
    await waitFor(() => expect(screen.getByText(gitlabComSession.instanceUrl)).toBeInTheDocument())
    expect(invokeMock).toHaveBeenCalledWith('connect_gitlab_from_glab', {
      url: gitlabComSession.instanceUrl,
    })
    expect(invokeMock.mock.calls.some(([command]) => command === 'connect_gitlab')).toBe(false)
    expect(screen.queryByDisplayValue('fixture-token')).not.toBeInTheDocument()
  })

  it('requires an explicit choice when glab has multiple saved targets', async () => {
    invokeMock.mockImplementation((command: string) => {
      if (command === 'restore_session') return Promise.resolve(null)
      if (command === 'list_glab_connections') return Promise.resolve([gitlabComSession.instanceUrl, otherAccountSession.instanceUrl])
      if (command === 'connect_gitlab_from_glab') return Promise.resolve(otherAccountSession)
      throw new Error(`Unexpected IPC command: ${command}`)
    })

    renderConnectionView()
    await waitFor(() => expect(invokeMock).toHaveBeenCalledWith('restore_session'))
    fireEvent.click(screen.getByRole('button', { name: 'glabの認証情報で接続' }))

    expect(await screen.findByLabelText('glabでログイン済みのGitLab接続先')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'この接続先に接続' })).toBeDisabled()
    fireEvent.click(screen.getByRole('radio', { name: otherAccountSession.instanceUrl }))
    expect(screen.getByRole('button', { name: 'この接続先に接続' })).toBeEnabled()
    expect(invokeMock.mock.calls.some(([command]) => command === 'connect_gitlab_from_glab')).toBe(false)

    fireEvent.click(screen.getByRole('button', { name: 'この接続先に接続' }))
    await waitFor(() => expect(screen.getByText(otherAccountSession.instanceUrl)).toBeInTheDocument())
    expect(invokeMock).toHaveBeenCalledWith('connect_gitlab_from_glab', { url: otherAccountSession.instanceUrl })
  })

  it('does not connect when a saved-target dialog is canceled and explains an empty glab config', async () => {
    invokeMock.mockImplementation((command: string) => {
      if (command === 'restore_session') return Promise.resolve(null)
      if (command === 'list_glab_connections') return Promise.resolve([])
      throw new Error(`Unexpected IPC command: ${command}`)
    })

    renderConnectionView()
    await waitFor(() => expect(invokeMock).toHaveBeenCalledWith('restore_session'))
    fireEvent.click(screen.getByRole('button', { name: 'glabの認証情報で接続' }))

    expect(await screen.findByText(/glabに保存済みの接続先がありません/u)).toBeInTheDocument()
    expect(invokeMock.mock.calls.some(([command]) => command === 'connect_gitlab_from_glab')).toBe(false)
    fireEvent.click(screen.getByRole('button', { name: 'キャンセル' }))
    expect(screen.getByLabelText('Personal Access Token')).toBeInTheDocument()
    expect(invokeMock.mock.calls.some(([command]) => command === 'connect_gitlab_from_glab')).toBe(false)
  })

  it('allows only one credential change while logout is pending', async () => {
    let finish!: () => void
    const logout = new Promise<void>(resolve => { finish = resolve })
    invokeMock.mockImplementation((command: string) => {
      if (command === 'restore_session') return Promise.resolve(gitlabComSession)
      if (command === 'verify_session') return Promise.resolve(undefined)
      if (command === 'disconnect_gitlab') return logout
      throw new Error(`Unexpected command: ${command}`)
    })

    render(<ConnectionProvider><ConnectionHarness /></ConnectionProvider>)
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent(/^connected$/u))
    fireEvent.click(screen.getByRole('button', { name: 'disconnect' }))
    fireEvent.click(screen.getByRole('button', { name: 'connect' }))
    fireEvent.click(screen.getByRole('button', { name: 'disconnect' }))
    expect(invokeMock.mock.calls.filter(([name]) => name === 'disconnect_gitlab')).toHaveLength(1)
    expect(invokeMock.mock.calls.some(([name]) => name === 'connect_gitlab')).toBe(false)

    await act(async () => { finish(); await logout })
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('disconnected'))
  })

  it('keeps the current session and emits no logout event when disconnect is busy', async () => {
    const logoutListener = vi.fn()
    const busyError = { code: 'BUSY', message: '投稿処理中です。' }
    invokeMock.mockImplementation((command: string) => {
      if (command === 'restore_session') return Promise.resolve(gitlabComSession)
      if (command === 'verify_session') return Promise.resolve(undefined)
      if (command === 'disconnect_gitlab') return Promise.reject(busyError)
      throw new Error(`Unexpected command: ${command}`)
    })

    render(
      <ConnectionProvider onAccountReset={logoutListener}>
        <ConnectionHarness />
      </ConnectionProvider>,
    )
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('connected'))

    fireEvent.click(screen.getByRole('button', { name: 'disconnect' }))

    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('connected'))
    expect(screen.getByTestId('instance-url')).toHaveTextContent(gitlabComSession.instanceUrl)
    expect(screen.getByTestId('error-code')).toHaveTextContent('BUSY')
    expect(logoutListener).not.toHaveBeenCalled()
  })

  it('keeps the current session when a replacement connect is busy', async () => {
    const busyError = { code: 'BUSY', message: '投稿処理中です。' }
    invokeMock.mockImplementation((command: string) => {
      if (command === 'restore_session') return Promise.resolve(gitlabComSession)
      if (command === 'verify_session') return Promise.resolve(undefined)
      if (command === 'connect_gitlab') return Promise.reject(busyError)
      throw new Error(`Unexpected command: ${command}`)
    })

    render(
      <ConnectionProvider>
        <ConnectionHarness />
      </ConnectionProvider>,
    )
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('connected'))

    fireEvent.click(screen.getByRole('button', { name: 'connect' }))

    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('connected'))
    expect(screen.getByTestId('instance-url')).toHaveTextContent(gitlabComSession.instanceUrl)
    expect(screen.getByTestId('error-code')).toHaveTextContent('BUSY')
  })

  it('dispatches account replacement before adopting a different account after auth expiry', async () => {
    const replacementListener = vi.fn(() => expect(screen.getByTestId('instance-url')).toHaveTextContent(''))
    invokeMock.mockImplementation((command: string) => {
      if (command === 'restore_session') return Promise.resolve(gitlabComSession)
      if (command === 'verify_session') return Promise.resolve(undefined)
      if (command === 'connect_gitlab') return Promise.resolve(otherAccountSession)
      throw new Error(`Unexpected command: ${command}`)
    })

    render(
      <ConnectionProvider onAccountReset={replacementListener}>
        <ConnectionHarness />
      </ConnectionProvider>,
    )
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('connected'))
    await expireSession(() => expect(screen.getByTestId('status')).toHaveTextContent('disconnected'))

    fireEvent.click(screen.getByRole('button', { name: 'connect' }))

    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('connected'))
    expect(screen.getByTestId('instance-url')).toHaveTextContent(otherAccountSession.instanceUrl)
    expect(replacementListener).toHaveBeenCalledTimes(1)
  })

  it('asks before connecting elsewhere erases the unsent text of an expired account', async () => {
    invokeMock.mockImplementation((command: string, args?: { input?: { url?: string } }) => {
      if (command === 'restore_session') return Promise.resolve(gitlabComSession)
      if (command === 'verify_session') return Promise.resolve(undefined)
      if (command === 'list_glab_connections') return Promise.resolve([gitlabComSession.instanceUrl])
      if (command === 'connect_gitlab') return Promise.resolve({ ...otherAccountSession, instanceUrl: args?.input?.url })
      throw new Error(`Unexpected command: ${command}`)
    })
    const confirm = vi.mocked(globalThis.confirm).mockReturnValue(false)
    renderConnectionView()
    await screen.findByText(`@${gitlabComSession.user.username}`)
    await expireSession(() => expect(screen.getByText('再認証が必要です')).toBeInTheDocument())

    fireEvent.change(screen.getByLabelText('GitLab URL'), { target: { value: 'https://gitlab.example.com' } })
    fireEvent.change(screen.getByLabelText('Personal Access Token'), { target: { value: 'fixture-token' } })
    fireEvent.click(screen.getByRole('button', { name: '接続する' }))
    await waitFor(() => expect(confirm).toHaveBeenCalledTimes(1))
    expect(invokeMock).not.toHaveBeenCalledWith('connect_gitlab', expect.anything())
    expect(screen.getByLabelText('Personal Access Token')).toHaveValue('fixture-token')

    // glab can hold another user of the same instance.
    fireEvent.click(screen.getByRole('button', { name: 'glabの認証情報で接続' }))
    fireEvent.click(await screen.findByRole('button', { name: 'この接続先に接続' }))
    await waitFor(() => expect(confirm).toHaveBeenCalledTimes(2))
    expect(invokeMock).not.toHaveBeenCalledWith('connect_gitlab_from_glab', expect.anything())
    fireEvent.click(screen.getByRole('button', { name: 'キャンセル' }))

    confirm.mockReturnValue(true)
    fireEvent.click(await screen.findByRole('button', { name: '接続する' }))
    await waitFor(() => expect(invokeMock).toHaveBeenCalledWith('connect_gitlab', { input: { token: 'fixture-token', url: 'https://gitlab.example.com' } }))
  })

  it('asks before a new connection when the saved one could not be restored', async () => {
    invokeMock.mockImplementation((command: string) => {
      if (command === 'restore_session') return Promise.reject({ code: 'NETWORK', message: 'offline' })
      throw new Error(`Unexpected command: ${command}`)
    })
    const confirm = vi.mocked(globalThis.confirm).mockReturnValue(false)
    renderConnectionView()
    await screen.findByRole('button', { name: '保存済みの接続を再試行' })
    fireEvent.change(screen.getByLabelText('Personal Access Token'), { target: { value: 'fixture-token' } })
    fireEvent.click(screen.getByRole('button', { name: '接続する' }))
    await waitFor(() => expect(confirm).toHaveBeenCalledTimes(1))
    expect(invokeMock).not.toHaveBeenCalledWith('connect_gitlab', expect.anything())
  })

  it('does not dispatch account replacement for same-account reauthentication', async () => {
    const replacementListener = vi.fn()
    const reauthenticatedSession = { ...gitlabComSession, id: 'session-gitlab-com-reauthenticated' }
    invokeMock.mockImplementation((command: string) => {
      if (command === 'restore_session') return Promise.resolve(gitlabComSession)
      if (command === 'verify_session') return Promise.resolve(undefined)
      if (command === 'connect_gitlab') return Promise.resolve(reauthenticatedSession)
      throw new Error(`Unexpected command: ${command}`)
    })

    render(
      <ConnectionProvider onAccountReset={replacementListener}>
        <ConnectionHarness />
      </ConnectionProvider>,
    )
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('connected'))
    await expireSession(() => expect(screen.getByTestId('status')).toHaveTextContent('disconnected'))

    fireEvent.click(screen.getByRole('button', { name: 'connect' }))

    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('connected'))
    expect(screen.getByTestId('instance-url')).toHaveTextContent(gitlabComSession.instanceUrl)
    expect(replacementListener).not.toHaveBeenCalled()
  })

  it('keeps the previous session visible and reports errors when connect fails', async () => {
    const connectError = { code: 'NETWORK', message: '接続できませんでした。' }
    invokeMock.mockImplementation((command: string) => {
      if (command === 'restore_session') return Promise.resolve(gitlabComSession)
      if (command === 'verify_session') return Promise.resolve(undefined)
      if (command === 'connect_gitlab') return Promise.reject(connectError)
      throw new Error(`Unexpected command: ${command}`)
    })

    render(
      <ConnectionProvider>
        <ConnectionHarness />
      </ConnectionProvider>,
    )
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('connected'))

    fireEvent.click(screen.getByRole('button', { name: 'connect' }))

    await waitFor(() => expect(screen.getByTestId('error-code')).toHaveTextContent('NETWORK'))
    expect(screen.getByTestId('status')).toHaveTextContent('connected')
    expect(screen.getByTestId('instance-url')).toHaveTextContent(gitlabComSession.instanceUrl)
  })

  it('resets the account identity after accepted explicit logout', async () => {
    const replacementListener = vi.fn()
    invokeMock.mockImplementation((command: string) => {
      if (command === 'restore_session') return Promise.resolve(gitlabComSession)
      if (command === 'verify_session') return Promise.resolve(undefined)
      if (command === 'disconnect_gitlab') return Promise.resolve(undefined)
      if (command === 'connect_gitlab') return Promise.resolve(otherAccountSession)
      throw new Error(`Unexpected command: ${command}`)
    })

    render(
      <ConnectionProvider onAccountReset={replacementListener}>
        <ConnectionHarness />
      </ConnectionProvider>,
    )
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('connected'))
    fireEvent.click(screen.getByRole('button', { name: 'disconnect' }))
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('disconnected'))

    fireEvent.click(screen.getByRole('button', { name: 'connect' }))

    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('connected'))
    expect(screen.getByTestId('instance-url')).toHaveTextContent(otherAccountSession.instanceUrl)
    // Only the logout resets: the account connected after it replaces none.
    expect(replacementListener).toHaveBeenCalledTimes(1)
  })

  it('shows a redacted glab error while leaving manual PAT fallback available', async () => {
    const glabError = 'glabの認証情報を読み取れませんでした。'
    invokeMock.mockImplementation((command: string) => {
      if (command === 'restore_session') return Promise.resolve(null)
      if (command === 'list_glab_connections') return Promise.resolve([gitlabComSession.instanceUrl])
      if (command === 'connect_gitlab_from_glab') return Promise.reject({ code: 'AUTH_REQUIRED', message: glabError })
      throw new Error(`Unexpected IPC command: ${command}`)
    })

    renderConnectionView()
    await waitFor(() => expect(invokeMock).toHaveBeenCalledWith('restore_session'))
    fireEvent.change(screen.getByLabelText('Personal Access Token'), { target: { value: 'fixture-token' } })
    fireEvent.click(screen.getByRole('button', { name: 'glabの認証情報で接続' }))
    fireEvent.click(await screen.findByRole('button', { name: 'この接続先に接続' }))

    await waitFor(() => expect(screen.getByText(glabError)).toBeInTheDocument())
    expect(screen.getByLabelText('Personal Access Token')).toHaveValue('')
    fireEvent.click(screen.getByRole('button', { name: 'キャンセル' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(screen.getByRole('button', { name: '接続する' })).toBeEnabled()
  })

  it('disables glab import in the browser preview', async () => {
    setTauriEnvironment(false)
    renderConnectionView()

    const glabButton = screen.getByRole('button', { name: 'glabの認証情報で接続' })
    expect(glabButton).toBeDisabled()
    expect(invokeMock).not.toHaveBeenCalled()
  })

  it('clears preferences scoped to the disconnected account', async () => {
    const scope = { instanceUrl: gitlabComSession.instanceUrl, userId: gitlabComSession.user.id }
    writePinnedProjectIds(scope, ['1', '2'])
    writeRecentProjectIds(scope, ['3'])
    writeSavedSearches(scope, [{ id: 'search-1', label: 'Mine', query: 'is:opened', state: 'opened' }])
    localStorage.setItem(scopedKey(scope, 'reviewed-files'), JSON.stringify({ '77:3': { 'src/lib.rs': 'fingerprint' } }))
    localStorage.setItem(scopedKey(localReviewScope(scope), 'reviewed-files'), JSON.stringify({ 'C:/repos/app:all': { 'src/lib.rs': 'fingerprint' } }))

    invokeMock.mockImplementation((command: string) => {
      if (command === 'restore_session') return Promise.resolve(gitlabComSession)
      if (command === 'verify_session') return Promise.resolve(undefined)
      if (command === 'disconnect_gitlab') return Promise.resolve(undefined)
      throw new Error(`Unexpected IPC command: ${command}`)
    })

    renderConnectionView()
    await waitFor(() => expect(screen.getByText(gitlabComSession.instanceUrl)).toBeInTheDocument())
    fireEvent.click(screen.getByRole('button', { name: '切断' }))

    await waitFor(() => expect(screen.getByRole('heading', { name: 'GitLabに接続' })).toBeInTheDocument())
    expect(invokeMock).toHaveBeenCalledWith('disconnect_gitlab', { sessionId: gitlabComSession.id })
    expect(readPinnedProjectIds(scope)).toEqual([])
    expect(readRecentProjectIds(scope)).toEqual([])
    expect(readSavedSearches(scope)).toEqual([])
    expect(localStorage.getItem(scopedKey(scope, 'reviewed-files'))).toBeNull()
    expect(localStorage.getItem(scopedKey(localReviewScope(scope), 'reviewed-files'))).toBeNull()
  })

  describe('when the saved session could not be opened at the start', () => {
    const savedScope = { instanceUrl: gitlabComSession.instanceUrl, userId: gitlabComSession.user.id }
    const colleagueSession: GitLabSession = { ...gitlabComSession, id: 'session-colleague', user: { id: '84', username: 'colleague', name: 'Colleague' } }

    function storeForSavedAccount() {
      writePinnedProjectIds(savedScope, ['1', '2'])
      localStorage.setItem(scopedKey(savedScope, 'personal-workspace'), JSON.stringify({ tabs: { '77:3': { projectPath: 'team/app', state: 'opened', title: 'Private title' } } }))
      // An entry last written by an app version that used the earlier key names.
      localStorage.setItem(scopedKey(savedScope, 'saved-searches').replace(':account:', ':preferences:'), '[]')
      localStorage.setItem('gitlab-desktop:device:color-mode', 'dark')
      localStorage.setItem('gitlab-desktop:device:locale', 'en')
      localStorage.setItem('gitlab-desktop:device:last-instance-url', savedScope.instanceUrl)
    }

    const accountEntries = () => Object.keys(localStorage).filter((key) => !key.startsWith('gitlab-desktop:device:'))

    function ReconnectHarness() {
      const { connect, connectFromGlab, refreshToken, session, status } = useConnection()
      return <div>
        <output data-testid="status">{status}</output>
        <output data-testid="session">{session?.id ?? ''}</output>
        <button onClick={() => void connect({ token: 'fixture-token', url: 'https://gitlab.com' })}>connect</button>
        <button onClick={() => void connectFromGlab('https://gitlab.com')}>connect with glab</button>
        <button onClick={() => void refreshToken('fixture-token')}>refresh token</button>
      </div>
    }

    async function connectAfterFailedRestore(next: GitLabSession, button = 'connect', code = 'AUTH_REQUIRED') {
      invokeMock.mockImplementation((command: string) => {
        if (command === 'restore_session') return Promise.reject({ code, message: 'The saved session could not be opened.' })
        if (command === 'connect_gitlab' || command === 'connect_gitlab_from_glab' || command === 'reauthenticate_gitlab') return Promise.resolve(next)
        throw new Error(`Unexpected command: ${command}`)
      })
      const onAccountReset = vi.fn()
      render(<ConnectionProvider onAccountReset={onAccountReset}><ReconnectHarness /></ConnectionProvider>)
      await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent(code === 'AUTH_REQUIRED' ? 'disconnected' : 'error'))
      expect(onAccountReset).not.toHaveBeenCalled()
      fireEvent.click(screen.getByRole('button', { name: button }))
      await waitFor(() => expect(screen.getByTestId('session')).toHaveTextContent(next.id))
      return onAccountReset
    }

    it.each([
      ['another instance', otherAccountSession, 'connect', 'AUTH_REQUIRED'],
      ['another user of the same instance', colleagueSession, 'connect', 'AUTH_REQUIRED'],
      ['another user through glab', colleagueSession, 'connect with glab', 'STORAGE'],
    ])('removes what the saved account left when %s is connected', async (_case, next, button, code) => {
      storeForSavedAccount()

      const onAccountReset = await connectAfterFailedRestore(next, button, code)

      expect(accountEntries()).toEqual([])
      expect(onAccountReset).toHaveBeenCalledTimes(1)
      expect(localStorage.getItem('gitlab-desktop:device:color-mode')).toBe('dark')
      expect(localStorage.getItem('gitlab-desktop:device:locale')).toBe('en')
    })

    it('keeps everything of the saved account when it is connected again', async () => {
      storeForSavedAccount()
      const before = accountEntries()

      const onAccountReset = await connectAfterFailedRestore({ ...gitlabComSession, id: 'session-again' })

      expect(accountEntries()).toEqual(before)
      expect(readPinnedProjectIds(savedScope)).toEqual(['1', '2'])
      expect(onAccountReset).not.toHaveBeenCalled()
    })

    // Without an entry, none tells whose operation times are there.
    it('resets when no entry tells that the connected account is the saved one', async () => {
      expect(await connectAfterFailedRestore(colleagueSession)).toHaveBeenCalledTimes(1)
    })

    it('does not reset when only the token of the saved account is replaced', async () => {
      expect(await connectAfterFailedRestore({ ...gitlabComSession, id: 'session-renewed' }, 'refresh token')).not.toHaveBeenCalled()
    })
  })

  it('removes the entries of a restored account when another one is connected after its check failed', async () => {
    const scope = { instanceUrl: gitlabComSession.instanceUrl, userId: gitlabComSession.user.id }
    writePinnedProjectIds(scope, ['1'])
    invokeMock.mockImplementation((command: string) => {
      if (command === 'restore_session') return Promise.resolve(gitlabComSession)
      if (command === 'verify_session') return Promise.reject({ code: 'STORAGE', message: 'storage' })
      if (command === 'connect_gitlab') return Promise.resolve(otherAccountSession)
      throw new Error(`Unexpected command: ${command}`)
    })
    render(
      <ConnectionProvider>
        <ConnectionHarness />
      </ConnectionProvider>,
    )
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('error'))
    expect(readPinnedProjectIds(scope)).toEqual(['1'])

    fireEvent.click(screen.getByRole('button', { name: 'connect' }))

    await waitFor(() => expect(screen.getByTestId('instance-url')).toHaveTextContent(otherAccountSession.instanceUrl))
    expect(readPinnedProjectIds(scope)).toEqual([])
  })

  it('starts with new saved data only after a confirmation, when the saved data is damaged', async () => {
    let damaged = true
    invokeMock.mockImplementation((command: string) => {
      if (command === 'restore_session') return damaged ? Promise.reject({ code: 'STORAGE_DAMAGED', message: '壊れています' }) : Promise.resolve(null)
      if (command === 'set_aside_damaged_storage') { damaged = false; return Promise.resolve(undefined) }
      throw new Error(`Unexpected command: ${command}`)
    })

    renderConnectionView()
    vi.mocked(globalThis.confirm).mockReturnValue(false)
    fireEvent.click(await screen.findByRole('button', { name: '新しい保存データで始める' }))
    await waitFor(() => expect(globalThis.confirm).toHaveBeenCalledWith(expect.stringContaining('未送信のコメント')))
    expect(invokeMock).not.toHaveBeenCalledWith('set_aside_damaged_storage')

    vi.mocked(globalThis.confirm).mockReturnValue(true)
    fireEvent.click(screen.getByRole('button', { name: '新しい保存データで始める' }))
    await waitFor(() => expect(invokeMock).toHaveBeenCalledWith('set_aside_damaged_storage'))
    await waitFor(() => expect(screen.queryByText('壊れています')).not.toBeInTheDocument())
    expect(screen.queryByRole('button', { name: '新しい保存データで始める' })).not.toBeInTheDocument()
  })

  it('requires explicit confirmation before deleting connection data', async () => {
    invokeMock.mockImplementation((command: string) => {
      if (command === 'restore_session') return Promise.resolve(gitlabComSession)
      if (command === 'verify_session') return Promise.resolve(undefined)
      if (command === 'disconnect_gitlab') return Promise.resolve(undefined)
      throw new Error(`Unexpected command: ${command}`)
    })

    renderConnectionView()
    await waitFor(() => expect(screen.getByText(gitlabComSession.instanceUrl)).toBeInTheDocument())
    vi.mocked(globalThis.confirm).mockReturnValue(false)

    fireEvent.click(screen.getByRole('button', { name: '切断' }))

    await waitFor(() => expect(globalThis.confirm).toHaveBeenCalledWith(expect.stringContaining('未送信コメント、結果未確認の投稿記録が削除されます')))
    expect(invokeMock).not.toHaveBeenCalledWith('disconnect_gitlab', { sessionId: gitlabComSession.id })
    expect(screen.getByText('GitLab接続済み')).toBeInTheDocument()
  })

  it('dispatches explicit logout after backend disconnect cleanup', async () => {
    const logoutListener = vi.fn()
    invokeMock.mockImplementation((command: string) => {
      if (command === 'restore_session') return Promise.resolve(gitlabComSession)
      if (command === 'verify_session') return Promise.resolve(undefined)
      if (command === 'disconnect_gitlab') return Promise.resolve(undefined)
      throw new Error(`Unexpected command: ${command}`)
    })

    render(
      <ConnectionProvider onAccountReset={logoutListener}>
        <ConnectionHarness />
      </ConnectionProvider>,
    )
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('connected'))
    fireEvent.click(screen.getByRole('button', { name: 'disconnect' }))

    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('disconnected'))
    expect(logoutListener).toHaveBeenCalledTimes(1)
  })

  it('reconnects an expired account in place with Enter, keeping its instance URL', async () => {
    invokeMock.mockImplementation((command: string) => {
      if (command === 'restore_session') return Promise.resolve(gitlabComSession)
      if (command === 'verify_session') return Promise.resolve(undefined)
      if (command === 'reauthenticate_gitlab') return Promise.resolve({ ...gitlabComSession, id: 'session-renewed' })
      throw new Error(`Unexpected IPC command: ${command}`)
    })
    renderConnectionView()
    await waitFor(() => expect(screen.getByText('GitLab接続済み')).toBeInTheDocument())
    await expireSession(() => expect(screen.getByRole('heading', { name: '再認証が必要です' })).toBeInTheDocument())
    expect(screen.getByLabelText('GitLab URL')).toHaveValue(gitlabComSession.instanceUrl)
    fireEvent.change(screen.getByLabelText('Personal Access Token'), { target: { value: 'renewed-token' } })
    fireEvent.submit(screen.getByLabelText('Personal Access Token').closest('form')!)

    await waitFor(() => expect(screen.getByText('GitLab接続済み')).toBeInTheDocument())
    expect(invokeMock).toHaveBeenCalledWith('reauthenticate_gitlab', { token: 'renewed-token' })
    expect(invokeMock.mock.calls.some(([command]) => command === 'connect_gitlab' || command === 'disconnect_gitlab')).toBe(false)
  })

  it('replaces the token of a connected account without disconnecting and shows a refusal as given', async () => {
    const refusal = '別のユーザーのトークンです。接続中のアカウントのトークンを入力してください。'
    invokeMock.mockImplementation((command: string) => {
      if (command === 'restore_session') return Promise.resolve(gitlabComSession)
      if (command === 'verify_session') return Promise.resolve(undefined)
      if (command === 'reauthenticate_gitlab') return Promise.reject({ code: 'INVALID_INPUT', message: refusal })
      throw new Error(`Unexpected IPC command: ${command}`)
    })
    renderConnectionView()
    fireEvent.click(await screen.findByRole('button', { name: 'トークンを更新' }))
    fireEvent.change(screen.getByLabelText('新しいPersonal Access Token'), { target: { value: 'other-token' } })
    fireEvent.submit(screen.getByLabelText('新しいPersonal Access Token').closest('form')!)

    expect(await screen.findByText(refusal)).toBeInTheDocument()
    expect(invokeMock).toHaveBeenCalledWith('reauthenticate_gitlab', { token: 'other-token' })
    expect(screen.getByText('GitLab接続済み')).toBeInTheDocument()
    expect(screen.queryByDisplayValue('other-token')).not.toBeInTheDocument()
    expect(invokeMock).not.toHaveBeenCalledWith('disconnect_gitlab', expect.anything())
  })

  it('opens the token creation page through Rust before connecting and shows a refused URL', async () => {
    const refusal = 'HTTPSのGitLab URLを指定してください。資格情報・クエリ・フラグメントは指定できません。'
    invokeMock.mockImplementation((command: string, args?: { instanceUrl?: string }) => {
      if (command === 'restore_session') return Promise.resolve(null)
      if (command === 'open_token_creation_page') return args?.instanceUrl === 'https://gitlab.example.com' ? Promise.resolve(undefined) : Promise.reject({ code: 'INVALID_INPUT', message: refusal })
      throw new Error(`Unexpected IPC command: ${command}`)
    })
    const clipboard = vi.fn()
    Object.defineProperty(globalThis.navigator, 'clipboard', { configurable: true, value: { writeText: clipboard } })
    renderConnectionView()
    await waitFor(() => expect(invokeMock).toHaveBeenCalledWith('restore_session'))

    fireEvent.change(screen.getByLabelText('GitLab URL'), { target: { value: 'gitlab.example.com/' } })
    fireEvent.click(screen.getByRole('button', { name: 'アクセストークンを作成' }))
    await waitFor(() => expect(invokeMock).toHaveBeenCalledWith('open_token_creation_page', { instanceUrl: 'https://gitlab.example.com' }))

    fireEvent.change(screen.getByLabelText('GitLab URL'), { target: { value: 'https://user:secret@gitlab.example.com' } })
    fireEvent.click(screen.getByRole('button', { name: 'アクセストークンを作成' }))
    expect(await screen.findByText(refusal)).toBeInTheDocument()
    expect(clipboard).not.toHaveBeenCalled()
    expect(invokeMock.mock.calls.some(([command]) => command === 'open_gitlab_url')).toBe(false)
    Reflect.deleteProperty(globalThis.navigator, 'clipboard')
  })

  it('opens the token creation page of the connected instance through the same command', async () => {
    invokeMock.mockImplementation((command: string) => {
      if (command === 'restore_session') return Promise.resolve(gitlabComSession)
      if (command === 'verify_session') return Promise.resolve(undefined)
      if (command === 'open_token_creation_page') return Promise.resolve(undefined)
      throw new Error(`Unexpected IPC command: ${command}`)
    })
    renderConnectionView()
    fireEvent.click(await screen.findByRole('button', { name: 'トークンを更新' }))
    fireEvent.click(screen.getByRole('button', { name: 'アクセストークンを作成' }))

    await waitFor(() => expect(invokeMock).toHaveBeenCalledWith('open_token_creation_page', { instanceUrl: 'https://gitlab.com' }))
  })

  it('takes a host without a scheme as HTTPS and remembers only the URL', async () => {
    renderConnectionView()
    await waitFor(() => expect(invokeMock).toHaveBeenCalledWith('restore_session'))
    expect(screen.queryByRole('button', { name: '保存済みの接続を再試行' })).not.toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('GitLab URL'), { target: { value: 'gitlab.example.com/' } })
    fireEvent.change(screen.getByLabelText('Personal Access Token'), { target: { value: 'fixture-token' } })
    fireEvent.submit(screen.getByLabelText('Personal Access Token').closest('form')!)

    await waitFor(() => expect(invokeMock).toHaveBeenCalledWith('connect_gitlab', { input: { token: 'fixture-token', url: 'https://gitlab.example.com' } }))
    await waitFor(() => expect(localStorage.getItem('gitlab-desktop:device:last-instance-url')).toBe('https://gitlab.example.com'))
    expect(Object.values(localStorage).join(' ')).not.toContain('fixture-token')
  })

  it('clears the visible session and shows the storage error when disconnect fails', async () => {
    const storageError = '切断処理の保存に失敗しました。'
    invokeMock.mockImplementation((command: string) => {
      if (command === 'restore_session') return Promise.resolve(gitlabComSession)
      if (command === 'verify_session') return Promise.resolve(undefined)
      if (command === 'disconnect_gitlab') return Promise.reject({ code: 'STORAGE', message: storageError })
      throw new Error(`Unexpected IPC command: ${command}`)
    })

    renderConnectionView()
    await waitFor(() => expect(screen.getByText(gitlabComSession.instanceUrl)).toBeInTheDocument())
    fireEvent.click(screen.getByRole('button', { name: '切断' }))

    await waitFor(() => expect(screen.getByRole('heading', { name: 'GitLabに接続' })).toBeInTheDocument())
    expect(screen.getByText(storageError)).toBeInTheDocument()
    expect(screen.queryByText('GitLab接続済み')).not.toBeInTheDocument()
  })
})
