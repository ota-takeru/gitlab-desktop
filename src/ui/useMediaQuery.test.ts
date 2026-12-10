import { act, renderHook } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'

import { useMediaQuery } from './useMediaQuery'

afterEach(() => vi.unstubAllGlobals())

it('reads the query on the first render and follows its changes', () => {
  let matches = true
  const listeners = new Set<() => void>()
  vi.stubGlobal('matchMedia', (query: string) => ({
    get matches() { return query === '(max-width:1000px)' && matches },
    addEventListener: (_type: string, listener: () => void) => listeners.add(listener),
    removeEventListener: (_type: string, listener: () => void) => listeners.delete(listener),
  }))
  const { result, unmount } = renderHook(() => useMediaQuery('(max-width:1000px)'))
  expect(result.current).toBe(true)
  matches = false
  act(() => listeners.forEach((listener) => listener()))
  expect(result.current).toBe(false)
  unmount()
  expect(listeners.size).toBe(0)
})

it('does not match without a media query API', () => {
  vi.stubGlobal('matchMedia', undefined)
  expect(renderHook(() => useMediaQuery('(max-width:1000px)')).result.current).toBe(false)
})
