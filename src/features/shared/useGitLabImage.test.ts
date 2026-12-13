import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderHook, waitFor } from '@testing-library/react'
import { createElement, type ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const getGitLabImage = vi.hoisted(() => vi.fn((_session: string, url: string) => Promise.resolve(`data:${url}`)))
vi.mock('../../lib/gitlab', () => ({ getGitLabImage }))

import { useGitLabImage } from './useGitLabImage'

async function show(client: QueryClient, session: string, url: string) {
  const wrapper = ({ children }: { children: ReactNode }) => createElement(QueryClientProvider, { client }, children)
  const { result, unmount } = renderHook(() => useGitLabImage(session, url), { wrapper })
  await waitFor(() => expect(result.current.ready).toBe(true))
  const data = result.current.data
  unmount()
  return data
}

describe('GitLab image cache', () => {
  beforeEach(() => {
    vi.useRealTimers()
    getGitLabImage.mockClear()
  })

  it('keeps an image shown just now, and lets go of it once no one has shown it for a while', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const client = new QueryClient()
    expect(await show(client, 's', 'a')).toBe('data:a')
    expect(await show(client, 's', 'a')).toBe('data:a')
    expect(getGitLabImage).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(2 * 60_000 + 1)
    await show(client, 's', 'a')
    expect(getGitLabImage).toHaveBeenCalledTimes(2)
  })

  it('reads an image of each session apart, and again once the session’s reads are removed', async () => {
    const client = new QueryClient()
    await show(client, 's', 'a')
    await show(client, 't', 'a')
    expect(getGitLabImage).toHaveBeenCalledTimes(2)
    // As on a logout or an account replacement.
    client.removeQueries({ queryKey: ['gitlab'] })
    await show(client, 's', 'a')
    expect(getGitLabImage).toHaveBeenCalledTimes(3)
  })

  it('asks again for an image that failed when it is shown again', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    getGitLabImage.mockRejectedValueOnce(new Error('offline'))
    expect(await show(client, 's', 'a')).toBeNull()
    expect(await show(client, 's', 'a')).toBe('data:a')
  })
})
