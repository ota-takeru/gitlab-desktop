import { useQueryClient, type QueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'

import { useScreenReadiness } from '../../components/screenReadinessContext'
import type { Discussion, GitLabCommandError, GitLabSnapshot, ReviewResourceQuery } from '../../types/gitlab'
import { heldGitLabRead, useGitLabQueries, type GitLabPageState, type GitLabQueryState, type GitLabRead } from '../shared/useGitLabQuery'

/** GitLab returns discussions oldest first, 30 per page; at most this many pages stay loaded. */
export const MAX_DISCUSSION_PAGES = 10
/** When the newest page is this short, the previous page is loaded too so the first view has context. */
const MIN_INITIAL_DISCUSSIONS = 10
/**
 * Older loaded pages refresh this often (the newest page every minute), so replies and edits in
 * older threads appear without a write of one's own; GitLab files a reply under its thread's page.
 */
export const OLDER_PAGE_REFRESH_MS = 5 * 60_000
/** The longest a write waits for the newest page to be read again. */
const REFRESH_WAIT_MS = 5_000

type DiscussionsQuery = ReviewResourceQuery & { kind: 'discussions' }
type HeldPage = Pick<GitLabQueryState<Discussion[]>, 'data' | 'error' | 'loading' | 'snapshot'>
type HeldPages = Map<number, HeldPage>

export interface DiscussionWindow {
  /** Loaded discussions in GitLab order (oldest first) within the loaded page range. */
  discussions: Discussion[]
  /** True until the newest page is available for the first view; its context page follows as an older page. */
  loading: boolean
  ready: boolean
  error: GitLabCommandError | null
  /** Snapshot of the newest page; used for freshness and notifications. */
  latest: GitLabSnapshot<Discussion[]> | null
  latestPage: number
  /** The newest page read and any later page being read; a new thread may be on any of them. */
  newestPages: number[]
  loadedPages: number[]
  hasOlder: boolean
  loadingOlder: boolean
  olderError: GitLabCommandError | null
  /** Older discussions exist but are beyond the loaded-page limit. */
  limitReached: boolean
  loadOlder: () => void
  /** Retries the older page that failed to load. */
  retryOlder: () => void
  /** Refreshes `newestPages`; resolves once their new threads arrive (or after REFRESH_WAIT_MS), so a posted comment shows before its text leaves the composer. */
  refreshLatest: () => Promise<void>
  /** Refreshes every loaded page, while the window is active; resolves as refreshLatest does. */
  refreshAll: () => Promise<void>
  /** A loaded page is being read, so a comment not found yet may still arrive. */
  reading: boolean
  /** Nothing to show yet, but saved threads may still arrive: a page has not checked the saved data, or its threads have not rendered. */
  readingSaved: boolean
  /** Refreshes the page holding the discussion (and `newestPages` for new threads); resolves as refreshLatest does. */
  refreshDiscussion: (discussionId: string | null) => Promise<void>
}

/**
 * Finds the last page without X-Total-Pages (very large collections, old cache entries).
 *
 * The page number doubles while pages have a next page, then halves the gap up to a page past the
 * end, which GitLab answers with an empty list and no next page. `read` is the page to read next.
 * Once the first view is fixed the list stays on screen, so a last page that gains a next page
 * keeps `last` and reads the following page, whose threads then extend the list.
 */
function searchLastPage(held: HeldPages, firstViewFixed: boolean): { last: number | null; read: number } {
  const known = [...held].flatMap(([page, state]) => state.snapshot ? [{ empty: !state.data?.length, hasNext: Boolean(state.snapshot.nextPage), page }] : [])
  const before = Math.max(0, ...known.filter(({ hasNext }) => hasNext).map(({ page }) => page))
  const end = known.filter(({ hasNext, page }) => !hasNext && page > before).sort((left, right) => left.page - right.page)[0]
  if (end && !end.empty) return { last: end.page, read: end.page }
  if (firstViewFixed || end?.page === before + 1) return { last: Math.max(before, 1), read: before + 1 }
  if (!end) return { last: null, read: before ? before * 2 : 1 }
  return { last: null, read: Math.floor((before + end.page) / 2) }
}

/**
 * Loads discussions newest-first while presenting them oldest-first.
 *
 * GitLab's discussions API has no sort parameter, so the newest discussions
 * are on the last page. Page 1 reveals the page count, or the last page is
 * searched for when none is reported; the window then covers the last page
 * (plus the previous one when the last page is short) and grows towards
 * older pages on request.
 */
export function useDiscussionWindow(sessionId: string | null, projectId: string, iid: string, active: boolean): DiscussionWindow {
  // Not compiled by React Compiler: the window is worked out from the pages held in the query cache, read
  // during the render; the compiler would keep it while its own inputs stay the same.
  'use no memo'
  const queryClient = useQueryClient()
  const [fixedLow, setFixedLow] = useState<number | null>(null)
  // The window is worked out from the MR's discussions pages held in the cache, those no longer
  // read included (the pages tried while searching for the last one); it changes as they do.
  const version = heldPagesVersion(queryClient, sessionId, projectId, iid)
  const state = useMemo(() => {
    void version
    return discussionWindowOf(heldDiscussionPages(queryClient, sessionId, projectId, iid), fixedLow)
  }, [fixedLow, iid, projectId, queryClient, sessionId, version])

  // Older pages refresh less often than the newest one, and at once after a write that touches them.
  const reads = useMemo<GitLabRead<DiscussionsQuery>[]>(() => active
    ? state.observed.map((page) => ({ query: { iid, kind: 'discussions', page, projectId }, ...page >= state.latestPage ? {} : { refreshIntervalMs: OLDER_PAGE_REFRESH_MS } }))
    : [], [active, iid, projectId, state.latestPage, state.observed])
  const live = useGitLabQueries(sessionId, reads, keepPageStates)
  // The refreshes find the page as it is read now, and stay the same functions while pages are read.
  const shown = useRef({ live, observed: state.observed })
  useLayoutEffect(() => { shown.current = { live, observed: state.observed } })
  const livePage = useCallback((page: number) => shown.current.live[shown.current.observed.indexOf(page)], [])
  // The threads render a commit after a page is read, so a screen waiting to show keeps waiting until they do.
  const holdScreen = useScreenReadiness()
  const waitingToShow = !state.ready && live.some((page) => page.data)
  useEffect(() => {
    if (waitingToShow && holdScreen) return holdScreen()
  }, [holdScreen, waitingToShow])
  const reading = live.some((page) => page.loading || page.refreshing)
  const readingSaved = !state.ready && !state.error && live.some((page) => page.checkingSavedData || Boolean(page.data))

  // Fix the lower bound once the first view is complete so later refreshes
  // (for example a new page appearing) never remove threads already shown.
  if (state.ready && fixedLow === null && state.defaultLow !== null) setFixedLow(state.low)

  const loadOlder = useCallback(() => {
    if (!state.hasOlder || state.loadingOlder) return
    setFixedLow((current) => Math.max(state.floor, (current ?? state.low) - 1))
  }, [state.floor, state.hasOlder, state.loadingOlder, state.low])

  const retryOlder = useCallback(() => { void livePage(state.low)?.refresh() }, [livePage, state.low])
  // Resolves once the page is read again, or after REFRESH_WAIT_MS.
  const refreshPage = useCallback((page: number) => {
    const read = livePage(page)
    if (!read) return Promise.resolve()
    return new Promise<void>((resolve) => {
      const timer = globalThis.setTimeout(resolve, REFRESH_WAIT_MS)
      void read.refresh().finally(() => { globalThis.clearTimeout(timer); resolve() })
    })
  }, [livePage])
  const refreshLatest = useCallback(async () => { await Promise.all(state.newestPages.map(refreshPage)) }, [refreshPage, state.newestPages])
  const refreshAll = useCallback(async () => { if (active) await Promise.all(state.observed.map(refreshPage)) }, [active, refreshPage, state.observed])
  const refreshDiscussion = useCallback(async (discussionId: string | null) => {
    const holder = discussionId ? state.observed.find((page) => page >= state.low && livePage(page)?.data?.some((discussion) => discussion.id === discussionId)) : undefined
    await Promise.all([holder !== undefined && holder < state.latestPage ? refreshPage(holder) : undefined, refreshLatest()])
  }, [livePage, refreshLatest, refreshPage, state.latestPage, state.low, state.observed])

  return {
    discussions: state.discussions,
    error: state.error,
    hasOlder: state.hasOlder,
    latest: state.latest,
    latestPage: state.latestPage,
    limitReached: state.limitReached,
    loadOlder,
    loadedPages: state.observed,
    newestPages: state.newestPages,
    loading: !state.ready && !state.error,
    loadingOlder: state.loadingOlder,
    olderError: state.olderError,
    reading,
    readingSaved,
    ready: state.ready,
    refreshAll,
    refreshDiscussion,
    refreshLatest,
    retryOlder,
  }
}

/** The pages to read and what they show, from the pages held; `fixedLow` as in useDiscussionWindow. */
function discussionWindowOf(held: HeldPages, fixedLow: number | null) {
  const pages = [...held]
  // The most recently fetched page that reports a total defines the range.
  const reporting = pages.filter(([, page]) => page.snapshot?.totalPages).sort(([, left], [, right]) => (right.snapshot?.fetchedAt ?? 0) - (left.snapshot?.fetchedAt ?? 0))[0]
  const search = reporting ? null : searchLastPage(held, fixedLow !== null)
  const total = reporting ? Math.max(1, reporting[1].snapshot!.totalPages!) : search?.last ?? null
  const floor = total === null ? 1 : Math.max(1, total - MAX_DISCUSSION_PAGES + 1)
  let defaultLow = total ?? 1
  if (total !== null && total > 1) {
    const newest = held.get(total)?.data
    if (newest && newest.length < MIN_INITIAL_DISCUSSIONS) defaultLow = total - 1
  }
  const low = total === null ? 1 : Math.max(floor, Math.min(fixedLow ?? defaultLow, total))
  // The page before the newest is read beside it, not after it: it is the context page
  // when the newest is short, and the first older page otherwise. Once the first view is
  // fixed it stays observed only until its read ends.
  const context = total !== null && total > 1 && low === total && (fixedLow === null || held.get(total - 1)?.loading) ? [total - 1] : []
  const searched = search && (total === null || search.read > total) ? [search.read] : []
  const observed = total === null ? searched : [...context, ...Array.from({ length: total - low + 1 }, (_, index) => low + index), ...searched]
  // Once the first view is fixed, a last page not read yet stays out of the way: the newest page
  // read within the range remains the newest, so the threads shown stay until the new page arrives.
  const newestRead = fixedLow !== null && total !== null && !held.get(total)?.data ? observed.filter((page) => page >= low && held.get(page)?.data).at(-1) : undefined
  const newestPage = newestRead ?? total ?? search?.read ?? 1
  const newestState = held.get(newestPage)
  const newestKnown = Boolean(total !== null && newestState?.data)
  // The newest threads show as soon as they are read; a context page still loading (or failed)
  // shows as an older page being loaded, with its retry, instead of holding the whole list back.
  const ready = total !== null && newestKnown
  const merged = new Map<string, Discussion>()
  if (total !== null) {
    for (let page = low; page <= total; page += 1) {
      for (const discussion of held.get(page)?.data ?? []) merged.set(discussion.id, discussion)
    }
  }
  const lowState = held.get(low)
  return {
    defaultLow: total === null ? null : defaultLow,
    discussions: ready ? [...merged.values()] : [],
    error: newestState?.error ?? held.get(1)?.error ?? null,
    floor,
    hasOlder: total !== null && low > floor,
    latest: newestState?.snapshot ?? null,
    latestPage: newestPage,
    limitReached: total !== null && low === floor && floor > 1,
    loadingOlder: Boolean(fixedLow !== null && !lowState?.data && !lowState?.error),
    low,
    newestPages: observed.filter((page) => page >= newestPage),
    observed,
    olderError: fixedLow !== null && low < newestPage ? lowState?.error ?? null : null,
    ready,
    total,
  }
}

/** The MR's discussions pages held in the cache, by page. */
function heldDiscussionPages(queryClient: QueryClient, sessionId: string | null, projectId: string, iid: string): HeldPages {
  const held: HeldPages = new Map()
  for (const query of queryClient.getQueryCache().findAll({ queryKey: discussionPagesKey(sessionId, projectId, iid) })) {
    held.set((query.queryKey[2] as DiscussionsQuery).page, heldGitLabRead<Discussion[]>(query))
  }
  return held
}

/** Changes whenever what heldDiscussionPages returns may change. */
function heldPagesVersion(queryClient: QueryClient, sessionId: string | null, projectId: string, iid: string): string {
  return queryClient.getQueryCache().findAll({ queryKey: discussionPagesKey(sessionId, projectId, iid) })
    .map((query) => `${query.queryHash}:${query.state.status}:${query.state.dataUpdateCount}:${query.state.errorUpdateCount}`).join('|')
}

function discussionPagesKey(sessionId: string | null, projectId: string, iid: string) {
  return ['gitlab', sessionId ?? '', { iid, kind: 'discussions', projectId }]
}

/** The pages read, as they are: the combined result stays the same until one of them changes. */
function keepPageStates(pages: GitLabPageState<Discussion[]>[]): GitLabPageState<Discussion[]>[] {
  return pages
}
