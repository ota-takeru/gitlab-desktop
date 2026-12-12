import { keepPreviousData, notifyManager, QueryObserver, useQueryClient, type QueryClient, type QueryKey, type QueryObserverResult, type UseQueryOptions } from '@tanstack/react-query'
import { startTransition, useCallback, useEffect, useMemo, useReducer, useState, useSyncExternalStore } from 'react'
import { useQueryRefreshAllowed, useQueryRetention } from './QueryRefreshPolicy'
import { useMemoryPressure } from './MemoryPressure'
import { useScreenReadiness } from '../../components/screenReadinessContext'
import { translate } from '../../i18n/i18n'

import { cancelGitLabRequest, createRequestId, normalizeGitLabError, queryGitLab } from '../../lib/gitlab'
import {
  GitLabCommandError,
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

/** How often a read that last failed is tried again by itself. */
const FAILED_REFRESH_INTERVAL_MS = 5 * 60_000
/** Short of memory, data on screen is refreshed this many times less often, so the app wakes less. */
const CONSTRAINED_REFRESH_FACTOR = 3

interface LoadedQuery<T> {
  snapshot: GitLabSnapshot<T> | null
  error: GitLabCommandError | null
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
  options: {
    keepPrevious?: boolean
    /**
     * Replaces the default 60-second refresh of open reviews, e.g. 15 seconds
     * for a running pipeline; false turns it off. It still runs only while the
     * window is visible, auto refresh is allowed and the last read succeeded.
     */
    refreshIntervalMs?: number | false
    /** Nothing on screen waits for it (the workspace monitor), so it yields to the screen's reads. */
    background?: boolean
  } = {},
): GitLabQueryState<GitLabQueryData<Q>> {
  const { background = false, refreshIntervalMs } = options
  const queryClient = useQueryClient()
  const autoRefresh = useQueryRefreshAllowed()
  const gcTime = useQueryRetention()
  const memoryConstrained = useMemoryPressure()
  const queryJson = useMemo(() => (query ? JSON.stringify(query) : ''), [query])
  const queryKey = useMemo(() => ['gitlab', sessionId ?? '', queryJson] as const, [queryJson, sessionId])
  const loaded = useTransitionQuery<LoadedQuery<GitLabQueryData<Q>>, GitLabCommandError>({
    enabled: Boolean(sessionId && query),
    // An explicit undefined would replace the client's default rather than keep it.
    ...(gcTime === undefined ? {} : { gcTime }),
    // After a failed read polling goes on more slowly instead of stopping, so a passing network
    // error does not freeze the screen; a lost permission or a missing resource is not asked again.
    refetchInterval: (current) => {
      if (!autoRefresh || document.visibilityState !== 'visible' || !query) return false
      if (refreshIntervalMs === undefined ? !['mrs', 'mr', 'notes', 'discussions', 'drafts', 'todos', 'approvals', 'mrApprovals', 'mrAwards', 'noteAwards'].includes(query.kind) : refreshIntervalMs === false) return false
      const failure = current.state.error ?? current.state.data?.error
      if (isAccessDenied(failure)) return false
      const interval = refreshIntervalMs || 60_000
      if (failure) return Math.max(interval, FAILED_REFRESH_INTERVAL_MS, failure.retryAfterMs ?? 0)
      return memoryConstrained ? interval * CONSTRAINED_REFRESH_FACTOR : interval
    },
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: (current) => {
      const failure = current.state.error ?? current.state.data?.error
      // Comments may have been added while the user was in another window, so they are read again on every return.
      if (autoRefresh && !failure && query?.kind === 'discussions') return 'always'
      const interval = failure ? FAILED_REFRESH_INTERVAL_MS : refreshIntervalMs || 60_000
      return autoRefresh && !isAccessDenied(failure) && Date.now() - Math.max(current.state.dataUpdatedAt, current.state.errorUpdatedAt) > interval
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
      })
    },
    queryKey,
    // Another page or filter of the same list keeps the rows on screen, marked as
    // updating, instead of blanking them; only within one session.
    placeholderData: options.keepPrevious ? keepWithinSession(sessionId) : undefined,
  })

  // Every hook without a query shares one disabled key, so nothing stored there belongs to the caller.
  const queryError = query ? loaded.error ?? loaded.data?.error ?? null : null
  const accessDenied = isAccessDenied(queryError)

  useEffect(() => {
    if (!queryError || !sessionId || !query || !accessDenied) return
    // The query remains in an errored, empty state so React Query does not
    // recreate an active observer and immediately retry a denied resource.
    // Rust also removes the durable snapshot for these responses.
    if (queryError.code === 'AUTH_REQUIRED') {
      globalThis.dispatchEvent(new CustomEvent('gitlab-auth-required', { detail: { sessionId } }))
    }
  }, [accessDenied, query, queryError, sessionId])

  const snapshot = accessDenied || !query ? null : loaded.data?.snapshot ?? null
  const refetch = loaded.refetch
  const hasQuery = Boolean(sessionId && query)

  // A screen waiting to show (see KeepAlive) stays out of sight until this read has checked the saved data.
  const holdScreen = useScreenReadiness()
  const checkKey = hasQuery ? savedDataKey(sessionId ?? '', queryJson) : ''
  // Followed only while nothing is shown yet: every read flips its key twice, and a change here renders the
  // screen at once, outside a transition, which a long diff read page by page felt as a stutter on each page.
  const savedDataMatters = hasQuery && !background && !snapshot && !queryError && loaded.isPending
  const savedDataChecked = useSyncExternalStore(subscribeToSavedDataChecks, () => savedDataMatters && checkedSavedData.has(checkKey))
  const waitingForSavedData = savedDataMatters && !savedDataChecked
  useEffect(() => {
    if (waitingForSavedData && holdScreen) return holdScreen()
  }, [holdScreen, waitingForSavedData])
  const refresh = useCallback(() => {
    // Refetching a disabled key would run the query function and store its error under that shared key.
    if (hasQuery) void refetch()
  }, [hasQuery, refetch])

  return {
    checkingSavedData: waitingForSavedData,
    data: snapshot?.data ?? null,
    error: queryError,
    loading: loaded.isPending && !snapshot,
    previous: loaded.isPlaceholderData && Boolean(snapshot),
    refreshing: loaded.isFetching && Boolean(snapshot),
    refresh,
    snapshot,
    stale: Boolean(snapshot && (snapshot.source === 'cache' || queryError)),
  }
}

/**
 * TanStack Query's useQuery, except that a change of the result renders the screen in a
 * transition: an answer arriving while the reader clicks or scrolls is rendered in the
 * background, in slices a click interrupts, instead of holding up the frame. A render for
 * any other reason reads the latest result, as useQuery does. (useQuery follows the
 * observer with useSyncExternalStore, which React always renders at once.)
 * No suspense or error boundary: this app's queries use neither.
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
  useEffect(() => {
    const unsubscribe = observer.subscribe(notifyManager.batchCalls(() => startTransition(renderAgain)))
    // A change between rendering and subscribing would otherwise be missed; it notifies the new subscriber.
    observer.updateResult()
    return unsubscribe
  }, [observer])
  useEffect(() => {
    observer.setOptions(defaultedOptions)
  }, [defaultedOptions, observer])
  return observer.trackResult(result)
}

/**
 * Applies a change GitLab has just confirmed (a successful write) to the data
 * shown for `query`, so the screen follows at once; the caller still refreshes
 * it from GitLab. `query` must be the object the screen reads with.
 */
export function applyConfirmedGitLabChange<Q extends GitLabQuery>(
  queryClient: QueryClient,
  sessionId: string,
  query: Q,
  update: (data: GitLabQueryData<Q>) => GitLabQueryData<Q>,
): void {
  queryClient.setQueryData<LoadedQuery<GitLabQueryData<Q>>>(['gitlab', sessionId, JSON.stringify(query)], (current) => current?.snapshot
    ? { ...current, snapshot: { ...current.snapshot, data: update(current.snapshot.data) } }
    : current)
}

/**
 * Reads `query` ahead of the screen that will show it, under the key that screen's
 * `useGitLabQuery` uses (`query` must have the same fields in the same order), so the
 * screen opens on it or joins the read in flight. It yields to the screen's reads, and
 * data still fresh is not read again.
 */
export function prefetchGitLabQuery<Q extends GitLabQuery>(queryClient: QueryClient, sessionId: string, query: Q): void {
  const queryKey = ['gitlab', sessionId, JSON.stringify(query)] as const
  void queryClient.prefetchQuery<LoadedQuery<GitLabQueryData<Q>>, GitLabCommandError>({
    queryFn: ({ signal }) => fetchGitLabQuery(sessionId, query, true, signal, queryClient.getQueryData<LoadedQuery<GitLabQueryData<Q>>>(queryKey)?.snapshot ?? null, (snapshot) => {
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
): Promise<LoadedQuery<GitLabQueryData<Q>>> {
  const requestId = createRequestId('query')
  const cancel = () => { void cancelGitLabRequest(sessionId, requestId) }
  signal.addEventListener('abort', cancel, { once: true })

  let cached: GitLabSnapshot<GitLabQueryData<Q>> | null = shown
  const checkKey = savedDataKey(sessionId, JSON.stringify(query))
  try {
    throwIfAborted(signal)
    if (!shown) {
      try {
        cached = await queryGitLab({ mode: 'cache', query, requestId, sessionId })
        throwIfAborted(signal)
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
      const fresh = await queryGitLab({ background, mode: 'network', query, requestId, sessionId })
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

/** Reads in flight that found no saved data, by session and query; the rest keep a waiting screen out of sight until their data renders. */
const checkedSavedData = new Set<string>()
const savedDataListeners = new Set<() => void>()

function savedDataKey(sessionId: string, queryJson: string): string {
  return `${sessionId}
${queryJson}`
}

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

function isAccessDenied(error: GitLabCommandError | null | undefined): boolean {
  return error?.code === 'AUTH_REQUIRED' || error?.code === 'FORBIDDEN' || error?.code === 'NOT_FOUND'
}

/** Placeholder data that keeps the previous rows only when they belong to the same session. */
function keepWithinSession<T>(sessionId: string | null) {
  return (previous: T | undefined, previousQuery: { queryKey: QueryKey } | undefined) => previousQuery?.queryKey[1] === (sessionId ?? '') ? keepPreviousData(previous) : undefined
}
