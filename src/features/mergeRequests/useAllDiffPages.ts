import { useQueryClient, type QueryClient } from '@tanstack/react-query'

import type { CommitDiffQuery, Diff, DiffsQuery, GitLabSnapshot, VersionCompareQuery } from '../../types/gitlab'
import { gitLabQueryKey, useGitLabQueries, type GitLabPageState, type GitLabRead, type GitLabQueryState } from '../shared/useGitLabQuery'

/** Pages read for one diff (30 files each); GitLab stops listing an MR's files well before this. */
const MAX_DIFF_PAGES = 100
/** Pages read at the same time: the one being read and those after it read ahead. */
const PAGES_AT_ONCE = 3

type DiffPageQuery = DiffsQuery | CommitDiffQuery | VersionCompareQuery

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

/** The pages read in turn, shown as one list; `pages` starts at page 1. */
function combineDiffPages(pages: GitLabPageState<Diff[]>[]): GitLabQueryState<Diff[]> {
  const read: Array<GitLabPageState<Diff[]> & { snapshot: GitLabSnapshot<Diff[]> }> = []
  for (const page of pages) {
    if (!page.snapshot) break
    read.push(page as GitLabPageState<Diff[]> & { snapshot: GitLabSnapshot<Diff[]> })
  }
  const last = read.at(-1)?.snapshot
  const done = Boolean(last && (last.nextPage === null || read.length >= MAX_DIFF_PAGES))
  const reading = pages[read.length]
  const failed = Boolean(reading?.error)
  const all = read.length ? read.flatMap((page) => page.snapshot.data) : null
  const truncated = read.some((page) => page.snapshot.completeness === 'truncated') || Boolean(last && last.nextPage !== null && read.length >= MAX_DIFF_PAGES)
  return {
    checkingSavedData: pages.some((page) => page.checkingSavedData),
    data: all,
    error: pages.find((page) => page.error)?.error ?? null,
    loading: !done && !failed,
    previous: false,
    refresh: () => { pages.forEach((page) => { void page.refresh() }) },
    refreshing: done && pages.some((page) => page.refreshing),
    snapshot: last && all ? { ...last, completeness: truncated ? 'truncated' : 'complete', data: all, nextPage: null } : null,
    stale: pages.some((page) => page.stale),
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
  return useGitLabQueries<DiffPageQuery, GitLabQueryState<Diff[]>>(sessionId, reads, combineDiffPages)
}
