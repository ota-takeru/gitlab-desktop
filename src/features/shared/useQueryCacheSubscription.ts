import { useQueryClient } from '@tanstack/react-query'
import { useCallback } from 'react'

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
