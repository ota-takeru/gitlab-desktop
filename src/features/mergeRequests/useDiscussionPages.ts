import { useQueryClient } from '@tanstack/react-query'
import { useCallback, useMemo } from 'react'
import type { Discussion, GitLabSnapshot } from '../../types/gitlab'
import { mergeDiscussionPages } from './discussionPaging'
import { useStoreInTransition } from '../shared/useStoreInTransition'

/**
 * Subscribes to the query cache for useSyncExternalStore. The cache notifies
 * synchronously when another component adds a query while it renders; calling
 * the listener then would update this component during that render, so the
 * notifications are passed on right after it, coalesced into one.
 */
export function useQueryCacheSubscription(): (listener: () => void) => () => void {
  const client = useQueryClient()
  return useCallback((listener: () => void) => {
    let scheduled = false
    let active = true
    const unsubscribe = client.getQueryCache().subscribe(() => {
      if (scheduled) return
      scheduled = true
      queueMicrotask(() => {
        scheduled = false
        if (active) listener()
      })
    })
    return () => {
      active = false
      unsubscribe()
    }
  }, [client])
}

export function useDiscussionPages(sessionId: string | null, projectId: string, iid: string, page: number, currentData: Discussion[] | null) {
  // Not compiled by React Compiler: the pages below depend on the cache's version, which they do not read, and the
  // compiler takes its dependencies from what the code reads, so it would keep the first pages.
  'use no memo'
  const client = useQueryClient()
  const matches = (queryKey: readonly unknown[]) => {
    if (queryKey[0] !== 'gitlab' || queryKey[1] !== sessionId || typeof queryKey[2] !== 'string') return false
    try { const query = JSON.parse(queryKey[2]); return query.kind === 'discussions' && query.projectId === projectId && query.iid === iid && query.page <= 10 } catch { return false }
  }
  const getSnapshot = () => client.getQueryCache().findAll({ predicate: (query) => matches(query.queryKey) }).map((query) => `${query.queryHash}:${query.state.dataUpdateCount}`).join('|')
  const version = useStoreInTransition(useQueryCacheSubscription(), getSnapshot)
  return useMemo(() => {
    const pages: Record<number, Discussion[]> = {}
    for (const [queryKey, result] of client.getQueriesData<{ snapshot: GitLabSnapshot<Discussion[]> | null }>({ predicate: (query) => matches(query.queryKey) })) {
      if (result?.snapshot) pages[JSON.parse(queryKey[2] as string).page] = result.snapshot.data
    }
    if (currentData) pages[page] = currentData
    return mergeDiscussionPages(pages)
  }, [client, currentData, iid, page, projectId, sessionId, version]) // eslint-disable-line react-hooks/exhaustive-deps
}
