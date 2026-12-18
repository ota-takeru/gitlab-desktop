import { describe, expect, it } from 'vitest'

import { formatMergeRequestState, formatRelativeTime, shortSha } from './format'

const now = Date.parse('2026-10-09T12:00:00.000Z')

describe('formatRelativeTime', () => {
  it('uses short relative units for the last week', () => {
    expect(formatRelativeTime('2026-10-09T11:59:30.000Z', now)).toBe('今')
    expect(formatRelativeTime('2026-10-09T11:45:00.000Z', now)).toBe('15 分前')
    expect(formatRelativeTime('2026-10-09T09:00:00.000Z', now)).toBe('3 時間前')
    expect(formatRelativeTime('2026-10-07T12:00:00.000Z', now)).toBe('一昨日')
    expect(formatRelativeTime('2026-10-04T12:00:00.000Z', now)).toBe('5 日前')
  })

  it('counts days by the local calendar after the first hour', () => {
    const morning = new Date(2026, 9, 9, 9, 0).getTime()
    expect(formatRelativeTime(new Date(2026, 9, 9, 1, 0).getTime(), morning)).toBe('8 時間前')
    expect(formatRelativeTime(new Date(2026, 9, 8, 23, 0).getTime(), morning)).toBe('昨日')
    expect(formatRelativeTime(new Date(2026, 9, 7, 23, 0).getTime(), morning)).toBe('一昨日')
    expect(formatRelativeTime(new Date(2026, 9, 8, 8, 30).getTime(), new Date(2026, 9, 9, 0, 10).getTime())).toBe('昨日')
    expect(formatRelativeTime(new Date(2026, 9, 8, 23, 50).getTime(), new Date(2026, 9, 9, 0, 10).getTime())).toBe('20 分前')
  })

  it('falls back to a calendar date for older, future and other-year values', () => {
    expect(formatRelativeTime('2026-09-01T12:00:00.000Z', now)).toBe('9/1')
    expect(formatRelativeTime('2025-09-01T12:00:00.000Z', now)).toBe('2025/9/1')
    expect(formatRelativeTime('2026-10-20T12:00:00.000Z', now)).toBe('10/20')
  })

  it('reads a time slightly ahead of this computer as now, so a new comment does not look older', () => {
    expect(formatRelativeTime('2026-10-09T12:00:40.000Z', now)).toBe('今')
    expect(formatRelativeTime('2026-10-09T12:09:00.000Z', now)).toBe('今')
    expect(formatRelativeTime('2026-10-09T12:10:00.000Z', now)).toBe('10/9')
  })

  it('keeps unparsable values visible instead of hiding them', () => {
    expect(formatRelativeTime('unknown', now)).toBe('unknown')
  })
})

describe('formatMergeRequestState', () => {
  it('maps GitLab states and keeps unknown states visible', () => {
    expect(formatMergeRequestState('opened')).toBe('Open')
    expect(formatMergeRequestState('merged')).toBe('Merged')
    expect(formatMergeRequestState('closed')).toBe('Closed')
    expect(formatMergeRequestState('something')).toBe('something')
    expect(formatMergeRequestState('')).toBe('Unknown')
  })
})

describe('shortSha', () => {
  it('shortens full SHAs only', () => {
    expect(shortSha('a1b2c3d4e5f60718293a')).toBe('a1b2c3d4')
    expect(shortSha('a1b2c3d')).toBe('a1b2c3d')
  })
})
