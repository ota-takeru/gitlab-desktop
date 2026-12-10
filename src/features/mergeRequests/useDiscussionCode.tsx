import { useQueryClient, type QueryClient } from '@tanstack/react-query'
import { useCallback, useMemo, type ReactNode } from 'react'

import type { Diff, DiffsQuery, Discussion, GitLabSnapshot, Position } from '../../types/gitlab'
import { useGitLabQuery } from '../shared/useGitLabQuery'
import { DiscussionCode, type CurrentDiffs } from './DiscussionCode'
import { useQueryCacheSubscription } from './useDiscussionPages'
import { useStoreInTransition } from '../shared/useStoreInTransition'

/** Diff pages read to find commented files; GitLab returns 30 files per page. */
const MAX_DIFF_PAGES = 10

/**
 * The code beside each line comment. Comments on the MR's current head show
 * their lines in the current diff, read from the same diff pages as the
 * changes tab; comments on an older head, or on a file the diff pages do not
 * hold, show the file as it was at the commented commit.
 */
export function useDiscussionCode({ discussions, enabled, headSha, iid, projectId, sessionId }: { discussions: Discussion[]; enabled: boolean; headSha: string | undefined; iid: string; projectId: string; sessionId: string | null }): ((position: Position) => ReactNode) | undefined {
  const paths = useMemo(() => [...new Set(discussions.flatMap((discussion) => discussion.notes)
    .map((note) => note.position)
    .filter((position): position is Position => Boolean(position && hasLine(position) && position.headSha === headSha))
    .map((position) => position.newPath || position.oldPath))].sort(), [discussions, headSha])
  const pages = useLoadedDiffPages(sessionId, projectId, iid, headSha, enabled)
  const found = useMemo(() => new Set(Object.values(pages).flatMap((page) => page.data.flatMap((diff) => [diff.newPath, diff.oldPath]))), [pages])
  const missing = enabled && Boolean(headSha) && paths.some((path) => !found.has(path))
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
  if (!enabled || !sessionId) return undefined
  const current: CurrentDiffs = { find, readingSaved, searching }
  return (position) => hasLine(position) ? <DiscussionCode current={position.headSha === headSha ? current : null} position={position} projectId={projectId} sessionId={sessionId} /> : null
}

function hasLine(position: Position): boolean {
  return position.positionType === 'text' && (position.newLine !== undefined || position.oldLine !== undefined)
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

export type LoadedDiffPages = Record<number, { data: Diff[]; nextPage: number | null }>

/**
 * Diff pages of this MR head already in the query cache, by page number. While not `enabled` they are not
 * followed: the changes tab reads the same pages one after another, and each would render the whole MR
 * again for a list no one is looking at. They are read again as soon as it is enabled.
 */
function useLoadedDiffPages(sessionId: string | null, projectId: string, iid: string, headSha: string | undefined, enabled: boolean): LoadedDiffPages {
  const client = useQueryClient()
  const matches = useCallback((queryKey: readonly unknown[]) => isDiffPageKey(queryKey, sessionId, projectId, iid, headSha), [headSha, iid, projectId, sessionId])
  const getVersion = useCallback(() => enabled ? client.getQueryCache().findAll({ predicate: (query) => matches(query.queryKey) }).map((query) => `${query.queryHash}:${query.state.dataUpdateCount}`).join('|') : '', [client, enabled, matches])
  const version = useStoreInTransition(useQueryCacheSubscription(), getVersion)
  return useMemo(() => readLoadedDiffPages(client, sessionId, projectId, iid, headSha), [client, headSha, iid, projectId, sessionId, version]) // eslint-disable-line react-hooks/exhaustive-deps
}

/** The same pages read once, without following later changes. */
export function readLoadedDiffPages(client: QueryClient, sessionId: string | null, projectId: string, iid: string, headSha: string | undefined): LoadedDiffPages {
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
