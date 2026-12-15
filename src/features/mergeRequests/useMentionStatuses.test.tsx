import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { expect, it, vi } from 'vitest'

import { findMentionRanges } from '../../lib/mentionRanges'
import { useMentionStatuses } from './useMentionStatuses'

const { queryGitLab, cancelGitLabRequest } = vi.hoisted(() => ({ queryGitLab: vi.fn(), cancelGitLabRequest: vi.fn() }))
vi.mock('../../lib/gitlab', async (importOriginal) => ({
  ...await importOriginal<typeof import('../../lib/gitlab')>(), queryGitLab, cancelGitLabRequest,
}))

it('limits background lookups across editors, cancels dropped names and reuses answers', async () => {
  const client = new QueryClient()
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>
  const replies = new Map<string, (value: { data: null }) => void>()
  queryGitLab.mockImplementation(({ query }) => new Promise<{ data: null }>((resolve) => replies.set(query.username, resolve)))
  const known = [{ id: '1', name: 'Known', username: 'known' }]
  const first = renderHook((ranges: ReturnType<typeof findMentionRanges>) => useMentionStatuses('session', ranges, known), {
    initialProps: findMentionRanges('@known @one @One @two @three @four'), wrapper,
  })
  const fifth = findMentionRanges('@five')
  const other = renderHook(() => useMentionStatuses('session', fifth, known), { wrapper })
  try {
    expect(first.result.current?.get('known')).toBe('resolved')
    expect([...replies.keys()]).toEqual(['one', 'two'])
    expect(queryGitLab.mock.calls[0][0]).toMatchObject({ background: true, mode: 'network', sessionId: 'session' })
    replies.get('one')!({ data: null })
    await waitFor(() => expect(first.result.current?.get('one')).toBe('unresolved'))
    expect([...replies.keys()]).toEqual(['one', 'two', 'three'])
    first.rerender([])
    expect(cancelGitLabRequest).toHaveBeenCalledTimes(2)
    for (const [input] of queryGitLab.mock.calls.slice(1)) {
      expect(cancelGitLabRequest).toHaveBeenCalledWith('session', input.requestId)
    }
    replies.get('two')!({ data: null })
    replies.get('three')!({ data: null })
    await waitFor(() => expect(replies.has('five')).toBe(true))
    expect(replies.has('four')).toBe(false)
    first.rerender(findMentionRanges('@ONE'))
    expect(first.result.current?.get('one')).toBe('unresolved')
    expect(queryGitLab).toHaveBeenCalledTimes(4)
  } finally {
    first.unmount()
    other.unmount()
    for (const resolve of replies.values()) resolve({ data: null })
    client.clear()
  }
})
