import { createRequestId, queryGitLab } from '../../lib/gitlab'
import type { Diff, DiffsQuery, GitLabSnapshot, Position, VersionCompareQuery } from '../../types/gitlab'
import type { DiffVersions } from '../../components/useComposerBuffer'
import { parseDiff, type ParsedDiff } from './diffParser'

/** GitLab stops listing an MR's files well before this many pages. */
const MAX_DIFF_PAGES = 100

/** Where a line of an older version is now: `changed` when a push edited or removed it, `unknown` when GitLab's answer does not tell. */
export type CurrentLine = { state: 'found'; position: Position } | { state: 'changed' | 'notInDiff' | 'unknown' }

/**
 * The line number after a diff of a line before it, null when the diff removes or edits the line, or undefined
 * when the diff could not be read whole.
 */
export function lineAfter({ hunks = [], lines, status }: ParsedDiff, line: number): number | null | undefined {
  if (status !== 'valid') return undefined
  const shown = lines.find((candidate) => candidate.oldLine === line)
  if (shown) return shown.newLine ?? null
  // A hunk without old lines adds its lines after `oldStart`.
  return hunks.filter((hunk) => hunk.oldCount ? hunk.oldStart + hunk.oldCount <= line : hunk.oldStart < line)
    .reduce((shifted, hunk) => shifted + hunk.newCount - hunk.oldCount, line)
}

/**
 * Finds the line of an older version in the MR's current diff. GitLab's comparison of the two versions tells how
 * the line moved, so an equal line number or equal text elsewhere is never taken for it. A comment also needs the
 * line to be in the diff.
 */
export async function findCurrentLine({ iid, position, projectId, sessionId, versions }: { iid: string; position: Position; projectId: string; sessionId: string; versions: DiffVersions }): Promise<CurrentLine> {
  // A removed line is only on the old side, which is the base.
  const removed = position.newLine === undefined
  const line = removed ? position.oldLine : position.newLine
  if (position.positionType !== 'text' || line === undefined) return { state: 'unknown' }
  let path = removed ? position.oldPath : position.newPath
  let current: number | null | undefined = line
  const fromSha = removed ? position.baseSha : position.headSha
  const toSha = removed ? versions.baseSha : versions.headSha
  if (fromSha !== toSha) {
    const compared = await readOnce<VersionCompareQuery>(sessionId, { fromSha, iid, kind: 'versionCompare', projectId, toSha })
    const diff = compared?.data.find((item) => item.oldPath === path && !item.newFile)
    if (!compared || (!diff && compared.completeness === 'truncated')) return { state: 'unknown' }
    if (diff?.deletedFile) return { state: 'changed' }
    if (diff) {
      if (diff.tooLarge || diff.collapsed || (!diff.diff && !diff.renamedFile)) return { state: 'unknown' }
      current = lineAfter(parseDiff(diff.diff, diff.oldPath, diff.newPath), line)
      path = diff.newPath
    }
  }
  if (current === undefined) return { state: 'unknown' }
  if (current === null) return { state: 'changed' }

  for (let page = 1; page <= MAX_DIFF_PAGES; page += 1) {
    const shown: GitLabSnapshot<Diff[]> | null = await readOnce<DiffsQuery>(sessionId, { headSha: versions.headSha, iid, kind: 'diffs', page, projectId })
    if (!shown) return { state: 'unknown' }
    const file = shown.data.find((item) => (removed ? item.oldPath : item.newPath) === path)
    if (file) {
      const target = parseDiff(file.diff, file.oldPath, file.newPath).lines.find((item) => item.commentable && (removed ? item.oldLine : item.newLine) === current)
      if (!target) return { state: file.tooLarge || file.collapsed ? 'unknown' : 'notInDiff' }
      return { position: { ...versions, newPath: file.newPath, oldPath: file.oldPath, positionType: 'text', newLine: target.newLine, oldLine: target.oldLine }, state: 'found' }
    }
    if (shown.nextPage === null) break
  }
  return { state: 'notInDiff' }
}

/** Both reads are named by commit, so a saved answer is as good as a new one. */
async function readOnce<Q extends DiffsQuery | VersionCompareQuery>(sessionId: string, query: Q) {
  return await queryGitLab<Q>({ mode: 'cache', query, sessionId })
    ?? await queryGitLab<Q>({ mode: 'network', query, requestId: createRequestId('current-line'), sessionId })
}
