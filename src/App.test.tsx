import { act, fireEvent, render, screen } from '@testing-library/react'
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

describe('development-only UI catalog', () => {
  // The catalog is a lazily loaded module, the largest of the app. Loading it first leaves the test waiting for what it
  // renders, not for its modules to be transformed, which on a loaded machine takes longer than findBy waits.
  beforeAll(() => import('./pages/UiCatalogPage'), 180_000)

  beforeEach(() => {
    invokeMock.mockReset()
    setTauriEnvironment(true)
    window.history.replaceState(null, '', '#foundation')
  })

  it('opens the UI catalog for shared component review', async () => {
    // The catalog renders every shared component, which takes jsdom most of a second, longer than findBy waits on a
    // loaded machine. act returns once React has rendered it, its lazily loaded module included.
    await act(async () => { render(<App />) })

    expect(screen.getByRole('heading', { name: 'UIカタログ' })).toBeInTheDocument()
    expect(await screen.findByText('Status pills')).toBeInTheDocument()
    expect(await screen.findByText('表示するデータがありません')).toBeInTheDocument()
  })

  it('switches the theme from the catalog', async () => {
    const onModeChange = vi.fn()
    await act(async () => { render(<DevelopmentApp mode="dark" onModeChange={onModeChange} route="foundation" />) })

    fireEvent.click(screen.getByRole('button', { name: 'ライトモードに切り替え' }))

    expect(onModeChange).toHaveBeenCalledOnce()
  })
})
