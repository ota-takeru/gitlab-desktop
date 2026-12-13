import CommitRoundedIcon from '../../ui/icons/CommitRounded'
import HistoryRoundedIcon from '../../ui/icons/HistoryRounded'
import KeyboardReturnRoundedIcon from '../../ui/icons/KeyboardReturnRounded'
import RefreshRoundedIcon from '../../ui/icons/RefreshRounded'
import { Button } from '../../ui/Button'
import { ButtonLink } from '../../ui/ButtonLink'
import { IconButton } from '../../ui/IconButton'
import { Input } from '../../ui/Input'
import { Tooltip } from '../../ui/Tooltip'
import { lazy, Suspense, useMemo, useRef, useState, type ReactNode } from 'react'

import { hairline } from '../../ui/lines'
import { delayedReveal, paneResults } from '../../ui/pane'
import place from '../../ui/place.module.css'
import { ListRow } from '../../components/ListRow'
import { useListRows } from '../../components/listRows'
import { PaneEmpty, PaneHeader, PaneStatus } from '../../components/Pane'
import { Pager } from '../../components/Pager'
import { RelativeTime } from '../../components/RelativeTime'
import { Row } from '../../components/Row'
import { currentLocale } from '../../i18n/i18n'
import { useT } from '../../i18n/useT'
import { formatFetchedAt, shortSha } from '../../lib/format'
import type { BranchesQuery, Commit, RepositoryCommitsQuery } from '../../types/gitlab'
import { useConnection } from '../connections/connectionContext'
import type { MrRef } from '../shared/personalWorkspace'
import { useFocusSearchShortcut } from '../shared/useFocusSearchShortcut'
import { useGitLabQuery } from '../shared/useGitLabQuery'
import { BranchSelect } from './BranchSelect'
import styles from './CommitHistory.module.css'
import layout from './layout.module.css'
import { ProjectFetchAlerts } from './ProjectFetchAlerts'
import text from './text.module.css'

export interface HistoryLocation {
  /** The branch shown; without it, the default branch. */
  ref?: string
  /** The folder or file the commits are limited to. */
  path?: string
  /** The commit opened over the list. */
  sha?: string
}

/** The time a commit is listed by; older cached records have only the creation time. */
function commitTime(commit: Commit): string {
  return commit.committedAt ?? commit.createdAt
}

function groupByDay(commits: Commit[]): { label: string; commits: Commit[] }[] {
  const format = new Intl.DateTimeFormat(currentLocale(), { dateStyle: 'medium' })
  const groups: { label: string; commits: Commit[] }[] = []
  for (const commit of commits) {
    const time = new Date(commitTime(commit)).getTime()
    const label = Number.isNaN(time) ? '' : format.format(time)
    if (groups.at(-1)?.label === label) groups.at(-1)?.commits.push(commit)
    else groups.push({ commits: [commit], label })
  }
  return groups
}

/**
 * How a project's code changed: its commits by day, for a branch and optionally
 * a path. A commit opens at the pane's full width, with the list kept underneath
 * so returning shows it as it was left.
 */
// The commit's diff view is heavy and the overview shares this module's rows, so the view loads on demand.
const CommitDetail = lazy(() => import('./CommitDetail').then(({ CommitDetail }) => ({ default: CommitDetail })))

export function CommitHistory({ location, navigation, onNavigate, onOpenMergeRequest, projectId, projectName, projectUrl }: { location: HistoryLocation; navigation?: ReactNode; onNavigate: (next: HistoryLocation) => void; onOpenMergeRequest?: (ref: MrRef) => void; projectId: string; projectName: string; projectUrl?: string }) {
  const listRows = useListRows<HTMLDivElement>()
  const { session } = useConnection()
  const t = useT()
  const { path, ref, sha } = location
  const inputRef = useRef<HTMLInputElement>(null)
  // A different branch or path starts at its first page.
  const listKey = `${ref ?? ''}\n${path ?? ''}`
  const [paging, setPaging] = useState({ listKey, page: 1 })
  const page = paging.listKey === listKey ? paging.page : 1
  const query = useMemo<RepositoryCommitsQuery>(() => ({ kind: 'repositoryCommits', page, projectId, ...(ref ? { ref } : {}), ...(path ? { path } : {}) }), [page, path, projectId, ref])
  const result = useGitLabQuery(session?.id ?? null, session ? query : null, { keepPrevious: true })
  const branchesQuery = useMemo<BranchesQuery>(() => ({ kind: 'branches', page: 1, projectId, search: '' }), [projectId])
  const branches = useGitLabQuery(session?.id ?? null, session ? branchesQuery : null)

  useFocusSearchShortcut(inputRef)

  if (!session) {
    return <PaneEmpty description={t('project.connect.history')} title={t('project.connect.title')}><ButtonLink href="#client/settings" kind="primary">{t('project.connect.openSettings')}</ButtonLink></PaneEmpty>
  }

  const commits = result.data ?? []
  const shownIndex = sha ? commits.findIndex((commit) => commit.id === sha) : -1
  const freshness = result.stale ? ` · ${t('project.status.saved', { time: formatFetchedAt(result.snapshot?.fetchedAt) })}` : result.refreshing ? ` · ${t('project.status.refreshing')}` : ''
  const hasPages = page > 1 || result.snapshot?.nextPage != null

  return <section className={layout.screen}>
    {sha ? <Suspense fallback={<p className={`${text.body2} ${text.muted} ${delayedReveal} ${styles.loading}`} role="status">{t('app.loading')}</p>}><CommitDetail
      navigation={navigation}
      newer={shownIndex > 0 ? commits[shownIndex - 1].id : undefined}
      older={shownIndex >= 0 ? commits[shownIndex + 1]?.id : undefined}
      onBack={() => onNavigate({ path, ref })}
      onOpenMergeRequest={onOpenMergeRequest}
      onSelect={(next) => onNavigate({ path, ref, sha: next })}
      projectId={projectId}
      projectName={projectName}
      projectUrl={projectUrl}
      sessionId={session.id}
      sha={sha}
    /></Suspense> : null}
    <div className={sha ? styles.hidden : layout.screen}>
      <PaneHeader
        actions={<Tooltip content={t('project.refresh')}><span><IconButton label={t('project.refresh')} disabled={result.loading || result.refreshing} onClick={result.refresh}><RefreshRoundedIcon /></IconButton></span></Tooltip>}
        navigation={navigation}
        title={t('project.history.title', { project: projectName })}
      >
        <Row className={place.shrinkable} gap={8}>
          <BranchSelect branches={branches.data} onChange={(next) => onNavigate({ path, ...(next ? { ref: next } : {}) })} value={ref} />
          {/* Remounted with the applied path, so following a link shows that path in the box. */}
          <PathFilter inputRef={inputRef} key={path ?? ''} onApply={(next) => onNavigate({ ref, ...(next ? { path: next } : {}) })} path={path} />
        </Row>
      </PaneHeader>
      <PaneStatus announcement={result.data && !result.previous ? t('project.history.announcement', { count: commits.length, page }) : null}>{result.data && !result.previous ? <>{t('project.status.fetched', { count: commits.length })}{hasPages ? ` · ${t('project.status.page', { page })}` : ''}{freshness}</> : result.loading || result.previous ? t('project.history.loading') : null}</PaneStatus>
      <div aria-busy={result.previous} className={paneResults(result.previous)}>
        <ProjectFetchAlerts error={result.error} failed={result.error?.message ?? ''} hasData={Boolean(result.data)} onRetry={result.refresh} refreshFailed={t('project.status.refreshFailed', { message: result.error?.message ?? '' })} />
        {result.data && commits.length === 0 ? <PaneEmpty description={path ? t('project.history.noMatch.description', { path }) : t('project.history.empty.description')} icon={<HistoryRoundedIcon fontSize="inherit" />} title={path ? t('project.history.noMatch.title') : t('project.history.empty.title')}>{path ? <Button onClick={() => onNavigate({ ref })} kind="secondary">{t('project.history.clearPath')}</Button> : null}</PaneEmpty> : null}
        {commits.length ? <div aria-label={t('project.history.label')} {...listRows} role="group">
          {groupByDay(commits).map((group) => <section aria-label={group.label} key={group.commits[0].id}>
            <div className={`${text.caption} ${text.muted} ${hairline('bottom', { position: false })} ${layout.gutter} ${styles.day}`}>{group.label}</div>
            <ul className={layout.list}>
              {group.commits.map((commit) => <CommitRow commit={commit} key={commit.id} onOpen={() => onNavigate({ path, ref, sha: commit.id })} />)}
            </ul>
          </section>)}
        </div> : null}
      </div>
      {result.data && hasPages ? <div className={`${hairline('top')} ${layout.pager}`}><Pager disabled={result.refreshing} hasNext={result.snapshot?.nextPage != null} hasPrevious={page > 1} onNext={() => setPaging({ listKey, page: result.snapshot?.nextPage ?? page + 1 })} onPrevious={() => setPaging({ listKey, page: Math.max(1, page - 1) })} page={page} /></div> : null}
    </div>
  </section>
}

function PathFilter({ inputRef, onApply, path }: { inputRef: React.RefObject<HTMLInputElement | null>; onApply: (path: string) => void; path?: string }) {
  const t = useT()
  const [draft, setDraft] = useState(path ?? '')
  return <form className={styles.pathFilter} onSubmit={(event) => { event.preventDefault(); onApply(draft.trim().replace(/^\/+|\/+$/gu, '')) }}>
    <Input fill ref={inputRef} onChange={(event) => setDraft(event.target.value)} placeholder={t('project.history.pathPlaceholder')} aria-label={t('project.history.pathLabel')} trailing={<IconButton label={t('project.search.submit')} edge="end" type="submit" tooltip={t('project.search.submitTooltip')}><KeyboardReturnRoundedIcon /></IconButton>} value={draft} />
  </form>
}

export function CommitRow({ commit, onOpen }: { commit: Commit; onOpen: () => void }) {
  const t = useT()
  return <ListRow leading={<CommitRoundedIcon className={layout.rowIcon} />} onOpen={onOpen}>
    <Row className={place.shrinkable} gap={8}>
      <Tooltip delay="slow" content={commit.title}><p className={`${text.body2} ${text.bold} ${text.truncate} ${place.shrinkable}`}>{commit.title || t('review.blame.noMessage')}</p></Tooltip>
      <RelativeTime value={commitTime(commit)} />
    </Row>
    <div className={`${text.caption} ${text.muted} ${text.truncate}`}><span className={text.sha}>{shortSha(commit.id)}</span> · {commit.authorName || t('review.blame.unknownAuthor')}</div>
  </ListRow>
}
