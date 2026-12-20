import { Alert } from '../../ui/Alert'
import { Button } from '../../ui/Button'
import { Tab } from '../../ui/Tabs'
import { LocationTabs } from '../../components/LocationTabs'
import { Tooltip } from '../../ui/Tooltip'

import { Screen } from '../../app/shell/Screen'
import { PaneEmpty, PaneHeader, PaneNavigation, PaneStatus } from '../../components/Pane'
import { useT } from '../../i18n/useT'
import { Freshness, ReadView } from '../../components/ReadView'
import type { GitLabUser, MergeRequest, Project } from '../../types/gitlab'
import { useConnection } from '../connections/connectionContext'
import { MergeRequestList } from '../mergeRequests/MergeRequestList'
import { ProjectView } from '../projects/ProjectView'
import { GitLabUserAvatar } from '../shared/GitLabUserAvatar'
import type { MrRef } from '../shared/personalWorkspace'
import { useGitLabQuery } from '../shared/useGitLabQuery'
import { Row } from '../../ui/Row'
import { Meta, PaneTitle } from '../../ui/Text'
import styles from './UserView.module.css'

export type UserTab = 'mrs' | 'projects'

/** The same name-over-tabs header used for a project's lists. */
export function UserNavigation({ onTabChange, sessionId, status, tab, user }: { onTabChange: (tab: UserTab) => void; sessionId?: string; status?: React.ReactNode; tab: UserTab; user: GitLabUser }) {
  const t = useT()
  return <PaneNavigation
    heading={<>
      <GitLabUserAvatar sessionId={sessionId} size={24} user={user} />
      {/* Name and username share one baseline. */}
      <Tooltip content={`${user.name} @${user.username}`}><Row className={styles.name} gap={8}>
        <PaneTitle as="div" className={styles.fullName} truncate>{user.name || user.username}</PaneTitle>
        <Meta as="div" className={styles.username} truncate>@{user.username}{status}</Meta>
      </Row></Tooltip>
    </>}
    tabs={<LocationTabs label={t('user.tabs.label')} onValueChange={(value: UserTab) => onTabChange(value)} value={tab} overflow="scroll">
      <Tab label={t('user.tabs.mergeRequests')} value="mrs" />
      <Tab label={t('user.tabs.projects')} value="projects" />
    </LocationTabs>}
  />
}

export function UserView({ initialParams, onOpenMergeRequest, onOpenProject, onOpenProjectId, onSearchStateChange, onTabChange, recentMrId, selected, username }: {
  initialParams: Record<string, string>
  onOpenMergeRequest: (mergeRequest: MergeRequest) => void
  onOpenProject: (project: Project) => void
  onOpenProjectId: (projectId: string) => void
  onSearchStateChange: (params: Record<string, string>) => void
  onTabChange: (tab: UserTab) => void
  recentMrId: string | null
  selected: MrRef | null
  username: string
}) {
  const { session } = useConnection()
  const t = useT()
  const query = { kind: 'user' as const, username }
  const result = useGitLabQuery(session?.id ?? null, query)
  const user = result.data
  const tab: UserTab = initialParams.userTab === 'projects' ? 'projects' : 'mrs'
  if (!user) return <Screen header={<PaneHeader title={`@${username}`} />}>
    <ReadView state={{ ...result, data: result.snapshot }} loading={result.loading ? <PaneStatus announcement={t('user.loading')}>{t('user.loading')}</PaneStatus> : null} failed={error => <Alert action={<Button tone="neutral" onClick={result.refresh}>{t('user.retry')}</Button>} tone="danger" className={styles.paneAlert}>{error.message}</Alert>}>{() => <PaneEmpty description={t('user.notFound.description')} title={t('user.notFound.title')} />}</ReadView>
  </Screen>
  const navigation = <>
    <UserNavigation onTabChange={onTabChange} sessionId={session?.id} status={<Freshness state={result} prefix=" · " />} tab={tab} user={user} />
    {result.error ? <Alert action={<Button tone="neutral" onClick={result.refresh}>{t('user.retry')}</Button>} tone="warning" className={styles.paneAlert}>{t('user.refreshFailed', { message: result.error.message })}</Alert> : null}
  </>
  return tab === 'projects'
    ? <ProjectView key={user.id} navigation={navigation} onOpenProject={onOpenProject} onOpenProjectId={onOpenProjectId} user={user} />
    : <MergeRequestList author={user} params={initialParams} navigation={navigation} onOpenMergeRequest={onOpenMergeRequest} onSearchStateChange={onSearchStateChange} recentMrId={recentMrId} selected={selected} />
}
