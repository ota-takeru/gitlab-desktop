import { render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'

vi.mock('./app/screens', () => ({ ClientScreens: () => <main>製品クライアント</main> }))

afterEach(() => {
  vi.unstubAllEnvs()
  window.history.replaceState(null, '', '/')
})

it.each(['#foundation/catalog', '?fixture=mr'])('does not open development screens for %s in production', async (url) => {
  vi.stubEnv('DEV', false)
  vi.resetModules()
  window.history.replaceState(null, '', url)
  const { default: App } = await import('./App')
  render(<App />)
  expect(screen.getByText('製品クライアント')).toBeInTheDocument()
  expect(screen.queryByText('UI catalog')).not.toBeInTheDocument()
})
