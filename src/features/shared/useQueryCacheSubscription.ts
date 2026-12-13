import { matchQuery, useQueryClient, type Query, type QueryCache, type QueryKey } from '@tanstack/react-query'
import { useMemo } from 'react'

/** Keep only references to matching queries while subscribed. React Query owns their data and lifetime. */
function querySelection(cache: QueryCache, queryKey: QueryKey) {
  const filters = { queryKey }
  let selected: Set<Query> | undefined
  const getQueries = () => selected ? [...selected] : cache.findAll(filters)
  const getVersion = () => getQueries()
    .map((query) => `${query.queryHash}:${query.state.status}:${query.state.dataUpdateCount}:${query.state.errorUpdateCount}`).join('|')

  const subscribe = (listener: () => void) => {
    // A hidden screen stops listening. Rebuild its selection from the cache when it returns.
    const current = new Set(cache.findAll(filters))
    selected = current
    let scheduled = false
    const unsubscribe = cache.subscribe(({ type, query }) => {
      if (type === 'added' && matchQuery(filters, query)) current.add(query)
      else if (type === 'removed') {
        if (!current.delete(query)) return
      } else if (type !== 'updated' || !current.has(query)) return
      // A query can be added while a component renders. Only notify after that render.
      if (scheduled) return
      scheduled = true
      queueMicrotask(() => {
        scheduled = false
        if (selected === current) listener()
      })
    })
    return () => {
      selected = undefined
      unsubscribe()
    }
  }
  return { getQueries, getVersion, subscribe }
}

export function useQueryCacheSubscription(queryKey: QueryKey) {
  const cache = useQueryClient().getQueryCache()
  return useMemo(() => querySelection(cache, queryKey), [cache, queryKey])
}
