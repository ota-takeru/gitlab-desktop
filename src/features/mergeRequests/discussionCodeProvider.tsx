import { useQueryClient, type QueryClient } from '@tanstack/react-query'
import { useCallback, useMemo, type ReactNode } from 'react'

import type { Diff, DiffsQuery, Discussion, GitLabSnapshot, Position } from '../../types/gitlab'
import { useGitLabQuery } from '../shared/useGitLabQuery'
import { DiscussionCodeContext, type DiscussionCodeState } from './discussionCodeContext'
import { hasLine } from './renderDiscussionCode'
import { useQueryCacheSubscription } from './useDiscussionPages'
import { useStoreInTransition } from '../shared/useStoreInTransition'

/** Diff pages read to find commented files; GitLab returns 30 files per page. */
const MAX_DIFF_PAGES = 10

/**
 * The code beside each line comment. Comments on the MR's current head show
 * their lines in the current diff, read from the same diff pages as the
 * changes tab; comments on an older head, or on a file the diff pages do not
 * hold, show the file as it was at the commented commit.
 *
 * The provider follows the diff pages and reads the ones still missing, and gives what it has to each
 * DiscussionCode through context. A page that arrives renders those excerpts only: not the threads, which
 * get renderDiscussionCode, one function that never changes, and not the MR, which no longer follows the
 * pages itself. Placed inside the Discussion tab, it stops with the tab: a hidden screen runs no effects,
 * so it neither follows the pages the changes tab reads nor requests any, and catches up when it shows.
 */
export function DiscussionCodeProvider({ children, discussions, headSha, iid, projectId, sessionId }: { children: ReactNode; discussions: Discussion[]; headSha: string | undefined; iid: string; projectId: string; sessionId: string | null }) {
  const paths = useMemo(() => [...new Set(discussions.flatMap((discussion) => discussion.notes)
    .map((note) => note.position)
    .filter((position): position is Position => Boolean(position && hasLine(position) && position.headSha === headSha))
    .map((position) => position.newPath || position.oldPath))].sort(), [discussions, headSha])
  const pages = useLoadedDiffPages(sessionId, projectId, iid, headSha)
  const found = useMemo(() => new Set(Object.values(pages).flatMap((page) => page.data.flatMap((diff) => [diff.newPath, diff.oldPath]))), [pages])
  const missing = Boolean(headSha) && paths.some((path) => !found.has(path))
  const requestPage = missing ? nextUnreadPage(pages) : null
  const query = useMemo<DiffsQuery | null>(() => requestPage && headSha ? { headSha, iid, kind: 'diffs', page: requestPage, projectId } : null, [headSha, iid, projectId, requestPage])
  const request = useGitLabQuery<DiffsQuery>(sessionId, query)
  const searching = requestPage !== null && !request.error
  // A page read from the saved data reaches `pages` a commit after the read has it.
  const readingSaved = searching && (request.checkingSavedData || Boolean(request.data))
  const find = useCallback((path: string) => {
    for (const page of Object.values(pages)) {
      const diff = page.data.find((item) => item.newPath === path || item.oldPath === path)
      if (diff) return diff
    }
    return undefined
  }, [pages])
  const value = useMemo<DiscussionCodeState | null>(() => sessionId ? { find, headSha, projectId, readingSaved, searching, sessionId } : null, [find, headSha, projectId, readingSaved, searching, sessionId])
  return <DiscussionCodeContext.Provider value={value}>{children}</DiscussionCodeContext.Provider>
}



function nextUnreadPage(pages: Record<number, { nextPage: number | null }>): number | null {
  let page = 1
  while (pages[page]) {
    const next = pages[page].nextPage
    if (next === null || next <= page) return null
    page = next
  }
  return page <= MAX_DIFF_PAGES ? page : null
}

type LoadedDiffPages = Record<number, { data: Diff[]; nextPage: number | null }>

/** Diff pages of this MR head already in the query cache, by page number. */
function useLoadedDiffPages(sessionId: string | null, projectId: string, iid: string, headSha: string | undefined): LoadedDiffPages {
  // Not compiled by React Compiler: the pages below depend on the cache's version, which they do not read, and the
  // compiler takes its dependencies from what the code reads, so it would keep the first pages.
  'use no memo'
  const client = useQueryClient()
  const matches = useCallback((queryKey: readonly unknown[]) => isDiffPageKey(queryKey, sessionId, projectId, iid, headSha), [headSha, iid, projectId, sessionId])
  const getVersion = useCallback(() => client.getQueryCache().findAll({ predicate: (query) => matches(query.queryKey) }).map((query) => `${query.queryHash}:${query.state.dataUpdateCount}`).join('|'), [client, matches])
  const version = useStoreInTransition(useQueryCacheSubscription(), getVersion)
  return useMemo(() => readLoadedDiffPages(client, sessionId, projectId, iid, headSha), [client, headSha, iid, projectId, sessionId, version]) // eslint-disable-line react-hooks/exhaustive-deps
}

/** The same pages read once, without following later changes. */
function readLoadedDiffPages(client: QueryClient, sessionId: string | null, projectId: string, iid: string, headSha: string | undefined): LoadedDiffPages {
  const pages: LoadedDiffPages = {}
  for (const [queryKey, result] of client.getQueriesData<{ snapshot: GitLabSnapshot<Diff[]> | null }>({ predicate: (query) => isDiffPageKey(query.queryKey, sessionId, projectId, iid, headSha) })) {
    if (result?.snapshot) pages[(JSON.parse(queryKey[2] as string) as DiffsQuery).page] = { data: result.snapshot.data, nextPage: result.snapshot.nextPage }
  }
  return pages
}

function isDiffPageKey(queryKey: readonly unknown[], sessionId: string | null, projectId: string, iid: string, headSha: string | undefined): boolean {
  if (queryKey[0] !== 'gitlab' || queryKey[1] !== sessionId || typeof queryKey[2] !== 'string') return false
  try {
    const query = JSON.parse(queryKey[2]) as Partial<DiffsQuery>
    return query.kind === 'diffs' && query.projectId === projectId && query.iid === iid && query.headSha === headSha
  } catch {
    return false
  }
}
