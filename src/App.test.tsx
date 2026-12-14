import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import DevelopmentApp from './pages/DevelopmentApp'

function App() {
  return <DevelopmentApp mode="dark" onModeChange={() => undefined} route="foundation" />
}

const { invokeMock } = vi.hoisted(() => ({ invokeMock: vi.fn() }))

vi.mock('@tauri-apps/api/core', () => ({
  invoke: invokeMock,
  isTauri: () => Boolean(window.__TAURI_INTERNALS__ ?? window.__TAURI__),
}))
vi.mock('@tauri-apps/api/window', () => ({ getCurrentWindow: () => ({ destroy: async () => undefined, isMaximized: async () => false, onCloseRequested: async () => () => undefined, onResized: async () => () => undefined }) }))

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

describe('development-only foundation screens', () => {
  // The catalog is a lazily loaded module, the largest of the app. Loading it first leaves the test waiting for what it
  // renders, not for its modules to be transformed, which on a loaded machine takes longer than findBy waits.
  beforeAll(() => import('./pages/UiCatalogPage'), 30_000)

  beforeEach(() => {
    invokeMock.mockReset()
    setTauriEnvironment(true)
    window.history.replaceState(null, '', '#foundation')
  })

  it('renders the overview and keeps modules explicitly disconnected', () => {
    render(<App />)

    expect(screen.getByRole('heading', { name: '自分の GitLab 作業を、軽く始める' })).toBeInTheDocument()
    expect(screen.getByText('Rust runtime')).toBeInTheDocument()
    expect(screen.getByText('未接続')).toBeInTheDocument()
  })

  it('navigates to an empty module page without inventing GitLab data', () => {
    render(<App />)

    fireEvent.click(within(screen.getByRole('navigation')).getByRole('button', { name: 'MR' }))

    expect(screen.getByRole('heading', { name: 'Merge requests' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Merge requests は未接続です' })).toBeInTheDocument()
    expect(screen.getByText(/現在はデータを読み込んでいません/)).toBeInTheDocument()
  })

  it('reports the browser preview honestly instead of calling invoke', async () => {
    setTauriEnvironment(false)
    render(<App />)

    expect(screen.getAllByText('ブラウザプレビュー')).toHaveLength(2)
    fireEvent.click(screen.getByRole('button', { name: 'Rust 環境を確認' }))

    expect(await screen.findByText('ブラウザプレビューのため Rust コマンドを実行できません。')).toBeInTheDocument()
    expect(invokeMock).not.toHaveBeenCalled()
  })

  it('calls runtime_info and displays typed runtime details on success', async () => {
    invokeMock.mockResolvedValue({ appVersion: '0.1.0', os: 'windows', arch: 'x86_64' })
    render(<App />)

    fireEvent.click(screen.getByRole('button', { name: 'Rust 環境を確認' }))

    await waitFor(() => expect(invokeMock).toHaveBeenCalledWith('runtime_info'))
    expect(await screen.findByText('デスクトップブリッジが応答しました。')).toBeInTheDocument()
    expect(screen.getByText('0.1.0')).toBeInTheDocument()
    expect(screen.getByText('windows')).toBeInTheDocument()
    expect(screen.getByText('x86_64')).toBeInTheDocument()
  })

  it('keeps the health action pending while the Rust command is in flight', () => {
    invokeMock.mockReturnValue(new Promise(() => undefined))
    render(<App />)

    fireEvent.click(screen.getByRole('button', { name: 'Rust 環境を確認' }))

    expect(screen.getByText('確認中')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '確認中…' })).toBeDisabled()
  })

  it('shows a connection error when the Rust command rejects', async () => {
    invokeMock.mockRejectedValue(new Error('command unavailable'))
    render(<App />)

    fireEvent.click(screen.getByRole('button', { name: 'Rust 環境を確認' }))

    expect(await screen.findByText('command unavailable')).toBeInTheDocument()
    expect(screen.getByText('接続エラー')).toBeInTheDocument()
  })

  it('opens the UI catalog for shared component review', async () => {
    render(<App />)

    // The catalog renders every shared component, which takes jsdom most of a second, longer than findBy waits on a
    // loaded machine. act returns once React has rendered it, its lazily loaded module included.
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'UIカタログ' })) })

    expect(screen.getByRole('heading', { name: 'UIカタログ' })).toBeInTheDocument()
    expect(await screen.findByText('Status pills')).toBeInTheDocument()
    expect(await screen.findByText('表示するデータがありません')).toBeInTheDocument()
  })
})
