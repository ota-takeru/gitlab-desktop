import { useCallback, useMemo, useSyncExternalStore } from 'react'

import { composerBufferKeyOf, isOnVersions, lineCommentPosition, outdatedLineCommentsSnapshot, subscribeComposerStore, type LineCommentText } from '../../components/useComposerBuffer'
import type { GitLabSession, MergeRequest } from '../../types/gitlab'
import { useSavedComments } from './useSavedComments'

const NONE = JSON.stringify({ emptied: [], kept: [] })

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
  const { emptied, kept } = useMemo(() => JSON.parse(snapshot) as { emptied: string[]; kept: Array<[key: string, body: string]> }, [snapshot])
  const saved = useSavedComments(session, projectId, iid, shown)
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
