import { createContext, useMemo } from 'react'
import { useT } from '../../i18n/useT'
import type { Commit } from '../../types/gitlab'
import type { LocalChoice, VersionChoice } from './MergeRequestChangesTab'
import type { MoreCommits } from './useCommitPages'

/** One place on the row: the versions before a rebase, older commits not read yet, a commit, or the local changes. */
type RowCell = { kind: 'rebased' } | { kind: 'more' } | { kind: 'commit'; commit: Commit } | { kind: 'local' }

type RangeProps = { baseSha?: string; commits: Commit[]; local?: LocalChoice; headSha?: string; loading: boolean; more: MoreCommits | null; onSelect: (sha: string | null) => void; selected: string | null; versions: VersionChoice }

/** Keep the timeline and its summary on the same selection, including unloaded and rebased commits. */
export function useCommitRange(props: RangeProps) {
  const { baseSha, commits, local, headSha, more, selected, versions } = props
  const t = useT()
  const showingLocal = Boolean(local?.active)
  const head = headSha ?? commits[0]?.id
  // GitLab lists commits newest first; the row reads from old to new.
  const ordered = useMemo(() => commits.slice().reverse(), [commits])
  // Numbered as GitLab does (oldest is 1) when every version is listed.
  const versionLabel = (sha: string) => {
    const index = versions.items.findIndex((version) => version.headCommitSha === sha)
    if (index < 0) return undefined
    return versions.more ? t('review.changes.versionPush') : t('review.changes.versionTag', { number: versions.items.length - index })
  }
  // Earlier versions whose head is not on the row: pushed before a rebase, or older than the commits read.
  const rebased = versions.items.filter((version) => version.headCommitSha !== head && !ordered.some((commit) => commit.id === version.headCommitSha))
  const cells: RowCell[] = []
  if (rebased.length) cells.push({ kind: 'rebased' })
  if (more && ordered.length) cells.push({ kind: 'more' })
  for (const commit of ordered) cells.push({ commit, kind: 'commit' })
  if (local) cells.push({ kind: 'local' })
  const commitCell = (sha?: string | null) => sha ? cells.findIndex((cell) => cell.kind === 'commit' && cell.commit.id === sha) : -1
  const rebasedCell = cells.findIndex((cell) => cell.kind === 'rebased')
  const moreCell = cells.findIndex((cell) => cell.kind === 'more')
  const firstCommit = cells.findIndex((cell) => cell.kind === 'commit')
  const localCell = cells.findIndex((cell) => cell.kind === 'local')
  const headCell = commitCell(head)
  // A range from the target branch starts here; commits not read yet are in it too.
  const baseCell = moreCell >= 0 ? moreCell : firstCommit
  /** The first cell of a range compared from `from`. */
  const startAt = (from: string) => {
    if (from === baseSha) return baseCell
    const after = commitCell(from)
    if (after >= 0) return after + 1
    if (moreCell >= 0 && ordered[0]?.parentIds?.[0] === from) return firstCommit
    return rebasedCell
  }
  const shown: [number, number] | null = showingLocal ? [local?.from ? startAt(local.from) : localCell, localCell]
    : selected ? [commitCell(selected), commitCell(selected)]
    : versions.compareFrom ? [startAt(versions.compareFrom), versions.compareTo ? commitCell(versions.compareTo) : headCell]
    : [baseCell, headCell]
  const range = shown && shown[0] >= 0 && shown[1] >= shown[0] ? shown : null
  const whole = !selected && !versions.compareFrom && !showingLocal

  return { ...props, baseCell, cells, commitCell, firstCommit, head, headCell, ordered, range, rebased, showingLocal, versionLabel, whole }
}

export type CommitRange = ReturnType<typeof useCommitRange>

/** For the summary inside the diff: the range is new on each render of the tab, and passed as a prop it would render the memoized diff each time. */
export const CommitRangeContext = createContext<CommitRange | null>(null)
