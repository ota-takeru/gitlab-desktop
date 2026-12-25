import { hashKey, keepPreviousData, notifyManager, QueriesObserver, QueryObserver, useQueryClient, type Query, type QueryClient, type QueryKey, type QueryObserverOptions, type QueryObserverResult, type UseQueryOptions } from '@tanstack/react-query'
import { startTransition, useCallback, useEffect, useMemo, useReducer, useRef, useState, useSyncExternalStore } from 'react'
import { useGitLabConnectivity } from '../connectivity'
import { useQueryRefreshAllowed, useQueryRetention } from './QueryRefreshPolicy'
import { useMemoryPressure } from './MemoryPressure'
import { useScreenReads, useScreenReady } from '../../app/stack/context'
import { translate } from '../../i18n/i18n'

import { cancelGitLabRequest, createRequestId, normalizeGitLabError, queryGitLab } from '../../lib/gitlab'
import {
  GitLabCommandError,
  isAccessDenied,
  type GitLabQuery,
  type GitLabQueryData,
  type GitLabSnapshot,
} from '../../types/gitlab'

export interface GitLabQueryState<T> {
  data: T | null
  snapshot: GitLabSnapshot<T> | null
  loading: boolean
  /** No answer yet, and the saved data has not been checked. */
  checkingSavedData: boolean
  refreshing: boolean
  /** The data belongs to the previous query of a `keepPrevious` caller while the current one loads. */
  previous: boolean
  error: GitLabCommandError | null
  stale: boolean
  refresh: () => void
}

/** One read of useGitLabQueries; its refresh resolves once the read ends. */
export interface GitLabPageState<T> extends Omit<GitLabQueryState<T>, 'previous' | 'refresh'> {
  refresh: () => Promise<unknown>
}

/** How often a read that GitLab last failed to answer is tried again by itself. */
const FAILED_REFRESH_INTERVAL_MS = 5 * 60_000
/** The same after GitLab was not reached at all, which costs it nothing and may last only a moment. */
const UNREACHED_REFRESH_INTERVAL_MS = 60_000
/** Short of memory, data on screen is refreshed this many times less often, so the app wakes less. */
const CONSTRAINED_REFRESH_FACTOR = 3

interface LoadedQuery<T> {
  snapshot: GitLabSnapshot<T> | null
  error: GitLabCommandError | null
}

type LoadedResult<T> = QueryObserverResult<LoadedQuery<T>, GitLabCommandError>

/**
 * The cache key of a GitLab read. React Query hashes the query with its fields sorted, so the order
 * they are written in does not matter, and a filter naming some of them
 * (`['gitlab', sessionId, { kind: 'todos' }]`) finds every read with those values.
 */
export function gitLabQueryKey(sessionId: string, query: GitLabQuery | null): readonly ['gitlab', string, GitLabQuery | null] {
  return ['gitlab', sessionId, query]
}

interface ReadOptions {
  /**
   * Replaces the default 60-second refresh of open reviews, e.g. 15 seconds
   * for a running pipeline; false turns it off, except that a background read
   * that failed is tried again, as nothing on screen offers to. It still runs
   * only while the window is visible and auto refresh is allowed.
   */
  refreshIntervalMs?: number | false
  /** Skip window-focus reads when another signal, such as a changed MR, decides when to refresh. */
  refetchOnWindowFocus?: false
  /** Nothing on screen waits for it (the workspace monitor), so it yields to the screen's reads. */
  background?: boolean
  /** The answer never changes, such as one for a commit's SHA: once held or saved, it is not read again. */
  immutable?: boolean
}

interface ReadSettings {
  autoRefresh: boolean
  gcTime: number | undefined
  memoryConstrained: boolean
}

function useReadSettings(): ReadSettings {
  return { autoRefresh: useQueryRefreshAllowed(), gcTime: useQueryRetention(), memoryConstrained: useMemoryPressure() }
}

/**
 * The React Query options of one GitLab read. Rust owns the durable, account-scoped cache: the query
 * function hydrates the key from that cache before asking Rust for a network refresh.
 */
function gitLabReadOptions<Q extends GitLabQuery>(
  queryClient: QueryClient,
  sessionId: string | null,
  query: Q | null,
  { background = false, immutable = false, refetchOnMount, refetchOnWindowFocus, refreshIntervalMs }: ReadOptions & { refetchOnMount?: false | 'always' },
  { autoRefresh, gcTime, memoryConstrained }: ReadSettings,
): UseQueryOptions<LoadedQuery<GitLabQueryData<Q>>, GitLabCommandError, LoadedQuery<GitLabQueryData<Q>>, QueryKey> {
  const queryKey = gitLabQueryKey(sessionId ?? '', query)
  return {
    enabled: Boolean(sessionId && query),
    ...(refetchOnMount === undefined ? {} : { refetchOnMount }),
    ...(immutable ? { staleTime: (current) => current.state.data?.snapshot ? Infinity : 0 } : {}),
    // An explicit undefined would replace the client's default rather than keep it.
    ...(gcTime === undefined ? {} : { gcTime }),
    // After a failed read polling goes on more slowly instead of stopping, so a passing network
    // error does not freeze the screen; a lost permission or a missing resource is not asked again.
    refetchInterval: (current) => {
      if (!autoRefresh || document.visibilityState !== 'visible' || !query) return false
      const failure = current.state.error ?? current.state.data?.error
      if (isAccessDenied(failure)) return false
      if (refreshIntervalMs === undefined ? !['mrs', 'mr', 'notes', 'discussions', 'drafts', 'todos', 'approvals', 'mrApprovals', 'mrAwards', 'noteAwards'].includes(query.kind) : refreshIntervalMs === false && !(background && failure)) return false
      const interval = refreshIntervalMs || 60_000
      if (failure?.code === 'QUEUE_BUSY') return 3000
      if (failure) return Math.max(interval, failedInterval(failure), failure.retryAfterMs ?? 0)
      return memoryConstrained ? interval * CONSTRAINED_REFRESH_FACTOR : interval
    },
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: refetchOnWindowFocus ?? ((current) => {
      const failure = current.state.error ?? current.state.data?.error
      // Comments may have been added while the user was in another window, so they are read again on every return.
      if (autoRefresh && !failure && query?.kind === 'discussions') return 'always'
      const interval = failure ? failedInterval(failure) : refreshIntervalMs || 60_000
      return autoRefresh && !isAccessDenied(failure) && Date.now() - Math.max(current.state.dataUpdatedAt, current.state.errorUpdatedAt) > interval
    }),
    refetchOnReconnect: (current) => {
      const failure = current.state.error ?? current.state.data?.error
      return autoRefresh && !isAccessDenied(failure) && (failure ? 'always' : true)
    },
    queryFn: ({ signal }) => {
      // React Query only calls queryFn while enabled, but keep this guard for
      // type safety and for future callers that manually refetch a disabled key.
      if (!sessionId || !query) {
        return Promise.reject(new GitLabCommandError({ code: 'AUTH_REQUIRED', message: translate('common.gitlab.connectRequired') }))
      }
      // A refresh of data already on screen goes straight to the network: publishing
      // the older disk copy first would flip the view to 「保存済み」 and back.
      const shown = queryClient.getQueryData<LoadedQuery<GitLabQueryData<Q>>>(queryKey)?.snapshot ?? null
      return fetchGitLabQuery(sessionId, query, background, signal, shown, (snapshot) => {
        // Publish the cache hit while the network request is still in flight;
        // observers can render it immediately with `refreshing=true`.
        queryClient.setQueryData<LoadedQuery<GitLabQueryData<Q>>>(queryKey, { error: null, snapshot })
      }, immutable)
    },
    queryKey,
  }
}

function failedInterval(failure: GitLabCommandError): number {
  return isUnreached(failure) ? UNREACHED_REFRESH_INTERVAL_MS : FAILED_REFRESH_INTERVAL_MS
}

/** No connection, or one that broke; a server error of GitLab has the same code, but came as an answer. */
function isUnreached(failure: GitLabCommandError | null | undefined): boolean {
  return failure?.code === 'NETWORK' && !failure.detail?.startsWith('HTTP ')
}

/**
 * Once a read reaches GitLab after an outage, the reads on screen that did not are read again at once, so
 * the screen does not wait for the next try of each. A read that GitLab answered with a server error is
 * among them only when it is as old as a refresh: one that always fails is not sent after every success.
 */
export function useRefreshOnceReached(enabled: boolean): void {
  const queryClient = useQueryClient()
  const { failing } = useGitLabConnectivity()
  const wasFailing = useRef(failing)
  useEffect(() => {
    if (wasFailing.current && !failing && enabled) {
      void queryClient.refetchQueries({
        predicate: ({ state }) => {
          const failure = (state.error as GitLabCommandError | null) ?? (state.data as LoadedQuery<unknown> | undefined)?.error
          return isUnreached(failure) || failure?.code === 'NETWORK' && Date.now() - Math.max(state.dataUpdatedAt, state.errorUpdatedAt) >= UNREACHED_REFRESH_INTERVAL_MS
        },
        queryKey: ['gitlab'],
        type: 'active',
      }, { cancelRefetch: false })
    }
    wasFailing.current = failing
  }, [enabled, failing, queryClient])
}

/** What a read shows, apart from the check of the saved data and the refresh. */
function readState<T>(loaded: LoadedResult<T>, hasQuery: boolean) {
  // Every hook without a query shares one disabled key, so nothing stored there belongs to the caller.
  const error = hasQuery ? loaded.error ?? loaded.data?.error ?? null : null
  // A denied read stays in an errored, empty state so React Query does not recreate an active
  // observer and immediately retry it. Rust also removes the durable snapshot for these responses.
  const snapshot = isAccessDenied(error) || !hasQuery ? null : loaded.data?.snapshot ?? null
  return {
    data: snapshot?.data ?? null,
    error,
    loading: loaded.isPending && !snapshot,
    previous: loaded.isPlaceholderData && Boolean(snapshot),
    refreshing: loaded.isFetching && Boolean(snapshot),
    snapshot,
    stale: Boolean(snapshot && (snapshot.source === 'cache' || error)),
  }
}

/** What a read held in the cache shows, as useGitLabQuery would show it, without following it. */
export function heldGitLabRead<T>(query: Query): Pick<GitLabQueryState<T>, 'data' | 'error' | 'loading' | 'snapshot'> {
  const loaded = query.state.data as LoadedQuery<T> | undefined
  const error = (query.state.error as GitLabCommandError | null) ?? loaded?.error ?? null
  const snapshot = isAccessDenied(error) ? null : loaded?.snapshot ?? null
  return { data: snapshot?.data ?? null, error, loading: query.state.status === 'pending' && !snapshot, snapshot }
}

/** Asks for a new sign-in when GitLab refused the session. */
function useAuthRequiredNotice(sessionId: string | null, error: GitLabCommandError | null | undefined): void {
  useEffect(() => {
    if (error?.code === 'AUTH_REQUIRED' && sessionId) globalThis.dispatchEvent(new CustomEvent('gitlab-auth-required', { detail: { sessionId } }))
  }, [error, sessionId])
}

/** A screen waiting to show (see ScreenStack) stays out of sight while `waiting`. */
function useHoldScreen(waiting: boolean): void {
  const holdScreen = useScreenReady()
  useEffect(() => {
    if (waiting && holdScreen) return holdScreen()
  }, [holdScreen, waiting])
}

/**
 * Cache-first query adapter backed by TanStack Query.
 *
 * Rust owns the durable, account-scoped cache. The query function hydrates the
 * current key from that cache before asking Rust for a network refresh. A
 * refresh failure keeps the hydrated snapshot visible and is surfaced through
 * the returned error field instead of replacing the page with a spinner.
 */
export function useGitLabQuery<Q extends GitLabQuery>(
  sessionId: string | null,
  query: Q | null,
  options: ReadOptions & { /** Read again each time it is shown, also moments after the last read, as for what the user may just have changed. */ refetchOnMount?: 'always'; /** Always, or only after the queries it accepts, such as an earlier version of the same file. */ keepPrevious?: boolean | ((previous: Q) => boolean) } = {},
): GitLabQueryState<GitLabQueryData<Q>> {
  const { background = false, keepPrevious } = options
  const queryClient = useQueryClient()
  const settings = useReadSettings()
  const loaded = useTransitionQuery<LoadedQuery<GitLabQueryData<Q>>, GitLabCommandError>({
    ...gitLabReadOptions(queryClient, sessionId, query, options, settings),
    // Another page or filter of the same list keeps the rows on screen, marked as
    // updating, instead of blanking them; only within one session.
    placeholderData: keepPrevious ? keepWithinSession(sessionId, keepPrevious === true ? undefined : keepPrevious) : undefined,
  })
  const hasQuery = Boolean(sessionId && query)
  // Taken apart and put together below field by field: `loaded` is a new object on each render, and React
  // Compiler keeps the returned state only while each field stays the same.
  const { data, error, loading, previous, refreshing, snapshot, stale } = readState(loaded, hasQuery)
  useAuthRequiredNotice(sessionId, error)

  // A screen waiting to show (see ScreenStack) stays out of sight until this read has checked the saved data.
  const checkKey = useMemo(() => (sessionId && query ? hashKey(gitLabQueryKey(sessionId, query)) : ''), [query, sessionId])
  // Followed only while nothing is shown yet: every read flips its key twice, and a change here renders the
  // screen at once, outside a transition, which a long diff read page by page felt as a stutter on each page.
  const savedDataMatters = hasQuery && !background && !snapshot && !error && loaded.isPending
  const savedDataChecked = useSyncExternalStore(subscribeToSavedDataChecks, () => savedDataMatters && checkedSavedData.has(checkKey))
  const waitingForSavedData = savedDataMatters && !savedDataChecked
  useHoldScreen(waitingForSavedData)
  const refetch = loaded.refetch
  const refresh = useCallback(() => {
    // Refetching a disabled key would run the query function and store its error under that shared key.
    if (hasQuery) void refetch()
  }, [hasQuery, refetch])

  return { checkingSavedData: waitingForSavedData, data, error, loading, previous, refresh, refreshing, snapshot, stale }
}

/** One read of useGitLabQueries: its query, with the options of useGitLabQuery. */
export interface GitLabRead<Q extends GitLabQuery> extends ReadOptions {
  query: Q
  /** False: data already held is shown as it is when the read starts to be followed, not read again. */
  refetchOnMount?: false
}

/**
 * useGitLabQuery for several reads at once, such as the pages of one list, with the `combine` of
 * useQueries: each read is a query of its own, and `combine` turns their states into what the caller
 * shows. Keep `combine` stable (useCallback): the combined value is kept, and nothing renders again,
 * until a read changes. Changes render in a transition, as for useGitLabQuery. A screen waiting to
 * show waits until the reads have checked the saved data, while none of them has anything to show.
 */
export function useGitLabQueries<Q extends GitLabQuery, R>(
  sessionId: string | null,
  reads: readonly GitLabRead<Q>[],
  combine: (states: GitLabPageState<GitLabQueryData<Q>>[]) => R,
): R {
  // Not compiled by React Compiler: whether anything is shown yet is read from the query cache during the render.
  'use no memo'
  const queryClient = useQueryClient()
  const { autoRefresh, gcTime, memoryConstrained } = useReadSettings()
  // The reads are compared by what they ask, so a caller can build them afresh on every render.
  const readsHash = hashKey([sessionId, reads])
  const queries = useMemo(() => sessionId ? reads.map((read) => gitLabReadOptions(queryClient, sessionId, read.query, read, { autoRefresh, gcTime, memoryConstrained })) : [], [autoRefresh, gcTime, memoryConstrained, queryClient, readsHash]) // eslint-disable-line react-hooks/exhaustive-deps
  const hashes = useMemo(() => queries.map((options) => hashKey(options.queryKey)), [queries])
  // Each read's refresh, by its key rather than its observer's refetch: React Query makes the observer of a
  // newly added read twice, once for the render and once for the effect, and keeps the combined state only
  // while it is equal to the last one, which a function of the first observer would never be.
  const refreshes = useMemo(() => queries.map((options) => () => queryClient.refetchQueries({ exact: true, queryKey: options.queryKey })), [queries, queryClient])
  // As in useGitLabQuery, the saved-data checks are followed only while nothing is shown.
  const nothingShown = queries.every((options) => !queryClient.getQueryData<LoadedQuery<unknown>>(options.queryKey)?.snapshot)
  const checked = useSyncExternalStore(subscribeToSavedDataChecks, () => nothingShown ? hashes.filter((hash) => checkedSavedData.has(hash)).join('\n') : '')
  const combineReads = useCallback((results: LoadedResult<GitLabQueryData<Q>>[]) => {
    const found = new Set(checked.split('\n'))
    const states = results.map((loaded, index): GitLabPageState<GitLabQueryData<Q>> => {
      const { data, error, loading, refreshing, snapshot, stale } = readState(loaded, true)
      const checkingSavedData = nothingShown && !snapshot && !error && loaded.isPending && !found.has(hashes[index])
      return { checkingSavedData, data, error, loading, refresh: refreshes[index], refreshing, snapshot, stale }
    })
    return {
      authRequired: states.find((state) => state.error?.code === 'AUTH_REQUIRED')?.error,
      combined: combine(states),
      waiting: states.some((state) => state.checkingSavedData),
    }
  }, [checked, combine, hashes, nothingShown, refreshes])
  const { authRequired, combined, waiting } = useTransitionQueries(queries, combineReads)
  useAuthRequiredNotice(sessionId, authRequired)
  useHoldScreen(waiting)
  return combined
}

/**
 * TanStack Query's useQuery, except that a change of the result renders the screen in a
 * transition: an answer arriving while the reader clicks or scrolls is rendered in the
 * background, in slices a click interrupts, instead of holding up the frame. A render for
 * any other reason reads the latest result, as useQuery does. (useQuery follows the
 * observer with useSyncExternalStore, which React always renders at once.)
 * No suspense or error boundary: this app's queries use neither.
 * It relies on two members React Query keeps for its own hooks, `_optimisticResults` and
 * `trackResult`; useGitLabQuery.internals.test.tsx checks that they still behave so.
 */
function useTransitionQuery<T, E>(options: UseQueryOptions<T, E, T, QueryKey>): QueryObserverResult<T, E> {
  // Reads the observer's current result on every render, which React Compiler would take for a pure call and keep.
  'use no memo'
  const client = useQueryClient()
  const defaultedOptions = client.defaultQueryOptions(options)
  // The result is computed in the fetching state before subscribing or updating options.
  defaultedOptions._optimisticResults = 'optimistic'
  const [observer] = useState(() => new QueryObserver<T, E, T, T, QueryKey>(client, defaultedOptions))
  const result = observer.getOptimisticResult(defaultedOptions)
  const [, renderAgain] = useReducer((count: number) => count + 1, 0)
  const reads = useScreenReads()
  useEffect(() => {
    if (!reads) return
    const unsubscribe = observer.subscribe(notifyManager.batchCalls(() => startTransition(renderAgain)))
    // A change between rendering and subscribing would otherwise be missed; it notifies the new subscriber.
    observer.updateResult()
    return unsubscribe
  }, [observer, reads])
  useEffect(() => {
    observer.setOptions(defaultedOptions)
  }, [defaultedOptions, observer])
  return observer.trackResult(result)
}

/**
 * useQueries with `combine`, rendering in a transition as useTransitionQuery does. Each query's
 * observer notifies the new subscriber of a change between rendering and subscribing.
 */
function useTransitionQueries<T, E, R>(queries: UseQueryOptions<T, E, T, QueryKey>[], combine: (results: QueryObserverResult<T, E>[]) => R): R {
  // As useTransitionQuery: the observer's combined result is read again on every render.
  'use no memo'
  const client = useQueryClient()
  // QueriesObserver is typed for queries of any data; these all hold T.
  const combineAny = combine as (results: QueryObserverResult[]) => R
  const defaultedQueries = useMemo(() => queries.map((options) => {
    const defaultedOptions = client.defaultQueryOptions(options)
    defaultedOptions._optimisticResults = 'optimistic'
    return defaultedOptions as QueryObserverOptions
  }), [client, queries])
  const [observer] = useState(() => new QueriesObserver<R>(client, defaultedQueries, { combine: combineAny }))
  const [, getCombinedResult, trackResult] = observer.getOptimisticResult(defaultedQueries, combineAny)
  const [, renderAgain] = useReducer((count: number) => count + 1, 0)
  const reads = useScreenReads()
  useEffect(() => reads ? observer.subscribe(notifyManager.batchCalls(() => startTransition(renderAgain))) : undefined, [observer, reads])
  useEffect(() => {
    observer.setQueries(defaultedQueries, { combine: combineAny })
  }, [combineAny, defaultedQueries, observer])
  return getCombinedResult(trackResult())
}

/**
 * Applies a change GitLab has just confirmed (a successful write) to the data
 * shown for `query`, so the screen follows at once; the caller still refreshes
 * it from GitLab.
 */
export function applyConfirmedGitLabChange<Q extends GitLabQuery>(
  queryClient: QueryClient,
  sessionId: string,
  query: Q,
  update: (data: GitLabQueryData<Q>) => GitLabQueryData<Q>,
): void {
  queryClient.setQueryData<LoadedQuery<GitLabQueryData<Q>>>(gitLabQueryKey(sessionId, query), (current) => current?.snapshot
    ? { ...current, snapshot: { ...current.snapshot, data: update(current.snapshot.data) } }
    : current)
}

/**
 * Reads `query` ahead of the screen that will show it, under the key that screen's
 * `useGitLabQuery` uses, so the screen opens on it or joins the read in flight. It
 * yields to the screen's reads unless `background` is false (a read the reader asked
 * for, such as the next page of a list), and data still fresh is not read again.
 */
export function prefetchGitLabQuery<Q extends GitLabQuery>(queryClient: QueryClient, sessionId: string, query: Q, background = true): void {
  const queryKey = gitLabQueryKey(sessionId, query)
  void queryClient.prefetchQuery<LoadedQuery<GitLabQueryData<Q>>, GitLabCommandError>({
    queryFn: ({ signal }) => fetchGitLabQuery(sessionId, query, background, signal, queryClient.getQueryData<LoadedQuery<GitLabQueryData<Q>>>(queryKey)?.snapshot ?? null, (snapshot) => {
      queryClient.setQueryData<LoadedQuery<GitLabQueryData<Q>>>(queryKey, { error: null, snapshot })
    }),
    queryKey,
  })
}

async function fetchGitLabQuery<Q extends GitLabQuery>(
  sessionId: string,
  query: Q,
  background: boolean,
  signal: AbortSignal,
  shown: GitLabSnapshot<GitLabQueryData<Q>> | null,
  onCached: (snapshot: GitLabSnapshot<GitLabQueryData<Q>>) => void,
  immutable = false,
): Promise<LoadedQuery<GitLabQueryData<Q>>> {
  const requestId = createRequestId('query')
  const cancel = () => { void cancelGitLabRequest(sessionId, requestId) }
  signal.addEventListener('abort', cancel, { once: true })

  let cached: GitLabSnapshot<GitLabQueryData<Q>> | null = shown
  const checkKey = hashKey(gitLabQueryKey(sessionId, query))
  try {
    throwIfAborted(signal)
    if (!shown) {
      try {
        cached = await queryGitLab({ mode: 'cache', query, requestId, sessionId })
        throwIfAborted(signal)
        if (cached && immutable) return { error: null, snapshot: cached }
        if (cached) onCached(cached)
      } catch (caught) {
        const error = normalizeGitLabError(caught)
        if (error.code !== 'NOT_FOUND' && isAccessDenied(error)) return { error, snapshot: null }
      }
      // Saved data found holds the screen until it renders (React Query tells the screen a task later), not until now.
      if (!cached) setSavedDataChecked(checkKey, true)
    }

    throwIfAborted(signal)
    try {
      const fresh = await queryGitLab({ background, mode: 'network', query, requestId, sessionId, signal })
      throwIfAborted(signal)
      return { error: null, snapshot: fresh ?? cached }
    } catch (caught) {
      const error = normalizeGitLabError(caught)
      if (isAccessDenied(error)) return { error, snapshot: null }
      if (cached) return { error, snapshot: cached }
      throw error
    }
  } finally {
    signal.removeEventListener('abort', cancel)
    setSavedDataChecked(checkKey, false)
  }
}

/** Reads in flight that found no saved data, by query hash; the rest keep a waiting screen out of sight until their data renders. */
const checkedSavedData = new Set<string>()
const savedDataListeners = new Set<() => void>()

function setSavedDataChecked(key: string, checked: boolean): void {
  if (checkedSavedData.has(key) === checked) return
  if (checked) checkedSavedData.add(key)
  else checkedSavedData.delete(key)
  savedDataListeners.forEach((listener) => listener())
}

function subscribeToSavedDataChecks(listener: () => void): () => void {
  savedDataListeners.add(listener)
  return () => { savedDataListeners.delete(listener) }
}

function throwIfAborted(signal: AbortSignal): void {
  if (signal.aborted) {
    throw new GitLabCommandError({ code: 'CANCELLED', message: translate('common.gitlab.requestCancelled') })
  }
}

/** Placeholder data that keeps the previous rows only when they belong to the same session. */
function keepWithinSession<T, Q>(sessionId: string | null, accepts?: (previous: Q) => boolean) {
  return (previous: T | undefined, previousQuery: { queryKey: QueryKey } | undefined) => {
    const [, session, query] = previousQuery?.queryKey ?? []
    return session === (sessionId ?? '') && (!accepts || (Boolean(query) && accepts(query as Q))) ? keepPreviousData(previous) : undefined
  }
}
