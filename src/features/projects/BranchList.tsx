import { Freshness } from '../../components/ReadView'
import { usePagedRead } from '../shared/usePagedRead'
import AltRouteRoundedIcon from '../../ui/icons/AltRouteRounded'
import CallMergeRoundedIcon from '../../ui/icons/CallMergeRounded'
import HistoryRoundedIcon from '../../ui/icons/HistoryRounded'
import HomeRoundedIcon from '../../ui/icons/HomeRounded'
import KeyboardReturnRoundedIcon from '../../ui/icons/KeyboardReturnRounded'
import LaunchRoundedIcon from '../../ui/icons/LaunchRounded'
import LockRoundedIcon from '../../ui/icons/LockRounded'
import RefreshRoundedIcon from '../../ui/icons/RefreshRounded'
import SearchRoundedIcon from '../../ui/icons/SearchRounded'
import { Alert } from '../../ui/Alert'
import { Button } from '../../ui/Button'
import { ButtonLink } from '../../ui/ButtonLink'
import { IconButton } from '../../ui/IconButton'
import { Input } from '../../ui/Input'
import { Tooltip } from '../../ui/Tooltip'
import { useMemo, useRef, useState, type ReactNode } from 'react'

import { Surface } from '../../ui/Surface'
import { paneResults } from '../../components/paneMotion'
import { ListRow } from '../../components/ListRow'
import { RovingRows } from '../../app/commands/RovingRows'
import { Screen, TopBar } from '../../app/shell/Screen'
import { Scroll } from '../../ui/Scroll'
import { PaneEmpty, PaneHeader, PaneStatus } from '../../components/Pane'
import { Pager } from '../../components/Pager'
import { RelativeTime } from '../../components/RelativeTime'
import { StateIcon } from '../../components/StateIcon'
import { useT } from '../../i18n/useT'
import { normalizeGitLabError, openGitLabUrl } from '../../lib/gitlab'
import type { BranchesQuery, GitLabBranch } from '../../types/gitlab'
import { useConnection } from '../connections/connectionContext'
import { ProjectRead } from './ProjectRead'
import { useSearchTarget } from '../../app/router/focus'
import { useGitLabQuery } from '../shared/useGitLabQuery'
import { useBranchConditions } from './useListConditions'
import { Row } from '../../ui/Row'
import layout from './layout.module.css'
import { Code, ItemTitle, Meta } from '../../ui/Text'

/**
 * Branches of one project, recently updated first. A row shows the MRs whose
 * source is that branch; its history and opening it on GitLab are row actions.
 */
export function BranchList({ navigation, onShowHistory, onShowMergeRequests, projectId, projectName }: { navigation?: ReactNode; onShowHistory?: (branch: string) => void; onShowMergeRequests: (branch: string) => void; projectId: string; projectName: string }) {
  const { session } = useConnection()
  const t = useT()
  const searchInputRef = useRef<HTMLInputElement>(null)
  // Kept per project for the session, so returning from a branch's MRs shows the list as it was left.
  const [conditions, setConditions] = useBranchConditions(projectId)
  const { search, searchInput } = conditions
  const [page, setPage] = usePagedRead('', { page: conditions.page, change: next => setConditions({ page: next }) })
  const [openError, setOpenError] = useState<string | null>(null)
  const query = useMemo<BranchesQuery>(() => ({ kind: 'branches', page, projectId, search }), [page, projectId, search])
  const result = useGitLabQuery(session?.id ?? null, session ? query : null, { keepPrevious: true })

  useSearchTarget(searchInputRef)

  const openInGitLab = async (url: string) => {
    if (!session) return
    try {
      await openGitLabUrl(session.id, url)
      setOpenError(null)
    } catch (error) {
      setOpenError(normalizeGitLabError(error).message)
    }
  }

  if (!session) {
    return <Screen header={<TopBar />}><PaneEmpty description={t('project.connect.branches')} title={t('project.connect.title')}><ButtonLink href="#client/settings" kind="primary">{t('project.connect.openSettings')}</ButtonLink></PaneEmpty></Screen>
  }

  const clearSearch = () => setConditions({ page: 1, search: '', searchInput: '' })
  return (
    <Screen as="section" scroll={false} header={<>
      <PaneHeader
        actions={<Tooltip content={t('project.refresh')}><span><IconButton label={t('project.refresh')} disabled={result.loading || result.refreshing} onClick={result.refresh}><RefreshRoundedIcon /></IconButton></span></Tooltip>}
        navigation={navigation}
        subtitle={t('project.branches.subtitle')}
        title={t('project.branches.title', { project: projectName })}
      >
        <form onSubmit={(event) => { event.preventDefault(); setConditions({ page: 1, search: searchInput.trim() }) }}>
          <Input fill ref={searchInputRef} onChange={(event) => setConditions({ searchInput: event.target.value })} placeholder={t('project.branches.searchPlaceholder')} aria-label={t('project.branches.searchLabel')} leading={<SearchRoundedIcon className={layout.searchIcon} />} trailing={<IconButton label={t('project.search.submit')} type="submit" tooltip={t('project.search.submitTooltip')}><KeyboardReturnRoundedIcon /></IconButton>} value={searchInput} />
        </form>
      </PaneHeader>
      <PaneStatus announcement={<>{result.data && !result.previous ? t('project.branches.announcement', { count: result.data.length, page }) : null}<Freshness state={result} prefix=" · " /></>}>{result.data && !result.previous ? <>{t('project.status.fetched', { count: result.data.length })}{page > 1 || result.snapshot?.nextPage != null ? ` · ${t('project.status.page', { page })}` : ''}<Freshness state={result} prefix=" · " /></> : result.loading || result.previous ? t('project.branches.loading') : null}</PaneStatus>
    </>} footer={result.data && (page > 1 || result.snapshot?.nextPage != null) ? <Surface divider="top" className={layout.pager}><Pager disabled={result.refreshing} hasNext={result.snapshot?.nextPage != null} hasPrevious={page > 1} onNext={() => setPage(result.snapshot!.nextPage!)} onPrevious={() => setConditions({ page: Math.max(1, page - 1) })} page={page} /></Surface> : null}>
      <Scroll aria-busy={result.previous} className={paneResults(result.previous)}>
        <ProjectRead state={result} refreshFailed={t('project.status.refreshFailed', { message: result.error?.message ?? '' })}>
          {openError ? <Alert onClose={() => setOpenError(null)} tone="error" className={layout.paneAlert}>{t('project.branches.openFailed', { message: openError })}</Alert> : null}
          {result.data && result.data.length === 0 ? <PaneEmpty description={search ? t('project.branches.appliedSearch', { search }) : t('project.branches.empty.description')} icon={<AltRouteRoundedIcon fontSize="inherit" />} title={search ? t('project.branches.noMatch.title') : t('project.branches.empty.title')}>{search ? <Button onClick={clearSearch} kind="secondary">{t('project.branches.clearSearch')}</Button> : null}</PaneEmpty> : null}
          {result.data?.length ? <RovingRows aria-label={t('project.branches.label')} className={layout.list}>{result.data.map((branch) => <BranchRow branch={branch} key={branch.name} onOpenInGitLab={openInGitLab} onShowHistory={onShowHistory} onShowMergeRequests={onShowMergeRequests} />)}</RovingRows> : null}
        </ProjectRead>
      </Scroll>
    </Screen>
  )
}

function BranchRow({ branch, onOpenInGitLab, onShowHistory, onShowMergeRequests }: { branch: GitLabBranch; onOpenInGitLab: (url: string) => Promise<void>; onShowHistory?: (branch: string) => void; onShowMergeRequests: (branch: string) => void }) {
  const t = useT()
  const actions = <>
    {onShowHistory ? <IconButton label={t('project.branches.showHistoryNamed', { branch: branch.name })} onClick={() => onShowHistory(branch.name)} tooltip={t('project.branches.showHistory')}><HistoryRoundedIcon /></IconButton> : null}
    {branch.webUrl ? <IconButton label={t('project.branches.openNamedInGitLab', { branch: branch.name })} onClick={() => void onOpenInGitLab(branch.webUrl)} tooltip={t('project.branches.openInGitLab')}><LaunchRoundedIcon /></IconButton> : null}
  </>
  return <ListRow actions={actions} ariaLabel={t('project.branches.showMergeRequests', { branch: branch.name })} leading={<AltRouteRoundedIcon className={layout.rowIcon} />} onOpen={() => onShowMergeRequests(branch.name)}>
    <Row className={layout.shrinkable} gap={8}>
      {/* The name takes only its own width, so its marks and time follow it instead of the row's far edge. */}
      <Tooltip delay="slow" content={branch.name}><ItemTitle className={layout.shrinkable} mono size="sm" truncate>{branch.name}</ItemTitle></Tooltip>
      {branch.default ? <StateIcon icon={<HomeRoundedIcon fontSize="inherit" />} label={t('project.branches.default')} tone="info" /> : null}
      {branch.protected ? <StateIcon icon={<LockRoundedIcon fontSize="inherit" />} label={t('project.branches.protected')} tone="warning" /> : null}
      {branch.merged ? <StateIcon icon={<CallMergeRoundedIcon fontSize="inherit" />} label={t('project.branches.merged')} tone="secondary" /> : null}
      {branch.commit?.committedDate ? <RelativeTime value={branch.commit.committedDate} /> : null}
    </Row>
    {branch.commit ? <Meta as="div" title={`${branch.commit.shortId} ${branch.commit.title}${branch.commit.authorName ? ` · ${branch.commit.authorName}` : ''}`} truncate>
      <Code className={layout.sha}>{branch.commit.shortId}</Code> {branch.commit.title}{branch.commit.authorName ? ` · ${branch.commit.authorName}` : ''}
    </Meta> : null}
  </ListRow>
}
