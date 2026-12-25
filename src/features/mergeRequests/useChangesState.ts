import { useCallback, useDeferredValue, useMemo, useRef, useState } from 'react'
import { useEntryView } from '../../app/router/navigation'
import type { DiffsQuery, Diff, FileQuery, CommitDiffQuery, MergeRequest, MrVersionsQuery, Position, VersionCompareQuery } from '../../types/gitlab'
import { useConnection } from '../connections/connectionContext'
import { useGitLabQuery } from '../shared/useGitLabQuery'
import { useShownFile } from './diffFileOrder'
import { useAllDiffPages } from './useAllDiffPages'
import { useCommitPages } from './useCommitPages'
import type { LocalScope } from '../../lib/localRepository'
import { isMediaPath } from '../../lib/renderedFiles'
import { useAction } from '../../components/useAction'
import type { ReviewTab } from './MergeRequestDetail'

/** What the changes tab shows, as a history entry keeps it. */
interface ChangesView {
  /** The commit, range or part of the local changes compared. */
  range: { commit: string | null; from: string | null; to: string | null; local: boolean; localFrom: string | null; localScope: LocalScope }
  /** The file chosen; null until then. */
  file: string | null
  /** The file on screen, which is the first one before a choice; null while it is not known. */
  shown: string | null
}

export function useChangesState(mergeRequest: MergeRequest, activeTab: ReviewTab) {
  const { session } = useConnection()
  const { projectId: resourceId, iid } = mergeRequest
  const [viewPosition, setViewPosition] = useState<Position | undefined>()
  const [pendingFileTarget, setPendingFileTarget] = useState<string | null>(null)
  const [selectedFile, setFile] = useState<string | null>(null)
  /** The file on screen when it was chosen as it was, so that choosing it is no step. */
  const chosenInPlace = useRef<string | null>(null)
  const setSelectedFile = useCallback((path: string, inPlace = false) => {
    chosenInPlace.current = inPlace ? path : null
    setFile(path)
  }, [])
  const [chosenCommit, setSelectedCommit] = useState<string | null>(null)
  // The head of an earlier version: the changes tab then shows that version → the latest.
  const [chosenCompareVersion, setCompareVersion] = useState<string | null>(null)
  // The end of a compared range when it is not the MR head.
  const [chosenCompareTo, setCompareTo] = useState<string | null>(null)
  // The changes tab shows the linked local clone's working tree against the MR head.
  const [chosenLocalChanges, setLocalChanges] = useState(false)
  // The commit the local changes are compared from when they end a range of the MR's commits (null: the MR head).
  const [chosenLocalFrom, setLocalFrom] = useState<string | null>(null)
  // The commit row follows a choice at once; the diff of the choice renders a step behind, where the next click
  // interrupts it, so a large diff does not hold up the click or the range moving on the row.
  const selectedCommit = useDeferredValue(chosenCommit)
  const compareVersion = useDeferredValue(chosenCompareVersion)
  const compareTo = useDeferredValue(chosenCompareTo)
  const localChanges = useDeferredValue(chosenLocalChanges)
  const localFrom = useDeferredValue(chosenLocalFrom)
  // All the local work, its uncommitted part or one local commit; choosing the local changes on the commit row shows all again.
  const [localScope, setLocalScope] = useState<LocalScope>('all')
  const [fileView, setFileView] = useState<'diff' | 'file' | null>(null)
  // The diff line being commented on; its editor opens under the line in the changes tab.
  const [position, setPosition] = useState<Position | undefined>()
  const { busy: movingLine, run: runMovingLine } = useAction()
  const [positionError, setPositionError] = useState<string | null>(null)
  const mergeRequestHeadSha = mergeRequest?.diffRefs?.headSha
  // An MR opened from a list has no diff refs until its own read answers, but the
  // list's head lets the first diff page start beside that read; Rust checks it.
  const diffHeadSha = mergeRequestHeadSha ?? (mergeRequest?.headSha || undefined)

  // A commit's diff or a compared range is shown read-only: no new line comments, threads or reviewed marks.
  const comparing = Boolean(compareVersion && mergeRequestHeadSha)
  const showingLocal = localChanges && Boolean(mergeRequestHeadSha)
  const readOnlyChanges = Boolean(selectedCommit) || comparing || showingLocal
  const diffsQuery = useMemo<DiffsQuery | null>(() => activeTab === 'changes' && !selectedCommit && !compareVersion && !showingLocal && diffHeadSha ? ({ headSha: diffHeadSha, iid, kind: 'diffs', page: 1, projectId: resourceId } as DiffsQuery) : null, [activeTab, compareVersion, iid, resourceId, selectedCommit, showingLocal, diffHeadSha])
  const commitDiffQuery = useMemo<CommitDiffQuery | null>(() => activeTab === 'changes' && selectedCommit ? ({ iid, kind: 'commitDiff', page: 1, projectId: resourceId, sha: selectedCommit } as CommitDiffQuery) : null, [activeTab, iid, resourceId, selectedCommit])
  const versionCompareQuery = useMemo<VersionCompareQuery | null>(() => activeTab === 'changes' && !selectedCommit && compareVersion && mergeRequestHeadSha ? { fromSha: compareVersion, iid, kind: 'versionCompare', projectId: resourceId, toSha: compareTo ?? mergeRequestHeadSha } : null, [activeTab, compareTo, compareVersion, iid, mergeRequestHeadSha, resourceId, selectedCommit])
  const versionsQuery = useMemo<MrVersionsQuery | null>(() => activeTab === 'changes' ? { iid, kind: 'mrVersions', page: 1, projectId: resourceId } : null, [activeTab, iid, resourceId])
  const diffsResult = useAllDiffPages(session?.id ?? null, diffsQuery)
  const commitDiffResult = useAllDiffPages(session?.id ?? null, commitDiffQuery)
  const versionCompareResult = useGitLabQuery(session?.id ?? null, versionCompareQuery)
  const versionsResult = useGitLabQuery<MrVersionsQuery>(session?.id ?? null, versionsQuery)
  const commitsResult = useCommitPages(session?.id ?? null, resourceId, iid, activeTab === 'changes')
  // The diff shown in the changes tab: a commit, a version comparison, or the whole MR.
  const changesResult = selectedCommit ? commitDiffResult : comparing ? versionCompareResult : diffsResult
  const diffs = (changesResult.data ?? []) as Diff[]
  const commits = commitsResult.commits
  // A chosen file stays chosen in another commit or range: until every page is read it may still come, so the diff waits for it
  // rather than showing the first file and then switching; once all are read and it is not there, the diff says so.
  const shownFile = useShownFile(diffs, selectedFile, selectedCommit ?? (comparing ? `range:${compareVersion}:${compareTo ?? ''}` : 'mr'))
  // Back goes to the file, commit or range shown before, and leaves the tab only from the first one.
  useEntryView<ChangesView>({
    active: activeTab === 'changes',
    here: ({ mr }) => mr?.projectId === resourceId && mr.iid === iid && (mr.tab ?? 'changes') === 'changes',
    isStep: (before, now) => JSON.stringify(before.range) !== JSON.stringify(now.range)
      || (now.file !== before.file && now.file !== before.shown && now.file !== chosenInPlace.current),
    restore: ({ file, range }) => {
      setFile(file)
      setSelectedCommit(range.commit)
      setCompareVersion(range.from)
      setCompareTo(range.to)
      setLocalChanges(range.local)
      setLocalFrom(range.localFrom)
      setLocalScope(range.localScope)
      // A comment followed earlier was gone to already, and one still looked for is given up.
      setViewPosition(undefined)
      setPendingFileTarget(null)
    },
    view: {
      range: { commit: chosenCommit, from: chosenCompareVersion, to: chosenCompareTo, local: chosenLocalChanges, localFrom: chosenLocalFrom, localScope },
      file: selectedFile,
      shown: shownFile,
    },
  })
  const selectedDiff = diffs.find((diff) => (diff.newPath || diff.oldPath) === shownFile)
  const selectionPending = changesResult.loading && !selectedDiff && diffs.length > 0
  const resolvedFileView = fileView ?? 'diff'
  const fileSha = selectedCommit ?? (comparing ? compareTo : null) ?? mergeRequest?.headSha
  const beforeFileSha = selectedCommit
    ? commits.find((commit) => commit.id === selectedCommit)?.parentIds?.[0]
    : comparing ? compareVersion ?? undefined : mergeRequest?.diffRefs?.baseSha
  const fileQuery = useMemo<FileQuery | null>(() => activeTab === 'changes' && !showingLocal && resolvedFileView === 'file' && selectedDiff && !selectedDiff.deletedFile && fileSha && !isMediaPath(selectedDiff.newPath || selectedDiff.oldPath) ? ({ kind: 'file', path: selectedDiff.newPath || selectedDiff.oldPath, projectId: resourceId, sha: fileSha }) : null, [activeTab, fileSha, resolvedFileView, resourceId, selectedDiff, showingLocal])
  const fileResult = useGitLabQuery<FileQuery>(session?.id ?? null, fileQuery)
  return {
    viewPosition, setViewPosition, pendingFileTarget, setPendingFileTarget, selectedFile, shownFile,
    setSelectedFile, chosenCommit, setSelectedCommit, chosenCompareVersion, setCompareVersion,
    chosenCompareTo, setCompareTo, chosenLocalChanges, setLocalChanges, chosenLocalFrom,
    setLocalFrom, selectedCommit, compareVersion, compareTo, localFrom,
    localScope, setLocalScope, setFileView, position,
    setPosition, movingLine, runMovingLine, positionError, setPositionError,
    mergeRequestHeadSha, comparing, showingLocal, readOnlyChanges, diffsResult,
    commitDiffResult, versionCompareResult, versionsResult, commitsResult, changesResult,
    diffs, commits, selectedDiff, selectionPending, resolvedFileView,
    fileSha, beforeFileSha, fileResult,
  }
}
