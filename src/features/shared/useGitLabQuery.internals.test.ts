import { QueriesObserver, QueryClient, QueryObserver, type QueryObserverOptions, type QueryObserverResult } from '@tanstack/react-query'
import { describe, expect, it, vi } from 'vitest'

// useTransitionQuery and useTransitionQueries (useGitLabQuery.ts) follow React Query's own hooks
// with members it keeps for them. These tests fail if an update of React Query changes them.

const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

function optimistic(client: QueryClient, key: string, queryFn = () => Promise.resolve(key)) {
  const options = client.defaultQueryOptions({ queryFn, queryKey: [key] })
  options._optimisticResults = 'optimistic'
  return options
}

describe('the React Query members the transition hooks rely on', () => {
  it('_optimisticResults: a query that will be read on mount is fetching before anything subscribes', () => {
    const client = new QueryClient()
    const options = optimistic(client, 'one')
    const observer = new QueryObserver(client, options)
    const result = observer.getOptimisticResult(options)
    expect(result.fetchStatus).toBe('fetching')
    expect(result.isPending).toBe(true)
    // Without it the result stays idle until the observer subscribes, and the first render shows no read.
    const plain = client.defaultQueryOptions({ queryFn: () => Promise.resolve('two'), queryKey: ['two'] })
    expect(new QueryObserver(client, plain).getOptimisticResult(plain).fetchStatus).toBe('idle')
  })

  it('trackResult: a subscriber is told only of changes to what was read from the result', async () => {
    const client = new QueryClient()
    client.setQueryData(['one'], 'held')
    const options = { ...optimistic(client, 'one', () => Promise.resolve('held')), staleTime: Infinity }
    const observer = new QueryObserver(client, options)
    void observer.trackResult(observer.getOptimisticResult(options)).data
    const listener = vi.fn()
    const unsubscribe = observer.subscribe(listener)
    await flush()
    // A refetch flips isFetching twice and leaves the same data: nothing read changed.
    await observer.refetch()
    await flush()
    expect(listener).not.toHaveBeenCalled()
    client.setQueryData(['one'], 'changed')
    await flush()
    expect(listener).toHaveBeenCalledTimes(1)
    unsubscribe()
  })

  it('updateResult: a change between rendering and subscribing reaches the new subscriber', async () => {
    const client = new QueryClient()
    client.setQueryData(['one'], 'held')
    const options = { ...optimistic(client, 'one'), staleTime: Infinity }
    const observer = new QueryObserver(client, options)
    void observer.trackResult(observer.getOptimisticResult(options)).data
    client.setQueryData(['one'], 'changed')
    const listener = vi.fn()
    const unsubscribe = observer.subscribe(listener)
    observer.updateResult()
    await flush()
    expect(listener).toHaveBeenCalled()
    expect(observer.getCurrentResult().data).toBe('changed')
    unsubscribe()
  })

  it('QueriesObserver.getOptimisticResult: the combined result is kept until a query changes', async () => {
    const client = new QueryClient()
    client.setQueryData(['one'], 'held one')
    client.setQueryData(['two'], 'held two')
    const queries = [{ ...optimistic(client, 'one'), staleTime: Infinity }, { ...optimistic(client, 'two'), staleTime: Infinity }] as QueryObserverOptions[]
    const combine = (results: QueryObserverResult[]) => ({ data: results.map((result) => result.data) })
    const observer = new QueriesObserver(client, queries, { combine })
    const [results, getCombinedResult, trackResult] = observer.getOptimisticResult(queries, combine)
    expect(results.map((result) => result.data)).toEqual(['held one', 'held two'])
    const first = getCombinedResult(trackResult())
    expect(first).toEqual({ data: ['held one', 'held two'] })

    const listener = vi.fn()
    const unsubscribe = observer.subscribe(listener)
    observer.setQueries(queries, { combine })
    const [, getAgain, trackAgain] = observer.getOptimisticResult(queries, combine)
    expect(getAgain(trackAgain())).toBe(first)

    client.setQueryData(['two'], 'changed')
    await flush()
    expect(listener).toHaveBeenCalled()
    const [, getChanged, trackChanged] = observer.getOptimisticResult(queries, combine)
    expect(getChanged(trackChanged())).toEqual({ data: ['held one', 'changed'] })
    unsubscribe()
  })
})
