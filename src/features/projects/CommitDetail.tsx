import { ReadView } from '../../components/ReadView'
import ArrowBackRoundedIcon from '../../ui/icons/ArrowBackRounded'
import KeyboardArrowLeftRoundedIcon from '../../ui/icons/KeyboardArrowLeftRounded'
import KeyboardArrowRightRoundedIcon from '../../ui/icons/KeyboardArrowRightRounded'
import LaunchRoundedIcon from '../../ui/icons/LaunchRounded'
import RefreshRoundedIcon from '../../ui/icons/RefreshRounded'
import { Alert } from '../../ui/Alert'
import { Button } from '../../ui/Button'
import { TextLink } from '../../ui/TextLink'
import { IconButton } from '../../ui/IconButton'
import { Tooltip } from '../../ui/Tooltip'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'

import { Surface } from '../../ui/Surface'
import { paneResults } from '../../components/paneMotion'
import { Screen } from '../../app/shell/Screen'
import { useEntryView } from '../../app/router/navigation'
import { useMaximize } from '../../app/shell/useMaximize'
import { Scroll } from '../../ui/Scroll'
import { PaneHeader } from '../../components/Pane'
import { Bar, Row } from '../../ui/Row'
import { isMediaPath } from '../../lib/renderedFiles'
import { useT } from '../../i18n/useT'
import { useCommands, useDismiss } from '../../app/commands/useCommands'
import { formatAbsoluteTime, shortSha } from '../../lib/format'
import { commitUrl, normalizeGitLabError, openGitLabUrl } from '../../lib/gitlab'
import type { CommitDiffQuery, CommitMergeRequestsQuery, FileQuery, RepositoryCommitQuery } from '../../types/gitlab'
import { useShownFile } from '../mergeRequests/diffFileOrder'
import { DiffViewer } from '../mergeRequests/DiffViewer'
import { LoadingSkeleton } from '../../components/LoadingPanel'
import { useAllDiffPages } from '../mergeRequests/useAllDiffPages'
import type { MrRef } from '../shared/personalWorkspace'
import { useGitLabQuery } from '../shared/useGitLabQuery'
import styles from './CommitDetail.module.css'
import layout from './layout.module.css'
import { ProjectRead } from './ProjectRead'
import { Body, Code, ItemTitle, Meta, StatusText } from '../../ui/Text'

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
  const { maximized } = useMaximize()
  const [selectedFile, setSelectedFile] = useState<string | null>(null)
  const [view, setView] = useState<'diff' | 'file'>('diff')
  const [openError, setOpenError] = useState<string | null>(null)
  const rootRef = useRef<HTMLDivElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const diffList = diffs.data ?? []
  // A file chosen in another commit is not replaced by the first file while later pages are read;
  // once every page is in and it is not there, the viewer says so.
  const shownFile = useShownFile(diffList, selectedFile, sha)
  // Back goes to the file shown before, and leaves the commit only from the first one.
  useEntryView<{ file: string | null; shown: string | null }>({
    here: ({ mr, place }) => !mr && place.kind === 'project' && place.projectId === projectId && place.conditions.sha === sha,
    isStep: (before, now) => now.file !== before.file && now.file !== before.shown,
    restore: ({ file }) => setSelectedFile(file),
    view: { file: selectedFile, shown: shownFile },
  })
  const selectedDiff = diffList.find((diff) => (diff.newPath || diff.oldPath) === shownFile)
  const selectionPending = diffs.loading && selectedFile !== null && !selectedDiff && diffList.length > 0
  const fileQuery: FileQuery | null = view === 'file' && selectedDiff && !selectedDiff.deletedFile && !isMediaPath(selectedDiff.newPath || selectedDiff.oldPath) ? { kind: 'file', path: selectedDiff.newPath || selectedDiff.oldPath, projectId, sha } : null
  const file = useGitLabQuery(sessionId, fileQuery)
  const beforeSha = commit.data?.parentIds?.[0]
  const fileSource = { projectId, sessionId, sha, ...(beforeSha ? { beforeSha } : {}), ...(projectUrl ? { projectUrl } : {}) }
  // The message's first line is the title; the rest is shown as it was written.
  const body = commit.data?.message?.split('\n').slice(1).join('\n').trim()

  // The keys work from the moment it opens, and moving to a neighbour starts at its top.
  useEffect(() => {
    rootRef.current?.focus({ preventScroll: true })
    scrollRef.current?.scrollTo?.({ top: 0 })
  }, [sha])

  useDismiss(onBack, { when: !maximized })
  useCommands(rootRef, [{ id: 'nextPrevious', run: event => {
    const sha = event.key === 'j' ? older : newer
    if (sha) onSelect(sha)
  } }])
  const openInGitLab = () => {
    if (!projectUrl) return
    setOpenError(null)
    void openGitLabUrl(sessionId, commitUrl(projectUrl, sha)).catch((error: unknown) => setOpenError(normalizeGitLabError(error).message))
  }
  const refresh = () => { commit.refresh(); diffs.refresh(); related.refresh() }

  return <Screen className={styles.root} scroll={false} ref={rootRef} tabIndex={-1} hideHeaderOnMaximize header={
    <PaneHeader
      actions={<>
        {projectUrl ? <IconButton label={t('project.history.openInGitLab')} onClick={openInGitLab} tooltip><LaunchRoundedIcon /></IconButton> : null}
        <Tooltip content={t('project.refresh')}><span><IconButton label={t('project.refresh')} disabled={commit.loading || commit.refreshing} onClick={refresh}><RefreshRoundedIcon /></IconButton></span></Tooltip>
      </>}
      navigation={navigation}
      title={commit.data?.title || t('project.history.title', { project: projectName })}
    >
      <Bar gap={4}>
        <Button onClick={onBack} icon={<ArrowBackRoundedIcon />}>{t('project.history.back')}</Button>
        {newer || older ? <Row className={layout.pushEnd} gap={2}>
          <Tooltip content={t('project.history.newer')}><span><IconButton label={t('project.history.newer')} disabled={!newer} onClick={() => { if (newer) onSelect(newer) }}><KeyboardArrowLeftRoundedIcon /></IconButton></span></Tooltip>
          <Tooltip content={t('project.history.older')}><span><IconButton label={t('project.history.older')} disabled={!older} onClick={() => { if (older) onSelect(older) }}><KeyboardArrowRightRoundedIcon /></IconButton></span></Tooltip>
        </Row> : null}
      </Bar>
    </PaneHeader>
  }>
    <Scroll className={paneResults(false)} ref={scrollRef}>
      <div hidden={maximized}>
        <ProjectRead state={commit} refreshFailed={t('project.status.refreshFailed', { message: commit.error?.message ?? '' })} />
        <Surface divider="bottom" className={`${layout.gutter} ${styles.message}`}>
          <ItemTitle size="lead" wrap="anywhere">{commit.data ? commit.data.title || t('review.blame.noMessage') : commit.loading ? t('project.history.loading') : shortSha(sha)}</ItemTitle>
          {body ? <Body className={styles.body} tone="muted" wrap="anywhere">{body}</Body> : null}
          {commit.data ? <Meta><Code className={layout.sha}>{shortSha(sha)}</Code> · {commit.data.authorName || t('review.blame.unknownAuthor')} · {formatAbsoluteTime(commit.data.committedAt ?? commit.data.createdAt, t.locale)}</Meta> : null}
          {related.data?.length ? <Row className={styles.related} gap={4}>
            <Meta>{t('review.blame.relatedMrs')}</Meta>
            {related.data.map((mr) => <TextLink className={layout.alignStart} key={`${mr.projectId}:${mr.iid}`} onClick={() => onOpenMergeRequest?.({ iid: mr.iid, projectId: mr.projectId })}>!{mr.iid} {mr.title}</TextLink>)}
          </Row> : null}
          {openError ? <Alert tone="warning">{t('project.branches.openFailed', { message: openError })}</Alert> : null}
        </Surface>
      </div>
      <div className={maximized ? styles.maximized : `${layout.gutter} ${styles.changes}`}>
        {diffs.snapshot?.completeness === 'truncated' ? <Alert tone="warning">{t('review.changes.truncated')}</Alert> : null}
        <ReadView state={{ ...diffs, data: selectionPending ? null : diffs.data }}
          failed={error => <Alert tone="danger">{t('review.changes.diffError', { message: error.message })}</Alert>}
          warning={error => <Alert tone="warning">{t('review.changes.diffStale', { message: error.message })}</Alert>}
          loading={<LoadingSkeleton label={t('review.changes.loading')} variant="changes" />} isEmpty={() => !diffList.length} empty={<StatusText role="status">{t('project.history.noChanges')}</StatusText>}>
          {() => <DiffViewer allowComments={false} diffs={diffList} fileContent={file.data?.content} fileLoading={file.loading} fileSource={fileSource} key={sha} revision={sha} showMissingSelection onComment={noComment} onSelectFile={setSelectedFile} onViewChange={setView} selectedFile={shownFile} selectedPosition={undefined} view={view} />}
        </ReadView>
        {file.error ? <Alert tone="danger">{t('review.changes.fileError', { message: file.error.message })}</Alert> : null}
      </div>
    </Scroll>
  </Screen>
}
