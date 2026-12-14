import { useMemo } from 'react'

import type { ReviewResourceQuery } from '../../types/gitlab'
import { useGitLabQuery } from '../shared/useGitLabQuery'
import { useLaterGitLabPages } from '../shared/useLaterGitLabPages'

type CommitsQuery = ReviewResourceQuery & { kind: 'commits' }

/** Older commits than the ones listed, read as the list comes near its end. */
export interface MoreCommits {
  /** False while a page is read, and after a read failed so it is not tried again on every scroll. */
  auto: boolean
  loading: boolean
  /** Reads the next page, or the failed one again. */
  onLoad: () => void
}

/**
 * The MR's commits, newest first, as one list that grows by a page at a time. The pages after the first are those
 * held in the query cache (useLaterGitLabPages): they refresh with the first page's reload rather than every minute
 * on their own, and the list comes back as long as it was, so its scroll position holds, when the tab shows again.
 */
export function useCommitPages(sessionId: string | null, projectId: string, iid: string, enabled: boolean) {
  const query = useMemo<CommitsQuery | null>(() => enabled ? { iid, kind: 'commits', page: 1, projectId } : null, [enabled, iid, projectId])
  const first = useGitLabQuery<CommitsQuery>(sessionId, query)
  const later = useLaterGitLabPages(sessionId, query)
  const last = later.pages.at(-1)
  const firstData = first.data
  // A push moves every commit down the pages, so one may come again on the next page.
  const commits = useMemo(() => {
    const seen = new Set<string>()
    return [firstData, ...later.pages.map((page) => page.data)].flatMap((page) => page ?? []).filter((commit) => !seen.has(commit.id) && Boolean(seen.add(commit.id)))
  }, [firstData, later.pages])

  const nextPage = last ? last.snapshot?.nextPage ?? null : first.snapshot?.nextPage ?? null
  const loading = Boolean(last?.loading)
  const failed = last?.error ? last : null
  const more: MoreCommits | null = enabled && (nextPage !== null || loading || failed) ? { auto: nextPage !== null && !loading && !failed, loading, onLoad: failed ? () => { void failed.refresh() } : later.loadNext } : null

  return {
    commits,
    error: first.error ?? later.pages.find((page) => page.error)?.error ?? null,
    loading: first.loading,
    more,
    refresh: () => { first.refresh(); later.refresh() },
    refreshing: first.refreshing || later.pages.some((page) => page.refreshing),
  }
}
