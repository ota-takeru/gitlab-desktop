import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { Diff, DiffsQuery, GitLabSnapshot } from '../../types/gitlab'
import { useAllDiffPages } from './useAllDiffPages'

const { queryGitLab } = vi.hoisted(() => ({ queryGitLab: vi.fn() }))

vi.mock('../../lib/gitlab', () => ({
  cancelGitLabRequest: vi.fn(),
  createRequestId: () => 'request',
  normalizeGitLabError: (error: unknown) => error,
  queryGitLab,
}))

const query: DiffsQuery = { headSha: 'head', iid: '1', kind: 'diffs', page: 1, projectId: '42' }

function diff(page: number): Diff {
  return { collapsed: false, deletedFile: false, diff: '', newFile: false, newPath: `file${page}.ts`, oldPath: `file${page}.ts`, renamedFile: false, tooLarge: false }
}

function page(number: number, totalPages: number | null, last = totalPages ?? 0): GitLabSnapshot<Diff[]> {
  return { completeness: 'page', data: [diff(number)], fetchedAt: number, nextPage: number < last ? number + 1 : null, source: 'network', totalPages }
}

/** GitLab's answers, one per page, given when the test says so; nothing is saved on disk. */
function answerPages() {
  const waiting = new Map<number, (snapshot: GitLabSnapshot<Diff[]> | Promise<never>) => void>()
  const asked: Array<{ background: boolean; page: number }> = []
  queryGitLab.mockImplementation(({ background, mode, query: read }: { background?: boolean; mode: string; query: DiffsQuery }) => {
    if (mode === 'cache') return Promise.resolve(null)
    asked.push({ background: Boolean(background), page: read.page })
    return new Promise((resolve) => { waiting.set(read.page, resolve) })
  })
  return {
    answer: (snapshot: GitLabSnapshot<Diff[]>, number: number) => waiting.get(number)!(snapshot),
    fail: (code: string, number: number) => waiting.get(number)!(Promise.reject({ code, message: 'failed' })),
    asked,
  }
}

function setup(staleTime = 0) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime } } })
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>
  return { client, ...renderHook(() => useAllDiffPages('s', query), { wrapper }) }
}

describe('useAllDiffPages', () => {
  beforeEach(() => { queryGitLab.mockReset() })

  it('reads the pages after the one being read ahead, a few at a time, and keeps their order', async () => {
    const { answer, asked } = answerPages()
    const { result } = setup()
    await waitFor(() => expect(asked).toHaveLength(1))
    answer(page(1, 5), 1)
    // Page 2 is being read, with pages 3 and 4 read ahead beside it.
    await waitFor(() => expect(asked.map((read) => read.page)).toEqual([1, 2, 3, 4]))
    expect(asked.filter((read) => read.background).map((read) => read.page)).toEqual([3, 4])
    expect(result.current.loading).toBe(true)
    expect(result.current.data?.map((item) => item.newPath)).toEqual(['file1.ts'])

    // Pages read ahead wait for the page before them, and are then taken at once.
    answer(page(4, 5), 4)
    answer(page(3, 5), 3)
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(result.current.data).toHaveLength(1)
    answer(page(2, 5), 2)
    await waitFor(() => expect(result.current.data).toHaveLength(4))
    // Page 5 is the last, so nothing past it is read.
    await waitFor(() => expect(asked.map((read) => read.page)).toEqual([1, 2, 3, 4, 5]))
    expect(result.current.loading).toBe(true)

    answer(page(5, 5), 5)
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.data?.map((item) => item.newPath)).toEqual(['file1.ts', 'file2.ts', 'file3.ts', 'file4.ts', 'file5.ts'])
    expect(result.current.snapshot?.completeness).toBe('complete')
  })

  it('reads one page after another when GitLab has not reported the page count', async () => {
    const { answer, asked } = answerPages()
    const { result } = setup()
    for (const number of [1, 2, 3]) {
      await waitFor(() => expect(asked).toHaveLength(number))
      answer(page(number, null, 3), number)
    }
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(asked.map((read) => read.page)).toEqual([1, 2, 3])
    expect(result.current.data).toHaveLength(3)
  })

  it('stops refreshing after a network error, keeps the old snapshot and can retry', async () => {
    const { answer, asked, fail } = answerPages()
    const { result } = setup(30_000)
    await waitFor(() => expect(asked).toHaveLength(1))
    answer(page(1, 1), 1)
    await waitFor(() => expect(result.current.data).toHaveLength(1))

    act(() => result.current.refresh())
    await waitFor(() => expect(asked).toHaveLength(2))
    fail('NETWORK', 1)
    await waitFor(() => expect(result.current.error?.code).toBe('NETWORK'))
    expect(result.current.data).toHaveLength(1)
    expect(result.current.stale).toBe(true)
    expect(result.current.refreshing).toBe(false)

    act(() => result.current.refresh())
    await waitFor(() => expect(asked).toHaveLength(3))
    answer(page(1, 1), 1)
    await waitFor(() => expect(result.current.error).toBeNull())
    expect(result.current.refreshing).toBe(false)
  })

  it.each(['FORBIDDEN', 'NOT_FOUND', 'AUTH_REQUIRED'])('refreshes both fresh pages, discards the list on %s and recovers on retry', async (code) => {
    const { answer, asked, fail } = answerPages()
    const { result } = setup(30_000)
    for (const number of [1, 2]) {
      await waitFor(() => expect(asked).toHaveLength(number))
      answer(page(number, 2), number)
    }
    await waitFor(() => expect(result.current.data).toHaveLength(2))

    act(() => result.current.refresh())
    await waitFor(() => expect(asked.map((read) => read.page)).toEqual([1, 2, 1, 2]))
    answer(page(1, 2), 1)
    fail(code, 2)
    await waitFor(() => expect(result.current.error?.code).toBe(code))
    expect(result.current.data).toBeNull()
    expect(result.current.snapshot).toBeNull()
    expect(result.current.refreshing).toBe(false)

    act(() => result.current.refresh())
    await waitFor(() => expect(asked).toHaveLength(6))
    answer(page(1, 2), 1)
    answer(page(2, 2), 2)
    await waitFor(() => expect(result.current.data).toHaveLength(2))
    expect(result.current.error).toBeNull()
  })

  it('shows the pages held at once when the diff is shown again, reading only the first one again', async () => {
    const { answer, asked } = answerPages()
    const { client, result, unmount } = setup()
    for (const number of [1, 2]) {
      await waitFor(() => expect(asked).toHaveLength(number))
      answer(page(number, null, 2), number)
    }
    await waitFor(() => expect(result.current.loading).toBe(false))
    unmount()
    asked.length = 0

    const again = renderHook(() => useAllDiffPages('s', query), { wrapper: ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider> })
    expect(again.result.current.loading).toBe(false)
    expect(again.result.current.data).toHaveLength(2)
    await new Promise((resolve) => setTimeout(resolve, 20))
    // The client's queries go stale at once here, so the first page is read again; the second stays as held.
    expect(asked.map((read) => read.page)).toEqual([1])
  })
})
