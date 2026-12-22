import { useQuery } from '@tanstack/react-query'
import { useCallback, useMemo, useSyncExternalStore } from 'react'

import { composerBufferKeyOf, isOnVersions, lineCommentPosition, outdatedLineCommentsSnapshot, subscribeComposerStore, type LineCommentText } from '../../components/useComposerBuffer'
import { listLocalDrafts, type KeyedLocalDraft } from '../../lib/localDrafts'
import { isTauri } from '../../lib/runtime'
import type { GitLabSession, MergeRequest } from '../../types/gitlab'

const NO_DRAFTS: KeyedLocalDraft[] = []
const NONE = JSON.stringify({ emptied: [], generation: 0, kept: [] })

/**
 * The unsent line comments written on other versions of the MR than the one shown. Their inputs are under lines of
 * those versions, so no line of the current diff opens them. The device's copies are read once for each MR opened;
 * what the inputs of this run hold or emptied since then goes before them.
 */
export function useOutdatedLineComments(session: GitLabSession | null, mergeRequest: MergeRequest, shown: boolean) {
  const { iid, projectId } = mergeRequest
  const { baseSha, headSha, startSha } = mergeRequest.diffRefs ?? {}
  // Until the MR's own read answers, its versions are not known, so nothing is called outdated.
  const versions = useMemo(() => baseSha && headSha && startSha ? { baseSha, headSha, startSha } : null, [baseSha, headSha, startSha])
  const getSnapshot = useCallback(() => session && versions ? outdatedLineCommentsSnapshot(session, projectId, iid, versions) : NONE, [iid, projectId, session, versions])
  const snapshot = useSyncExternalStore(subscribeComposerStore, getSnapshot)
  const { emptied, generation, kept } = useMemo(() => JSON.parse(snapshot) as { emptied: string[]; generation: number; kept: Array<[key: string, body: string]> }, [snapshot])
  const saved = useQuery({
    enabled: Boolean(shown && session && versions) && isTauri(),
    // Private text stays in the cache only while an MR shows it.
    gcTime: 0,
    // An MR without saved text shows this before and after the read, and `select` keeps an equal answer the same
    // object, so the read does not render the review again.
    placeholderData: NO_DRAFTS,
    queryFn: () => listLocalDrafts(session!.id, projectId, iid),
    queryKey: ['localDrafts', session?.id, projectId, iid, generation],
    select: (drafts) => drafts,
    staleTime: Infinity,
  })
  const comments = useMemo<LineCommentText[]>(() => {
    if (!session || !versions) return []
    const bodies = new Map((saved.data ?? []).map((draft) => [composerBufferKeyOf(session, draft.key), draft.body]))
    for (const key of emptied) bodies.delete(key)
    for (const [key, body] of kept) bodies.set(key, body)
    return [...bodies].flatMap(([key, body]) => {
      const position = lineCommentPosition(key)
      return position && !isOnVersions(position, versions) ? [{ body, key, position }] : []
    }).sort((left, right) => compareText(left.position.newPath, right.position.newPath) || lineOf(left) - lineOf(right) || compareText(left.key, right.key))
  }, [emptied, kept, saved.data, session, versions])
  return { comments, failed: saved.isError, retry: saved.refetch, versions }
}

const lineOf = ({ position }: LineCommentText) => position.newLine ?? position.oldLine ?? 0
const compareText = (left: string, right: string) => left < right ? -1 : left > right ? 1 : 0
