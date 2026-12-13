import { useQueryClient, type QueryClient } from '@tanstack/react-query'
import { useCallback, useMemo } from 'react'

import { isAccessDenied, type CommitDiffQuery, type Diff, type DiffsQuery, type GitLabSnapshot } from '../../types/gitlab'
import { gitLabQueryKey, useGitLabQueries, type GitLabPageState, type GitLabRead, type GitLabQueryState } from '../shared/useGitLabQuery'

/** Pages read for one diff (30 files each); GitLab stops listing an MR's files well before this. */
const MAX_DIFF_PAGES = 100
/** Pages read at the same time: the one being read and those after it read ahead. */
const PAGES_AT_ONCE = 3

type DiffPageQuery = DiffsQuery | CommitDiffQuery

/**
 * The pages to read: those already read in turn, then the first one not read yet and, once GitLab
 * has reported the page count, the ones after it, read ahead in the background. Pages after the
 * first one are shown as they are held when the diff is shown again; a refresh reads them all.
 */
function diffPageReads<Q extends DiffPageQuery>(queryClient: QueryClient, sessionId: string | null, query: Q | null): GitLabRead<Q>[] {
  if (!sessionId || !query) return []
  const reads: GitLabRead<Q>[] = []
  let total: number | null = null
  for (let page = 1; page <= MAX_DIFF_PAGES; page += 1) {
    reads.push({ query: { ...query, page }, ...page > 1 ? { refetchOnMount: false } : {} })
    const snapshot = queryClient.getQueryData<{ snapshot: GitLabSnapshot<Diff[]> | null }>(gitLabQueryKey(sessionId, { ...query, page }))?.snapshot
    if (!snapshot) {
      const last = total === null ? page : Math.min(page + PAGES_AT_ONCE - 1, total, MAX_DIFF_PAGES)
      for (let ahead = page + 1; ahead <= last; ahead += 1) reads.push({ background: true, query: { ...query, page: ahead }, refetchOnMount: false })
      break
    }
    total = snapshot.totalPages ?? total
    if (snapshot.nextPage === null) break
  }
  return reads
}

/** The pages as one list, without its refresh. */
type CombinedDiffPages = Omit<GitLabQueryState<Diff[]>, 'refresh'> & {
  /** Each page's own refresh: functions of the pages' observers, so a combination of the same pages is equal to the last one. */
  refreshes: Array<() => Promise<unknown>>
}

/**
 * The pages read in turn, shown as one list; `pages` starts at page 1. It makes no function of its
 * own: React Query keeps the last combination only while the new one is equal to it, and a function
 * made here would differ every time, so each change of the reads would render the screen once more.
 */
function combineDiffPages(pages: GitLabPageState<Diff[]>[]): CombinedDiffPages {
  const read: Array<GitLabPageState<Diff[]> & { snapshot: GitLabSnapshot<Diff[]> }> = []
  for (const page of pages) {
    if (!page.snapshot) break
    read.push(page as GitLabPageState<Diff[]> & { snapshot: GitLabSnapshot<Diff[]> })
  }
  const last = read.at(-1)?.snapshot
  const done = Boolean(last && (last.nextPage === null || read.length >= MAX_DIFF_PAGES))
  const reading = pages[read.length]
  // One denied page invalidates the entire list, even when other pages still have saved data.
  const denied = pages.find((page) => isAccessDenied(page.error))?.error
  const failed = Boolean(denied || reading?.error)
  const all = !denied && read.length ? read.flatMap((page) => page.snapshot.data) : null
  const truncated = read.some((page) => page.snapshot.completeness === 'truncated') || Boolean(last && last.nextPage !== null && read.length >= MAX_DIFF_PAGES)
  return {
    checkingSavedData: pages.some((page) => page.checkingSavedData),
    data: all,
    error: denied ?? pages.find((page) => page.error)?.error ?? null,
    loading: !done && !failed,
    previous: false,
    refreshes: pages.map((page) => page.refresh),
    refreshing: done && pages.some((page) => page.refreshing),
    snapshot: last && all ? { ...last, completeness: truncated ? 'truncated' : 'complete', data: all, nextPage: null } : null,
    stale: !denied && pages.some((page) => page.stale),
  }
}

/**
 * Every page of a diff, taken in one after another and shown as one list, so the
 * changes tab lists all of the files rather than the first page of them. Once GitLab
 * has reported the page count, the pages after the one being read are read ahead,
 * `PAGES_AT_ONCE` at a time. `loading` holds until the last page is read; a refresh
 * reads them all again.
 */
export function useAllDiffPages<Q extends DiffPageQuery>(sessionId: string | null, query: Q | null): GitLabQueryState<Diff[]> {
  // Not compiled by React Compiler: the reads come from the pages held in the query cache, which it would keep.
  'use no memo'
  // Each page read renders this again, and the page after it then joins the reads.
  const reads = diffPageReads(useQueryClient(), sessionId, query)
  const pages = useGitLabQueries<DiffPageQuery, CombinedDiffPages>(sessionId, reads, combineDiffPages)
  const { refreshes } = pages
  const refresh = useCallback(() => { refreshes.forEach((refreshPage) => { void refreshPage() }) }, [refreshes])
  return useMemo(() => ({
    checkingSavedData: pages.checkingSavedData,
    data: pages.data,
    error: pages.error,
    loading: pages.loading,
    previous: pages.previous,
    refresh,
    refreshing: pages.refreshing,
    snapshot: pages.snapshot,
    stale: pages.stale,
  }), [pages, refresh])
}
