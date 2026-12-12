import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { useDebouncedValue } from './useDebouncedValue'

beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { vi.useRealTimers() })

it('gives the first value at once and a later one only after it stays for the delay', () => {
  const { rerender, result } = renderHook(({ value }) => useDebouncedValue(value), { initialProps: { value: 'a' } })
  expect(result.current).toBe('a')

  rerender({ value: 'ab' })
  act(() => { vi.advanceTimersByTime(300) })
  rerender({ value: 'abc' })
  act(() => { vi.advanceTimersByTime(300) })
  // Each change starts the wait again, so the value in between never shows.
  expect(result.current).toBe('a')
  act(() => { vi.advanceTimersByTime(50) })
  expect(result.current).toBe('abc')
})
