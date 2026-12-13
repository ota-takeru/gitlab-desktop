import { Alert } from '../../ui/Alert'
import alertPlace from '../../ui/alertPlace.module.css'
import { Button } from '../../ui/Button'
import { useMemo, type ReactNode } from 'react'

import { hairline, panelFrame } from '../../ui/lines'
import place from '../../ui/place.module.css'
import { ListRow } from '../../components/ListRow'
import { useListRows } from '../../components/listRows'
import { MergeRequestStateIcon } from '../../components/MergeRequestStateIcon'
import { PaneHeader } from '../../components/Pane'
import { RelativeTime } from '../../components/RelativeTime'
import { Bar, Row } from '../../components/Row'
import { useT } from '../../i18n/useT'
import { parseGitLabPageUrl } from '../../lib/gitlabPageUrl'
import type { MergeRequestsQuery, ProjectLookupQuery, RepositoryCommitsQuery } from '../../types/gitlab'
import type { MrRef } from '../shared/personalWorkspace'
import { useGitLabQuery } from '../shared/useGitLabQuery'
import { CommitRow } from './CommitHistory'
import layout from './layout.module.css'
import styles from './ProjectOverview.module.css'
import text from './text.module.css'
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

  return <section className={layout.screen}>
    <PaneHeader navigation={navigation} title={t('project.overview.title', { project: projectName })}>
      {description ? <p className={`${text.body2} ${text.muted} ${text.wrapAnywhere}`}>{description}</p> : null}
    </PaneHeader>
    <div className={styles.scroll}>
      <div className={styles.columns}>
        <div className={styles.panels}>
          <OverviewPanel actionLabel={t('project.overview.showAll')} empty={t('project.overview.noCommits')} error={commits.error} hasData={Boolean(commits.data)} isEmpty={!commits.data?.length} loading={commits.loading} onAction={onShowHistory} title={t('project.overview.recentCommits')}>
            {commits.data?.slice(0, PANEL_ROWS).map((commit) => <CommitRow commit={commit} key={commit.id} onOpen={() => onOpenCommit?.(commit.id)} />)}
          </OverviewPanel>
          <OverviewPanel actionLabel={t('project.overview.showAll')} empty={t('project.overview.noMergeRequests')} error={mergeRequests.error} hasData={Boolean(mergeRequests.data)} isEmpty={!mergeRequests.data?.length} loading={mergeRequests.loading} onAction={onShowMergeRequests} title={t('project.overview.openMergeRequests')}>
            {mergeRequests.data?.slice(0, PANEL_ROWS).map((mergeRequest) => <ListRow key={mergeRequest.iid} leading={<MergeRequestStateIcon state={mergeRequest.state} />} onOpen={() => onOpenMergeRequest?.({ iid: mergeRequest.iid, projectId: mergeRequest.projectId })}>
              <p className={`${text.body2} ${text.bold} ${text.truncate}`} title={mergeRequest.title}>{mergeRequest.title}</p>
              <Row className={place.shrinkable} gap={8}>
                <span className={`${text.caption} ${text.muted} ${text.truncate} ${place.shrinkable}`}>!{mergeRequest.iid} · {mergeRequest.author.name}</span>
                <RelativeTime value={mergeRequest.updatedAt} />
              </Row>
            </ListRow>)}
          </OverviewPanel>
        </div>
        <div className={styles.readme}>
          <ProjectReadmePreview instanceUrl={instanceUrl} project={{ id: projectId, name: projectName, ...(projectUrl ? { webUrl: projectUrl } : {}) }} sessionId={sessionId} />
        </div>
      </div>
    </div>
  </section>
}

function OverviewPanel({ actionLabel, children, empty, error, hasData, isEmpty, loading, onAction, title }: { actionLabel: string; children: ReactNode; empty: string; error: Error | null; hasData: boolean; isEmpty: boolean; loading: boolean; onAction?: () => void; title: string }) {
  const listRows = useListRows<HTMLUListElement>()
  const t = useT()
  return <section aria-label={title} className={`${panelFrame()} ${styles.panel}`}>
    <Bar className={`${hairline('bottom')} ${styles.panelHeader}`} gap={8}>
      <h2 className={`${text.body2} ${text.bold} ${styles.panelTitle}`}>{title}</h2>
      {onAction ? <Button onClick={onAction} compact>{actionLabel}</Button> : null}
    </Bar>
    {loading && !hasData ? <div className={`${text.caption} ${text.muted} ${styles.panelNote}`}>{t('project.readme.loading')}</div> : null}
    {error ? <Alert tone="warning" className={alertPlace.margin8}>{t('project.overview.failed', { message: error.message })}</Alert> : null}
    {hasData && isEmpty ? <div className={`${text.caption} ${text.muted} ${styles.panelNote}`}>{empty}</div> : null}
    {hasData && !isEmpty ? <ul className={layout.list} {...listRows}>{children}</ul> : null}
  </section>
}
