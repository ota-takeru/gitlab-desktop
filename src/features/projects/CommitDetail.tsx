import ArrowBackRoundedIcon from '../../ui/icons/ArrowBackRounded'
import KeyboardArrowLeftRoundedIcon from '../../ui/icons/KeyboardArrowLeftRounded'
import KeyboardArrowRightRoundedIcon from '../../ui/icons/KeyboardArrowRightRounded'
import LaunchRoundedIcon from '../../ui/icons/LaunchRounded'
import RefreshRoundedIcon from '../../ui/icons/RefreshRounded'
import { Alert } from '../../ui/Alert'
import { Button } from '../../ui/Button'
import { TextLink } from '../../ui/TextLink'
import place from '../../ui/place.module.css'
import { IconButton } from '../../ui/IconButton'
import { Tooltip } from '../../ui/Tooltip'
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'

import { hairline } from '../../ui/lines'
import { paneResults } from '../../ui/pane'
import { PaneHeader } from '../../components/Pane'
import { Bar, Row } from '../../components/Row'
import { useT } from '../../i18n/useT'
import { isEditableTarget, isInsideControlGroup } from '../../lib/eventTargets'
import { formatAbsoluteTime, shortSha } from '../../lib/format'
import { commitUrl, normalizeGitLabError, openGitLabUrl } from '../../lib/gitlab'
import type { CommitDiffQuery, CommitMergeRequestsQuery, FileQuery, RepositoryCommitQuery } from '../../types/gitlab'
import { DiffViewer } from '../mergeRequests/DiffViewer'
import { LoadingSkeleton } from '../mergeRequests/LoadingPanel'
import { useAllDiffPages } from '../mergeRequests/useAllDiffPages'
import type { MrRef } from '../shared/personalWorkspace'
import { useGitLabQuery } from '../shared/useGitLabQuery'
import styles from './CommitDetail.module.css'
import layout from './layout.module.css'
import { ProjectFetchAlerts } from './ProjectFetchAlerts'
import text from './text.module.css'

const noComment = () => undefined

/** One commit at the pane's full width: its message and the read-only changes from its parent. */
export function CommitDetail({ navigation, newer, older, onBack, onOpenMergeRequest, onSelect, projectId, projectName, projectUrl, sessionId, sha }: {
  navigation?: ReactNode
  /** The neighbours in the list it was opened from; a commit opened from elsewhere has none. */
  newer?: string
  older?: string
  onBack: () => void
  onOpenMergeRequest?: (ref: MrRef) => void
  onSelect: (sha: string) => void
  projectId: string
  projectName: string
  projectUrl?: string
  sessionId: string
  sha: string
}) {
  const t = useT()
  const commitQuery = useMemo<RepositoryCommitQuery>(() => ({ kind: 'repositoryCommit', projectId, sha }), [projectId, sha])
  const commit = useGitLabQuery(sessionId, commitQuery)
  const diffQuery = useMemo<CommitDiffQuery>(() => ({ kind: 'commitDiff', page: 1, projectId, sha }), [projectId, sha])
  const diffs = useAllDiffPages(sessionId, diffQuery)
  const relatedQuery = useMemo<CommitMergeRequestsQuery>(() => ({ kind: 'commitMergeRequests', projectId, sha }), [projectId, sha])
  const related = useGitLabQuery(sessionId, relatedQuery)
  const [selectedFile, setSelectedFile] = useState<string | null>(null)
  const [view, setView] = useState<'diff' | 'file'>('diff')
  const [openError, setOpenError] = useState<string | null>(null)
  const rootRef = useRef<HTMLDivElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const diffList = diffs.data ?? []
  // A file chosen in another commit is not replaced by the first file while later pages are read;
  // once every page is in and it is not there, the viewer says so.
  const selectedDiff = selectedFile === null ? diffList[0] : diffList.find((diff) => (diff.newPath || diff.oldPath) === selectedFile)
  const selectionPending = diffs.loading && selectedFile !== null && !selectedDiff && diffList.length > 0
  const fileQuery: FileQuery | null = view === 'file' && selectedDiff && !selectedDiff.deletedFile ? { kind: 'file', path: selectedDiff.newPath || selectedDiff.oldPath, projectId, sha } : null
  const file = useGitLabQuery(sessionId, fileQuery)
  const beforeSha = commit.data?.parentIds?.[0]
  const fileSource = useMemo(() => ({ projectId, sessionId, sha, ...(beforeSha ? { beforeSha } : {}), ...(projectUrl ? { projectUrl } : {}) }), [beforeSha, projectId, projectUrl, sessionId, sha])
  // The message's first line is the title; the rest is shown as it was written.
  const body = commit.data?.message?.split('\n').slice(1).join('\n').trim()

  // The keys work from the moment it opens, and moving to a neighbour starts at its top.
  useEffect(() => {
    rootRef.current?.focus({ preventScroll: true })
    scrollRef.current?.scrollTo?.({ top: 0 })
  }, [sha])

  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    // A popover's keys bubble here through React although it is outside on screen.
    if (event.altKey || event.ctrlKey || event.metaKey || isEditableTarget(event.target) || !event.currentTarget.contains(event.target as Node)) return
    // As in the rest of the app, Esc closes what has the focus before it leaves the screen.
    if (event.key === 'Escape') { if (!isInsideControlGroup(event.target)) onBack() }
    else if (event.key === 'j' && older) onSelect(older)
    else if (event.key === 'k' && newer) onSelect(newer)
  }
  const openInGitLab = () => {
    if (!projectUrl) return
    setOpenError(null)
    void openGitLabUrl(sessionId, commitUrl(projectUrl, sha)).catch((error: unknown) => setOpenError(normalizeGitLabError(error).message))
  }
  const refresh = () => { commit.refresh(); diffs.refresh(); related.refresh() }

  return <div className={`${layout.screen} ${styles.root}`} onKeyDown={onKeyDown} ref={rootRef} tabIndex={-1}>
    <PaneHeader
      actions={<>
        {projectUrl ? <IconButton label={t('project.history.openInGitLab')} onClick={openInGitLab} tooltip><LaunchRoundedIcon /></IconButton> : null}
        <Tooltip content={t('project.refresh')}><span><IconButton label={t('project.refresh')} disabled={commit.loading || commit.refreshing} onClick={refresh}><RefreshRoundedIcon /></IconButton></span></Tooltip>
      </>}
      navigation={navigation}
      title={commit.data?.title || t('project.history.title', { project: projectName })}
    >
      <Bar spacing={0.5}>
        <Button onClick={onBack} icon={<ArrowBackRoundedIcon />}>{t('project.history.back')}</Button>
        {newer || older ? <Row className={place.pushEnd} spacing={0.25}>
          <Tooltip content={t('project.history.newer')}><span><IconButton label={t('project.history.newer')} disabled={!newer} onClick={() => { if (newer) onSelect(newer) }}><KeyboardArrowLeftRoundedIcon /></IconButton></span></Tooltip>
          <Tooltip content={t('project.history.older')}><span><IconButton label={t('project.history.older')} disabled={!older} onClick={() => { if (older) onSelect(older) }}><KeyboardArrowRightRoundedIcon /></IconButton></span></Tooltip>
        </Row> : null}
      </Bar>
    </PaneHeader>
    <div className={paneResults(false)} ref={scrollRef}>
      <ProjectFetchAlerts error={commit.error} failed={commit.error?.message ?? ''} hasData={Boolean(commit.data)} onRetry={commit.refresh} refreshFailed={t('project.status.refreshFailed', { message: commit.error?.message ?? '' })} />
      <div className={`${hairline('bottom')} ${layout.gutter} ${styles.message}`}>
        <p className={`${text.body1} ${text.bold} ${text.wrapAnywhere}`}>{commit.data ? commit.data.title || t('review.blame.noMessage') : commit.loading ? t('project.history.loading') : shortSha(sha)}</p>
        {body ? <p className={`${text.body2} ${text.muted} ${text.wrapAnywhere} ${styles.body}`}>{body}</p> : null}
        {commit.data ? <span className={`${text.caption} ${text.muted}`}><span className={text.sha}>{shortSha(sha)}</span> · {commit.data.authorName || t('review.blame.unknownAuthor')} · {formatAbsoluteTime(commit.data.committedAt ?? commit.data.createdAt)}</span> : null}
        {related.data?.length ? <Row className={styles.related} spacing={0.5}>
          <span className={`${text.caption} ${text.muted}`}>{t('review.blame.relatedMrs')}</span>
          {related.data.map((mr) => <TextLink className={place.alignStart} key={`${mr.projectId}:${mr.iid}`} onClick={() => onOpenMergeRequest?.({ iid: mr.iid, projectId: mr.projectId })}>!{mr.iid} {mr.title}</TextLink>)}
        </Row> : null}
        {openError ? <Alert tone="warning">{t('project.branches.openFailed', { message: openError })}</Alert> : null}
      </div>
      <div className={`${layout.gutter} ${styles.changes}`}>
        {diffs.snapshot?.completeness === 'truncated' ? <Alert tone="warning">{t('review.changes.truncated')}</Alert> : null}
        {diffs.error && !diffs.data ? <Alert tone="error">{t('review.changes.diffError', { message: diffs.error.message })}</Alert> : null}
        {diffs.loading && (!diffs.data || selectionPending) ? <LoadingSkeleton label={t('review.changes.loading')} variant="changes" /> : null}
        {!diffs.loading && diffs.data && !diffList.length ? <p className={`${text.body2} ${text.muted}`} role="status">{t('project.history.noChanges')}</p> : null}
        {diffList.length && !selectionPending ? <DiffViewer allowComments={false} diffs={diffList} fileContent={file.data?.content} fileLoading={file.loading} fileSource={fileSource} key={sha} revision={sha} showMissingSelection onComment={noComment} onSelectFile={setSelectedFile} onViewChange={setView} selectedFile={selectedFile} selectedPosition={undefined} view={view} /> : null}
        {file.error ? <Alert tone="error">{t('review.changes.fileError', { message: file.error.message })}</Alert> : null}
      </div>
    </div>
  </div>
}
