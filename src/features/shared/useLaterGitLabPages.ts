import { useQueryClient } from '@tanstack/react-query'
import { useMemo } from 'react'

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
export function useLaterGitLabPages<Q extends PagedQuery>(sessionId: string | null, query: Q | null, max = Infinity): LaterGitLabPages<GitLabQueryData<Q>> {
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
  const count = useStoreInTransition(subscribe, heldCount)
  const reads = Array.from({ length: count }, (_, index) => pageOf(index)).flatMap((page): GitLabRead<Q>[] => page ? [{ query: page, refetchOnMount: false, refetchOnWindowFocus: false, refreshIntervalMs: false }] : [])
  const pages = useGitLabQueries(sessionId, reads, keepPageStates<GitLabQueryData<Q>>)
  const next = count < max ? pageOf(count) : null
  return {
    // A read the reader asked for, so it does not yield to the screen's other reads.
    loadNext: () => { if (sessionId && next) prefetchGitLabQuery(queryClient, sessionId, next, false) },
    pages,
    refresh: () => { for (const page of pages) void page.refresh() },
  }
}

function keepPageStates<T>(pages: GitLabPageState<T>[]): GitLabPageState<T>[] {
  return pages
}
