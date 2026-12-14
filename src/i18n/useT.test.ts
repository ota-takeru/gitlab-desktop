import { act, renderHook } from '@testing-library/react'
import { expect, it } from 'vitest'

import { setLocalePreference } from './i18n'
import { useT } from './useT'

it('shares a translator per language and reads the latest messages even through a retained callback', async () => {
  await setLocalePreference('ja')
  const { result, rerender } = renderHook(() => useT())
  const japanese = result.current
  expect(japanese('common.feedback.cancel')).toBe('キャンセル')
  rerender()
  expect(result.current).toBe(japanese)

  await act(async () => setLocalePreference('en'))
  expect(result.current).not.toBe(japanese)
  expect(result.current('common.feedback.cancel')).toBe('Cancel')
  expect(japanese('common.feedback.cancel')).toBe('Cancel')

  await act(async () => setLocalePreference('ja'))
  expect(result.current).toBe(japanese)
  expect(result.current('common.feedback.cancel')).toBe('キャンセル')
})
