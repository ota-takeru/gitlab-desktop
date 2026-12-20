import { ReadView } from '../../components/ReadView'
import { Alert } from '../../ui/Alert'
import { Button } from '../../ui/Button'
import { useMemo, type ReactNode } from 'react'

import { Surface } from '../../ui/Surface'
import { ListRow } from '../../components/ListRow'
import { RovingRows } from '../../app/commands/RovingRows'
import { MergeRequestStateIcon } from '../../components/MergeRequestStateIcon'
import { Screen } from '../../app/shell/Screen'
import { Scroll } from '../../ui/Scroll'
import { PaneHeader } from '../../components/Pane'
import { RelativeTime } from '../../components/RelativeTime'
import { Bar, Row } from '../../ui/Row'
import { useT } from '../../i18n/useT'
import { parseGitLabPageUrl } from '../../lib/gitlabPageUrl'
import type { MergeRequestsQuery, ProjectLookupQuery, RepositoryCommitsQuery } from '../../types/gitlab'
import type { MrRef } from '../shared/personalWorkspace'
import { useGitLabQuery } from '../shared/useGitLabQuery'
import { CommitRow } from './CommitHistory'
import layout from './layout.module.css'
import styles from './ProjectOverview.module.css'
import { Hint, ItemTitle, Meta, StatusText } from '../../ui/Text'
import { ProjectReadmePreview } from './ProjectReadmePreview'

/** How many rows each list beside the README shows; the tabs have the rest. */
const PANEL_ROWS = 5

/**
 * What a project is and what is happening in it: the README in full, with the
 * latest commits and open MRs beside it (above it when narrow), each leading to its tab.
 */
export function ProjectOverview({ instanceUrl, navigation, onOpenCommit, onOpenMergeRequest, onShowHistory, onShowMergeRequests, projectId, projectName, projectUrl, sessionId }: {
  instanceUrl: string
  navigation?: ReactNode
  onOpenCommit?: (sha: string) => void
  onOpenMergeRequest?: (ref: MrRef) => void
  onShowHistory?: () => void
  onShowMergeRequests?: () => void
  projectId: string
  projectName: string
  projectUrl?: string
  sessionId: string
}) {
  const t = useT()
  const projectPage = projectUrl ? parseGitLabPageUrl(projectUrl, instanceUrl) : null
  const projectQuery: ProjectLookupQuery | null = projectPage ? { kind: 'project', path: projectPage.path } : null
  const project = useGitLabQuery(sessionId, projectQuery)
  const commitsQuery = useMemo<RepositoryCommitsQuery>(() => ({ kind: 'repositoryCommits', page: 1, projectId }), [projectId])
  const commits = useGitLabQuery(sessionId, commitsQuery)
  const mergeRequestsQuery = useMemo<MergeRequestsQuery>(() => ({ kind: 'mrs', orderBy: 'updated_at', page: 1, projectId, search: '', sort: 'desc', state: 'opened' }), [projectId])
  const mergeRequests = useGitLabQuery(sessionId, mergeRequestsQuery)
  const description = project.data?.description

  return <Screen as="section" scroll={false} header={
    <PaneHeader navigation={navigation} title={t('project.overview.title', { project: projectName })}>
      {description ? <Hint size="md" wrap="anywhere">{description}</Hint> : null}
    </PaneHeader>
  }>
    <Scroll className={styles.scroll}>
      <div className={styles.columns}>
        <div className={styles.panels}>
          <OverviewPanel actionLabel={t('project.overview.showAll')} empty={t('project.overview.noCommits')} error={commits.error} hasData={Boolean(commits.data)} isEmpty={!commits.data?.length} loading={commits.loading} onAction={onShowHistory} title={t('project.overview.recentCommits')}>
            {commits.data?.slice(0, PANEL_ROWS).map((commit) => <CommitRow commit={commit} key={commit.id} onOpen={() => onOpenCommit?.(commit.id)} />)}
          </OverviewPanel>
          <OverviewPanel actionLabel={t('project.overview.showAll')} empty={t('project.overview.noMergeRequests')} error={mergeRequests.error} hasData={Boolean(mergeRequests.data)} isEmpty={!mergeRequests.data?.length} loading={mergeRequests.loading} onAction={onShowMergeRequests} title={t('project.overview.openMergeRequests')}>
            {mergeRequests.data?.slice(0, PANEL_ROWS).map((mergeRequest) => <ListRow key={mergeRequest.iid} leading={<MergeRequestStateIcon state={mergeRequest.state} />} onOpen={() => onOpenMergeRequest?.({ iid: mergeRequest.iid, projectId: mergeRequest.projectId })}>
              <ItemTitle size="sm" title={mergeRequest.title} truncate>{mergeRequest.title}</ItemTitle>
              <Row className={layout.shrinkable} gap={8}>
                <Meta className={layout.shrinkable} truncate>!{mergeRequest.iid} · {mergeRequest.author.name}</Meta>
                <RelativeTime value={mergeRequest.updatedAt} />
              </Row>
            </ListRow>)}
          </OverviewPanel>
        </div>
        <div className={styles.readme}>
          <ProjectReadmePreview instanceUrl={instanceUrl} project={{ id: projectId, name: projectName, ...(projectUrl ? { webUrl: projectUrl } : {}) }} sessionId={sessionId} />
        </div>
      </div>
    </Scroll>
  </Screen>
}

function OverviewPanel({ actionLabel, children, empty, error, hasData, isEmpty, loading, onAction, title }: { actionLabel: string; children: ReactNode; empty: string; error: Error | null; hasData: boolean; isEmpty: boolean; loading: boolean; onAction?: () => void; title: string }) {
  const t = useT()
  return <Surface renderAs="section" outline="panel" aria-label={title} className={styles.panel}>
    <Surface renderAs={Bar} divider="bottom" className={styles.panelHeader} gap={8}>
      <ItemTitle as="h2" className={styles.panelTitle} size="sm">{title}</ItemTitle>
      {onAction ? <Button onClick={onAction} size="sm">{actionLabel}</Button> : null}
    </Surface>
    <ReadView state={{ data: hasData ? children : null, error }}
      loading={loading ? <StatusText as="div" className={styles.panelNote} size="sm">{t('project.readme.loading')}</StatusText> : null}
      failed={error => <Alert tone="warning" className={layout.insetAlert}>{t('project.overview.failed', { message: error.message })}</Alert>}
      warning={error => <Alert tone="warning" className={layout.insetAlert}>{t('project.overview.failed', { message: error.message })}</Alert>}
      isEmpty={() => isEmpty} empty={<StatusText as="div" className={styles.panelNote} size="sm">{empty}</StatusText>}>
      {() => <RovingRows className={layout.list}>{children}</RovingRows>}
    </ReadView>
  </Surface>
}
