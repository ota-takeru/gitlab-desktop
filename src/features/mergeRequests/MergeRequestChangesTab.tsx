import { CommitRangePicker, CommitRangeSummary } from './CommitRangePicker'
import { CommitRangeContext, useCommitRange } from './useCommitRange'
import { listRead } from '../../components/read'
import { ReadView } from '../../components/ReadView'
import ChevronRightRoundedIcon from '../../ui/icons/ChevronRightRounded'
import ExpandMoreRoundedIcon from '../../ui/icons/ExpandMoreRounded'
import { Alert } from '../../ui/Alert'
import { Button } from '../../ui/Button'
import { useState } from 'react'
import type { Commit, Diff, Discussion, Draft, MrVersion, Position } from '../../types/gitlab'
import type { ThreadActions } from './DiffThreads'
import { DiffViewer } from './DiffViewer'
import { ScreenShown } from '../../app/timing/ScreenShown'
import { useMaximize } from '../../app/shell/useMaximize'
import { DiffShownPlacesContext, DiffViewPrefsContext, type ShownPlace, useDiffViewPrefsState } from './diffViewPrefs'
import type { LocalScope } from '../../lib/localRepository'
import { useDismiss } from '../../app/commands/useCommands'
import type { MoreCommits } from './useCommitPages'
import type { OlderDiscussions } from './DiscussionList'
import type { ReviewedFileContext } from './useReviewedFiles'
import type { SuggestionActions } from './SuggestionBlock'
import { LoadingSkeleton } from '../../components/LoadingPanel'
import { useT } from '../../i18n/useT'
import { CommandScope } from '../../app/commands/CommandRegistry'
import { useStableCallback } from '../shared/useStableCallback'
import styles from './MergeRequestChangesTab.module.css'
import { StatusText } from '../../ui/Text'

/** The MR's versions, and the range the changes tab compares, if it shows one. */
export interface VersionChoice {
  /** The start of the range shown: an earlier version, a commit or the target branch. */
  compareFrom: string | null
  /** The end of the range when it is not the MR head. */
  compareTo: string | null
  error: Error | null
  headSha?: string
  items: MrVersion[]
  loading: boolean
  /** GitLab has older versions than the listed ones. */
  more: boolean
  /** Shows the changes from one commit to another (null: the MR head). */
  onSelect: (fromSha: string, toSha: string | null) => void
}

export function ChangesTab({ chosen, compareBaseSha, local, fileSource, threadActions, pendingDrafts, lineComposer, discussions, discussionHeadSha, olderDiscussions, onOpenDiscussion, reviewContext, allowComments, changesError, changesLoading, changesMissing, changesTruncated, commits, commitsError, commitsLoading, diffs, fileResult, fileView, moreCommits, onComment, onSelectCommit, onSelectFile, onViewChange, selectedCommit, selectedFile, selectedPosition, suggestionActions, versions }: { /** The choice on the commit row, ahead of the diff shown, which renders it a step behind. */ chosen?: ChosenChange; compareBaseSha?: string; local?: LocalChoice; fileSource?: { sessionId: string; projectId: string; sha: string; beforeSha?: string; iid?: string; projectUrl?: string }; reviewContext?: ReviewedFileContext; allowComments: boolean; changesError: Error | null; changesLoading: boolean; /** GitLab's list leaves out files of the MR: its count of them, when it does. */ changesMissing?: string | null; changesTruncated: boolean; commits: Commit[]; commitsError: Error | null; commitsLoading: boolean; diffs: Diff[]; fileResult: { data: { content: string } | null; loading: boolean; error: Error | null }; fileView: 'diff' | 'file'; moreCommits: MoreCommits | null; onComment: (position: Position) => void; onSelectCommit: (sha: string | null) => void; onSelectFile: (path: string) => void; onViewChange: (view: 'diff' | 'file') => void; selectedCommit: string | null; selectedFile: string | null; selectedPosition?: Position; discussions?: Discussion[]; discussionHeadSha?: string; olderDiscussions?: OlderDiscussions; onOpenDiscussion: (discussionId: string) => void; lineComposer?: { position: Position; node: React.ReactNode }; pendingDrafts?: Draft[]; threadActions?: ThreadActions; suggestionActions?: SuggestionActions; versions: VersionChoice }) {
  const t = useT()
  const compareFrom = versions.compareFrom
  // Held, so the memoized diff renders only when what it shows changes, not each time MergeRequestDetail renders.
  const openDiscussion = useStableCallback(onOpenDiscussion)
  const comment = useStableCallback(onComment)
  const { instanceUrl, mergeRequestIid, projectId: reviewProjectId, revision: reviewRevision, userId } = reviewContext ?? {}
  const diffReviewContext = instanceUrl !== undefined && mergeRequestIid !== undefined && reviewProjectId !== undefined && reviewRevision !== undefined && userId !== undefined
    ? { instanceUrl, mergeRequestIid, projectId: reviewProjectId, revision: reviewRevision, userId }
    : undefined
  const { beforeSha, iid: sourceIid, projectId: sourceProjectId, projectUrl, sessionId: sourceSessionId, sha } = fileSource ?? {}
  const diffFileSource = sourceSessionId && sourceProjectId && sha ? { beforeSha, iid: sourceIid, projectId: sourceProjectId, projectUrl, sessionId: sourceSessionId, sha } : undefined
  const showingLocal = Boolean(local?.active)
  const showTimeline = !commitsError || commits.length > 0
  // Which diff is shown: a new one is drawn for each, and a file's place is kept for each.
  const revision = selectedCommit ?? (compareFrom ? `range:${compareFrom}:${versions.compareTo ?? ''}` : 'mr')
  // Maximized, the diff covers the window with the commit row folded above it; choosing another commit keeps it maximized.
  const { maximized, setMaximized } = useMaximize()
  const [commitsOpen, setCommitsOpen] = useState(false)
  // Blame and the source/rendered choices stay when another commit, range or the local changes are shown.
  const viewPrefs = useDiffViewPrefsState()
  const [shownPlaces] = useState(() => new Map<string, ShownPlace>())
  const timelineShown = showTimeline && (!maximized || commitsOpen)
  const range = useCommitRange({
    baseSha: compareBaseSha, commits, headSha: discussionHeadSha, loading: commitsLoading, more: moreCommits, onSelect: onSelectCommit,
    local: local && chosen ? { ...local, active: chosen.local, from: chosen.localFrom } : local,
    selected: chosen ? chosen.commit : selectedCommit,
    versions: chosen ? { ...versions, compareFrom: chosen.compareFrom, compareTo: chosen.compareTo } : versions,
  })
  const summary = timelineShown ? <CommitRangeSummary /> : null
  const commitRow = showTimeline || maximized
  // A shown diff's layer, inside this one, has its own Esc, which comes first; while none is drawn (loading, failed,
  // no local clone), Esc still restores.
  useDismiss(() => setMaximized(false), { when: maximized })
  // Held, so noting the size does not render again when the diffs are read anew.
  const shownSize = useStableCallback(() => diffSize(diffs))
  return (
    <CommandScope>
    <DiffViewPrefsContext.Provider value={viewPrefs}><DiffShownPlacesContext.Provider value={shownPlaces}><CommitRangeContext value={range}>
    <div className={styles.tab} data-diff-maximized={maximized ? 'true' : undefined}>
      {commitsError && !commits.length ? <Alert tone="danger">{t('review.changes.commitsError', { message: commitsError.message })}</Alert> : null}
      {commitsError && commits.length ? <Alert tone="warning">{t('review.changes.commitsStale', { message: commitsError.message })}</Alert> : null}
      {/* The tab takes the screen's height, so the commit row stays above the diff, whose code scrolls by itself. */}
      {commitRow ? <div className={styles.commitRow}>
        {maximized ? <Button aria-expanded={commitsOpen} onClick={() => setCommitsOpen((open) => !open)} icon={commitsOpen ? <ExpandMoreRoundedIcon /> : <ChevronRightRoundedIcon />}>{commitsOpen ? t('review.changes.hideCommits') : t('review.changes.showCommits')}</Button> : null}
        {timelineShown && <CommitRangePicker selection={range} />}
        {(showingLocal || !diffs.length) && summary}
      </div> : null}
      <div className={styles.shown}>
      {showingLocal ? local?.content : <>
      {changesTruncated ? <Alert tone="warning">{t('review.changes.truncated')}</Alert> : null}
      {changesMissing ? <Alert tone="warning">{t('review.changes.filesMissing', { shown: diffs.length, total: changesMissing })}</Alert> : null}
      <ReadView state={listRead(diffs, changesLoading, changesError)}
        failed={error => <Alert tone="danger">{t('review.changes.diffError', { message: error.message })}</Alert>}
        warning={error => <Alert tone="warning">{t('review.changes.diffStale', { message: error.message })}</Alert>}
        loading={<LoadingSkeleton label={t('review.changes.loading')} variant="changes" />}>
        {() => <>
          <ScreenShown content="changes" size={shownSize} />
          {compareFrom && !diffs.length ? <StatusText role="status">{t('review.changes.noChangesInRange')}</StatusText> : null}
          <div className={styles.diffs}><DiffViewer summaryEnd={summary} threadActions={threadActions} pendingDrafts={pendingDrafts} lineComposer={lineComposer} discussionHeadSha={discussionHeadSha} discussions={discussions} olderDiscussions={olderDiscussions} onOpenDiscussion={openDiscussion} reviewContext={!changesLoading && !changesError ? diffReviewContext : undefined} key={revision} revision={revision} showMissingSelection allowComments={allowComments} diffs={diffs} fileContent={fileResult.data?.content} fileLoading={fileResult.loading} fileSource={diffFileSource} onComment={comment} onSelectFile={onSelectFile} onViewChange={onViewChange} selectedFile={selectedFile} selectedPosition={selectedPosition} suggestionActions={suggestionActions} view={fileView} /></div>
        </>}
      </ReadView>
      {fileResult.error ? <Alert tone="danger">{t('review.changes.fileError', { message: fileResult.error.message })}</Alert> : null}
      </>}
      </div>
    </div>
    </CommitRangeContext></DiffShownPlacesContext.Provider></DiffViewPrefsContext.Provider>
    </CommandScope>
  )
}

/** How much a diff holds, for the record of how long it took to show. */
function diffSize(diffs: readonly Diff[]) {
  let lines = 0
  for (const { diff } of diffs) for (let at = diff.indexOf('\n'); at !== -1; at = diff.indexOf('\n', at + 1)) lines += 1
  return { files: diffs.length, lines }
}

/** What the commit row shows chosen: a commit, a compared range or the local changes. */
interface ChosenChange { commit: string | null; compareFrom: string | null; compareTo: string | null; local: boolean; localFrom: string | null }

/** The linked local clone as a comparison target, with the view that shows it. */
export interface LocalChoice {
  active: boolean
  /** The clone's state, read without opening the view. */
  badge?: React.ReactNode
  content: React.ReactNode
  /** The commit the working tree is compared from when it ends a range of the MR's commits (null: the MR head). */
  from: string | null
  /** The part of the local work shown; with `from`, always all of it. */
  scope: LocalScope
  /** Warm the ordinary comparison when the local button is approached. */
  onPrefetch?: () => void
  onSelect: (from?: string) => void
}
