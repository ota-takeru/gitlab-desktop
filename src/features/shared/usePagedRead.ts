import { useQueryClient } from '@tanstack/react-query'
import { useMemo, useState } from 'react'

import type { GitLabQuery, GitLabQueryData } from '../../types/gitlab'
import { gitLabQueryKey, prefetchGitLabQuery, useGitLabQueries, type GitLabPageState, type GitLabRead } from './useGitLabQuery'
import { useQueryCacheSubscription } from './useQueryCacheSubscription'
import { useStoreInTransition } from './useStoreInTransition'

type PagedQuery = GitLabQuery & { page: number }

/** The pages after a list's first one: read in turn by `loadNext`, they are shown while the cache holds them. */
export interface LaterGitLabPages<T> {
  /** From the page after the first one, in turn; the last one may still be reading or have failed. */
  pages: GitLabPageState<T>[]
  /** Starts reading the page after the last one. */
  loadNext: () => void
  /** Reads every one of them again. */
  refresh: () => void
}

/**
 * The pages after `query`'s page, as far as the list was scrolled: those of the query held in the query cache, in
 * turn, at most `max`. The count of pages loaded is the cache's, kept with the pages and gone with them, so the list
 * shows the pages still held when it, or its conditions, come back. Starting a page's read puts it in the cache,
 * which adds it. A later page is read again only by `refresh`, not every minute nor when the list shows again, so
 * scrolling far does not add requests. Null `query` reads none.
 */
export function useAccumulatedPages<Q extends PagedQuery>(sessionId: string | null, query: Q | null, max = Infinity, resetOnRefresh = false): LaterGitLabPages<GitLabQueryData<Q>> {
  const queryClient = useQueryClient()
  const pageOf = (index: number): Q | null => query ? { ...query, page: query.page + index + 1 } : null
  // A page joins the list once its read is in the cache, read or not; the count changes as the cache does.
  const heldCount = () => {
    if (!sessionId || !query) return 0
    let count = 0
    while (count < max && queryClient.getQueryState(gitLabQueryKey(sessionId, pageOf(count))) !== undefined) count += 1
    return count
  }
  const key = useMemo(() => {
    if (!query) return gitLabQueryKey(sessionId ?? '', null)
    const filters = { ...query } as Partial<Q>
    delete filters.page
    return ['gitlab', sessionId, filters]
  }, [query, sessionId])
  const { subscribe } = useQueryCacheSubscription(key)
  const held = useStoreInTransition(subscribe, resetOnRefresh ? () => 0 : heldCount)
  const [page, setPage] = usePagedRead()
  const count = resetOnRefresh ? page - 1 : held
  const reads = Array.from({ length: count }, (_, index) => pageOf(index)).flatMap((page): GitLabRead<Q>[] => page ? [{ query: page, ...(resetOnRefresh ? {} : { refetchOnMount: false, refetchOnWindowFocus: false }), refreshIntervalMs: false }] : [])
  const pages = usePageWindow(sessionId, reads)
  const next = count < max ? pageOf(count) : null
  return {
    // A read the reader asked for, so it does not yield to the screen's other reads.
    loadNext: () => {
      if (!sessionId || !next) return
      if (resetOnRefresh) setPage(page + 1)
      else prefetchGitLabQuery(queryClient, sessionId, next, false)
    },
    pages,
    refresh: () => {
      if (resetOnRefresh) setPage(1)
      else for (const page of pages) void page.refresh()
    },
  }
}

function keepPageStates<T>(pages: GitLabPageState<T>[]): GitLabPageState<T>[] {
  return pages
}

/** A route supplies the page when it owns the list. A local list resets when its key changes. */
export function usePagedRead(key = '', route?: { page: number; change: (page: number) => void }) {
  const [local, setLocal] = useState({ key, page: 1 })
  const page = route?.page ?? (local.key === key ? local.page : 1)
  const setPage = (next: number) => {
    if (route) route.change(next)
    else setLocal({ key, page: next })
  }
  return [page, setPage] as const
}

/** The page order is supplied by the caller, including reverse windows for discussions. */
export function usePageWindow<Q extends GitLabQuery>(sessionId: string | null, reads: readonly GitLabRead<Q>[]) {
  return useGitLabQueries(sessionId, reads, keepPageStates<GitLabQueryData<Q>>)
}
