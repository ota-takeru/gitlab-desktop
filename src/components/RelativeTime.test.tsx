import { act, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'

import { setLocalePreference, translate } from '../i18n/i18n'
import { MergeRequestStateIcon } from './MergeRequestStateIcon'
import { RelativeTime } from './RelativeTime'
import { remeasureRelativeTimes } from './relativeTimeClock'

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

it('measures a time shown later from the same moment as the times already shown', () => {
  vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] })
  vi.setSystemTime(new Date('2026-10-09T12:00:00Z'))
  const earlier = render(<RelativeTime value="2026-10-09T11:58:01Z" />)
  expect(within(earlier.container).getByText('1 分前')).toBeInTheDocument()
  // A reply posted after it arrives just before the next tick. Measured from its own render it would read
  // 「2 分前」 under a comment that reads 「1 分前」.
  vi.setSystemTime(new Date('2026-10-09T12:00:59Z'))
  const later = render(<RelativeTime value="2026-10-09T11:58:30Z" />)
  expect(within(later.container).getByText('1 分前')).toBeInTheDocument()
  // Posted after the last tick, and a little ahead of this computer's clock: 「今」, not today's date.
  const justPosted = render(<RelativeTime value="2026-10-09T12:01:05Z" />)
  expect(within(justPosted.container).getByText('今')).toBeInTheDocument()
  act(() => { window.dispatchEvent(new Event('focus')) })
  expect(within(earlier.container).getByText('2 分前')).toBeInTheDocument()
  expect(within(later.container).getByText('2 分前')).toBeInTheDocument()
  expect(within(justPosted.container).getByText('今')).toBeInTheDocument()
  earlier.unmount()
  later.unmount()
  justPosted.unmount()
})

it('catches up when the window shows again after its timers stopped', () => {
  vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] })
  vi.setSystemTime(new Date('2026-10-09T12:00:00Z'))
  const view = render(<RelativeTime value="2026-10-09T11:59:00Z" />)
  expect(within(view.container).getByText('1 分前')).toBeInTheDocument()
  vi.setSystemTime(new Date('2026-10-09T12:30:00Z'))
  act(() => { document.dispatchEvent(new Event('visibilitychange')) })
  expect(within(view.container).getByText('31 分前')).toBeInTheDocument()
  view.unmount()
  expect(vi.getTimerCount()).toBe(0)
})

it('measures the times again when GitLab data arrives, such as after a refresh', () => {
  vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] })
  vi.setSystemTime(new Date('2026-10-09T12:00:00Z'))
  const view = render(<RelativeTime value="2026-10-09T11:59:00Z" />)
  expect(within(view.container).getByText('1 分前')).toBeInTheDocument()
  vi.setSystemTime(new Date('2026-10-09T12:00:50Z'))
  act(() => remeasureRelativeTimes())
  expect(within(view.container).getByText('1 分前')).toBeInTheDocument()
  vi.setSystemTime(new Date('2026-10-09T12:01:00Z'))
  act(() => remeasureRelativeTimes())
  expect(within(view.container).getByText('2 分前')).toBeInTheDocument()
  // Data arriving in a burst re-measures once.
  vi.setSystemTime(new Date('2026-10-09T12:01:00.500Z'))
  act(() => remeasureRelativeTimes())
  vi.setSystemTime(new Date('2026-10-09T12:02:00Z'))
  expect(within(view.container).getByText('2 分前')).toBeInTheDocument()
  view.unmount()
})
