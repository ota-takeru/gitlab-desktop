import { act, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'

import { setLocalePreference, translate } from '../i18n/i18n'
import { MergeRequestStateIcon } from './MergeRequestStateIcon'
import { RelativeTime } from './RelativeTime'

afterEach(async () => {
  vi.useRealTimers()
  await act(() => setLocalePreference('ja'))
})

it('updates the time and accessible state label without changing the MR', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-10-09T12:00:00Z'))
  render(<><RelativeTime value="2026-10-09T11:59:00Z" /><MergeRequestStateIcon state="opened" /></>)
  const label = translate('common.mergeRequestState.open')
  expect(screen.getByRole('img', { name: label })).toBeInTheDocument()
  expect(screen.getByText('1 分前')).toBeInTheDocument()
  await act(() => setLocalePreference('en'))
  expect(screen.getByRole('img', { name: 'Open' })).toBeInTheDocument()
  expect(screen.getByText('1 minute ago')).toBeInTheDocument()
  await act(() => setLocalePreference('ja'))
  expect(screen.getByRole('img', { name: label })).toBeInTheDocument()
  expect(screen.getByText('1 分前')).toBeInTheDocument()
})

it('shares a minute timer and stops it when the last time unmounts', () => {
  vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] })
  vi.setSystemTime(new Date('2026-10-09T12:00:00Z'))
  const first = render(<RelativeTime value="2026-10-09T11:59:00Z" />)
  const second = render(<RelativeTime value="2026-10-09T11:01:00Z" />)
  expect(vi.getTimerCount()).toBe(1)
  act(() => vi.advanceTimersByTime(60_000))
  expect(screen.getByText('2 分前')).toBeInTheDocument()
  expect(screen.getByText('1 時間前')).toBeInTheDocument()
  first.unmount()
  expect(vi.getTimerCount()).toBe(1)
  second.unmount()
  expect(vi.getTimerCount()).toBe(0)
})
