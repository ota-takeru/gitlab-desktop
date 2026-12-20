import { Freshness } from '../../components/ReadView'
import { usePagedRead } from '../shared/usePagedRead'
import iconStyles from '../../ui/icon.module.css'
import StarBorderRoundedIcon from '../../ui/icons/StarBorderRounded'
import StarRoundedIcon from '../../ui/icons/StarRounded'
import Inventory2OutlinedIcon from '../../ui/icons/Inventory2Outlined'
import RefreshRoundedIcon from '../../ui/icons/RefreshRounded'
import SourceOutlinedIcon from '../../ui/icons/SourceOutlined'
import { Button } from '../../ui/Button'
import { ButtonLink } from '../../ui/ButtonLink'
import { Select } from '../../ui/Select'
import { Chip } from '../../ui/Tag'
import { IconButton } from '../../ui/IconButton'
import { Switch } from '../../ui/Switch'
import { Tooltip } from '../../ui/Tooltip'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { MouseEvent, ReactNode } from 'react'

import { ConditionSearchField } from '../../components/ConditionSearchField'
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
import type { translate } from '../../i18n/i18n'
import { useT } from '../../i18n/useT'
import type { GitLabUser, Project } from '../../types/gitlab'
import { useConnection } from '../connections/connectionContext'
import { preferenceScope, readPinnedProjectIds, readRecentProjectIds, writePinnedProjectIds, writeRecentProjectIds } from '../shared/preferences'
import { ProjectRead } from './ProjectRead'
import { useSearchTarget } from '../../app/router/focus'
import { useGitLabQuery } from '../shared/useGitLabQuery'
import { projectDefaults, userDefaults, useProjectConditions } from './useListConditions'
import { ProjectConditionEditor } from './ProjectConditions'
import { addableKinds, CONDITION_NAMES, defaultProjectFilters, isSwitchCondition, ORDER_NAMES, projectConditionChips, projectFilterQuery, type ProjectConditionKind, type ProjectFilterValues } from './projectFilters'
import { type ProjectLabel, readProjectLabels, sameProjectLabel, writeProjectLabels } from './projectLabels'
import { Row } from '../../ui/Row'
import layout from './layout.module.css'
import styles from './ProjectView.module.css'
import { ItemTitle, Meta } from '../../ui/Text'

interface ProjectViewProps {
  onOpenProject: (project: Project) => void
  onOpenProjectId?: (projectId: string) => void
  user?: GitLabUser
  navigation?: ReactNode
}

export function ProjectView(props: ProjectViewProps) {
  return <ProjectViewContent key={props.user ? `user:${props.user.id}` : 'projects'} {...props} />
}

function ProjectViewContent({ navigation, onOpenProject, onOpenProjectId, user }: ProjectViewProps) {
  const { session } = useConnection()
  const t = useT()
  const userId = user?.id
  const scope = useMemo(() => preferenceScope(session?.instanceUrl ?? 'anonymous', session?.user.id ?? 'anonymous'), [session?.instanceUrl, session?.user.id])
  const searchInputRef = useRef<HTMLInputElement>(null)
  const [editing, setEditing] = useState<{ anchor: HTMLElement; kind: ProjectConditionKind } | null>(null)
  const initialConditions = user ? userDefaults : projectDefaults
  const [conditions, setConditions] = useProjectConditions(user?.username)
  const { includeArchived, membershipOnly, search, searchInput } = conditions
  const [page, setPage] = usePagedRead('', { page: conditions.page, change: next => setConditions({ page: next }) })
  const [pinned, setPinned] = useState(() => readPinnedProjectIds(scope))
  const [recent, setRecent] = useState(() => readRecentProjectIds(scope))
  const [labels, setLabels] = useState(() => readProjectLabels(scope))
  // A person's projects take only the search word and archived projects; the other conditions are the project list's.
  const filters: ProjectFilterValues = conditions
  const filterQuery = projectFilterQuery(filters)
  const query = userId !== undefined
    ? { includeArchived, kind: 'userProjects' as const, page, search: search.trim(), userId }
    : { ...filterQuery, includeArchived, kind: 'projects' as const, membership: membershipOnly, page, search: search.trim() }
  const result = useGitLabQuery(session?.id ?? null, query, { keepPrevious: true })
  const projects = useMemo(() => result.data ?? [], [result.data])

  const rememberLabels = (keepIds: string[], project: Project) => {
    setLabels(writeProjectLabels(scope, readProjectLabels(scope), [...projects, project], keepIds))
  }

  const togglePinned = (project: Project) => {
    const next = pinned.includes(project.id) ? pinned.filter((id) => id !== project.id) : [...pinned, project.id].slice(0, 100)
    setPinned(next)
    writePinnedProjectIds(scope, next)
    rememberLabels([...next, ...recent], project)
  }

  // Shortcuts saved before names were kept learn them when the project shows up in a list.
  useEffect(() => {
    const keep = [...pinned, ...recent]
    const stored = readProjectLabels(scope)
    if (projects.some((project) => keep.includes(project.id) && !sameProjectLabel(stored[project.id], project))) writeProjectLabels(scope, stored, projects, keep)
  }, [pinned, projects, recent, scope])

  useSearchTarget(searchInputRef)

  const openProject = (project: Project) => {
    const nextRecent = [project.id, ...recent.filter((id) => id !== project.id)].slice(0, 20)
    setRecent(nextRecent)
    writeRecentProjectIds(scope, nextRecent)
    rememberLabels([...pinned, ...nextRecent], project)
    onOpenProject(project)
  }

  const openProjectId = (projectId: string) => {
    const nextRecent = [projectId, ...recent.filter((id) => id !== projectId)].slice(0, 20)
    setRecent(nextRecent)
    writeRecentProjectIds(scope, nextRecent)
    // A shortcut to a project outside the current page still opens its screen, by id.
    const project = projectById.get(projectId)
    if (project) onOpenProject(project)
    else onOpenProjectId?.(projectId)
  }

  const projectById = new Map(projects.map((project) => [project.id, project]))
  const shortcutLabel = (id: string): ProjectLabel | undefined => projectById.get(id) ?? labels[id]
  const chips = user ? [] : projectConditionChips(filters, t)
  const addable = user ? [] : addableKinds(filters)
  const conditionsChanged = searchInput.trim() !== '' || search !== '' || includeArchived !== initialConditions.includeArchived || (!user && (membershipOnly !== initialConditions.membershipOnly || chips.length > 0 || filters.orderBy !== defaultProjectFilters.orderBy || filters.sort !== defaultProjectFilters.sort))
  const clearConditions = () => setConditions(initialConditions)
  // A person's contributed projects take neither a search word nor the switches, which GitLab does not filter them by.
  const byContributor = !user && filters.contributorId !== ''
  const applyFilters = (patch: Partial<ProjectFilterValues>) => setConditions({ ...patch, ...(patch.contributorId ? { search: '', searchInput: '' } : {}), page: 1 })
  const chooseSearchOption = (kind: ProjectConditionKind, anchor: HTMLElement) => {
    // Owned and starred have no value to choose, so they apply at once.
    if (isSwitchCondition(kind)) applyFilters(kind === 'owned' ? { owned: true } : { starred: true })
    else setEditing({ anchor, kind })
  }

  if (!session) {
    return <Screen header={<TopBar />}><PaneEmpty description={t('project.connect.projects')} icon={<SourceOutlinedIcon />} title={t('project.connect.title')}><ButtonLink href="#client/settings" variant="solid">{t('project.connect.openSettings')}</ButtonLink></PaneEmpty></Screen>
  }

  return (
    <Screen as="section" scroll={false} header={<>
      <PaneHeader actions={<Tooltip content={t('project.refresh')}><span><IconButton label={t('project.refresh')} disabled={result.loading || result.refreshing} onClick={result.refresh}><RefreshRoundedIcon /></IconButton></span></Tooltip>} navigation={navigation} title={t('project.list.title')}>
        <form onSubmit={(event) => { event.preventDefault(); setConditions({ page: 1, search: searchInput.trim() }) }}>
          <ConditionSearchField
            appliedLabel={t('project.search.applied')}
            inputRef={searchInputRef}
            label={t('project.list.searchLabel')}
            menu={user ? undefined : { id: 'project-search-options', label: t('project.search.conditionsMenu'), onChoose: chooseSearchOption, options: addable.map((kind) => ({ kind, label: t(CONDITION_NAMES[kind]) })), title: t('project.search.addCondition') }}
            onChange={(value) => setConditions({ searchInput: value })}
            placeholder={byContributor ? t('project.list.contributorPlaceholder') : t('project.list.searchPlaceholder')}
            readOnly={byContributor}
            submitLabel={t('project.search.submit')}
            submitTooltip={t('project.search.submitTooltip')}
            tags={chips.map((chip) => ({ code: chip.code, key: chip.kind, label: chip.label, onOpen: isSwitchCondition(chip.kind) ? undefined : (event: MouseEvent<HTMLElement>) => setEditing({ anchor: event.currentTarget, kind: chip.kind }), onRemove: () => applyFilters(chip.clear), removeLabel: t('project.search.removeCondition', { name: chip.name }) }))}
            value={searchInput}
          />
          <Row className={styles.switches} gap={16}>
            {!user ? <Switch aria-label={t('project.list.membershipOnlyLabel')} checked={membershipOnly} size="sm" disabled={byContributor} onCheckedChange={(checked) => setConditions({ membershipOnly: checked, page: 1 })}>{t('project.list.membershipOnly')}</Switch> : null}
            <Switch aria-label={t('project.list.includeArchivedLabel')} checked={includeArchived} size="sm" disabled={byContributor} onCheckedChange={(checked) => setConditions({ includeArchived: checked, page: 1 })}>{t('project.list.archived')}</Switch>
            {conditionsChanged ? <Button className={user ? layout.pushEnd : undefined} onClick={clearConditions}>{t('project.list.clearConditions')}</Button> : null}
            {/* The order is not a condition, so it stays a pull-down beside the switches. */}
            {!user ? <Row className={`${layout.pushEnd} ${styles.order}`}>
              <Select<ProjectFilterValues['orderBy']> appearance="pill" items={(Object.keys(ORDER_NAMES) as ProjectFilterValues['orderBy'][]).map((orderBy) => ({ value: orderBy, label: t(ORDER_NAMES[orderBy]) }))} label={t('project.order.aria')} onValueChange={(orderBy) => applyFilters({ orderBy })} value={filters.orderBy} />
              <Select<ProjectFilterValues['sort']> appearance="pill" items={[{ value: 'desc', label: t('project.order.desc') }, { value: 'asc', label: t('project.order.asc') }]} label={t('project.order.directionAria')} onValueChange={(sort) => applyFilters({ sort })} value={filters.sort} />
            </Row> : null}
          </Row>
          {!user ? <ProjectConditionEditor returnFocus={searchInputRef} anchor={editing?.anchor ?? null} currentUser={session.user} kind={editing?.kind ?? null} onApply={applyFilters} onClose={() => setEditing(null)} values={filters} /> : null}
        </form>
      </PaneHeader>

      {!user && (pinned.length > 0 || recent.length > 0) ? <ProjectShortcuts ids={pinned} label={t('project.list.favourites')} labelOf={shortcutLabel} onOpen={openProjectId} secondaryIds={recent} secondaryLabel={t('project.list.recent')} /> : null}
      <PaneStatus announcement={<>{result.data && !result.previous ? t('project.list.announcement', { count: projects.length, page }) : null}<Freshness state={result} prefix=" · " /></>}>{result.data && !result.previous ? <>{t('project.status.fetched', { count: projects.length })} · {user ? t('project.order.lastActivity') : t(ORDER_NAMES[filters.orderBy])}{page > 1 || result.snapshot?.nextPage ? ` · ${t('project.status.page', { page })}` : ''}<Freshness state={result} prefix=" · " />{result.snapshot?.completeness === 'truncated' ? ` · ${t('project.list.truncated')}` : ''}</> : result.loading || result.previous ? t('project.list.loading') : null}</PaneStatus>

    </>} footer={result.data && (page > 1 || result.snapshot?.nextPage) ? <Surface divider="top" className={layout.pager}><Pager disabled={result.refreshing} hasNext={(result.snapshot?.nextPage ?? null) !== null} hasPrevious={page > 1} onNext={() => setPage(page + 1)} onPrevious={() => setConditions({ page: Math.max(1, page - 1) })} page={page} /></Surface> : null}>
      <Scroll aria-busy={result.previous} className={paneResults(result.previous)}>
        {!result.loading && !result.data && !result.error ? <PaneEmpty description={user ? userProjectEmptyDescription(search, includeArchived, t) : t('project.list.empty.description')} icon={<SourceOutlinedIcon />} title={t('project.list.empty.title')} /> : null}
        <ProjectRead state={result} refreshFailed={t('project.status.refreshFailed', { message: result.error?.message ?? '' })}>
          {result.data && projects.length === 0 ? <PaneEmpty description={user ? userProjectEmptyDescription(search, includeArchived, t) : t('project.conditions.applied', { conditions: [...(byContributor ? [] : [projectConditionSummary(search, membershipOnly, includeArchived, t)]), ...chips.map((chip) => chip.label)].join(' · ') })} icon={<SourceOutlinedIcon />} title={t('project.list.noMatch.title')}>{conditionsChanged ? <Button onClick={clearConditions} variant="outline">{t('project.list.clearConditions')}</Button> : null}</PaneEmpty> : null}
          {projects.length ? <RovingRows aria-label={t('project.list.label')} className={layout.list}>
            {projects.map((project) => {
              const isPinned = pinned.includes(project.id)
              const favouriteButton = <IconButton label={isPinned ? t('project.list.favourite.removeNamed', { name: project.name }) : t('project.list.favourite.addNamed', { name: project.name })} tone={isPinned ? 'primary' : undefined} onClick={() => togglePinned(project)} tooltip={isPinned ? t('project.list.favourite.remove') : t('project.list.favourite.add')}>{isPinned ? <StarRoundedIcon /> : <StarBorderRoundedIcon />}</IconButton>
              return (
                <ListRow key={project.id}
                  actions={!isPinned ? favouriteButton : undefined}
                  // A favourite keeps its star in view: the mark and the button to remove it are one control.
                  stickyActions={isPinned ? favouriteButton : undefined}
                  leading={<SourceOutlinedIcon className={`${layout.rowIcon} ${layout.placeIcon}`} />}
                  onOpen={() => openProject(project)}
                >
                  <Row className={layout.shrinkable} gap={8}>
                    <Tooltip delay="slow" content={project.name}><ItemTitle className={layout.shrinkable} size="sm" truncate>{project.name}</ItemTitle></Tooltip>
                    {project.archived ? <StateIcon icon={<Inventory2OutlinedIcon />} label={t('project.list.archived')} /> : null}
                    {project.lastActivityAt ? <RelativeTime prefix={t('project.list.activity')} value={project.lastActivityAt} /> : null}
                  </Row>
                  <Tooltip delay="slow" content={project.pathWithNamespace}><Meta as="div" truncate>{project.pathWithNamespace}</Meta></Tooltip>
                  {project.description ? <Meta as="div" title={project.description} truncate>{project.description}</Meta> : null}
                </ListRow>
              )
            })}
          </RovingRows> : null}
        </ProjectRead>
      </Scroll>
    </Screen>
  )
}

/** Favourite and recent projects as chips above the project list. */
export function ProjectShortcuts({ ids, label, labelOf, onOpen, secondaryIds, secondaryLabel }: { ids: string[]; label: string; labelOf: (id: string) => ProjectLabel | undefined; onOpen: (projectId: string) => void; secondaryIds: string[]; secondaryLabel: string }) {
  const t = useT()
  return <Surface renderAs="section" divider="bottom" aria-label={t('project.shortcuts.label')} className={`${layout.gutter} ${styles.shortcuts}`}><ShortcutGroup icon={<StarRoundedIcon className={iconStyles.primary} />} ids={ids} label={label} labelOf={labelOf} onOpen={onOpen} /><ShortcutGroup ids={secondaryIds} label={secondaryLabel} labelOf={labelOf} onOpen={onOpen} /></Surface>
}

function ShortcutGroup({ icon, ids, label, labelOf, onOpen }: { icon?: React.ReactNode; ids: string[]; label: string; labelOf: (id: string) => ProjectLabel | undefined; onOpen: (projectId: string) => void }) {
  const t = useT()
  if (ids.length === 0) return null
  return <Row align="top" gap={8}><Meta className={styles.groupLabel}>{icon}{label}</Meta><Row className={styles.chips}>{ids.map((id) => {
    const project = labelOf(id)
    // A shortcut saved before names were kept shows its id until the project is listed again.
    if (!project) return <Chip key={`${label}:${id}`} onClick={() => onOpen(id)}>{t('project.fallbackName', { id })}</Chip>
    return <Tooltip key={`${label}:${id}`} content={project.pathWithNamespace}><Chip aria-label={t('project.shortcuts.chip', { name: project.name, path: project.pathWithNamespace })} onClick={() => onOpen(id)}>{project.name}</Chip></Tooltip>
  })}</Row></Row>
}

function projectConditionSummary(search: string, membershipOnly: boolean, includeArchived: boolean, t: typeof translate): string {
  return [search ? t('project.conditions.search', { search }) : null, t(membershipOnly ? 'project.conditions.membershipOnly' : 'project.conditions.includeNonMember'), t(includeArchived ? 'project.conditions.includeArchived' : 'project.conditions.excludeArchived')].filter(Boolean).join(' · ')
}

function userProjectEmptyDescription(search: string, includeArchived: boolean, t: typeof translate): string {
  const conditions = [search ? t('project.conditions.search', { search }) : null, t(includeArchived ? 'project.conditions.includeArchived' : 'project.conditions.excludeArchived')].filter(Boolean).join(' · ')
  return t('project.conditions.appliedForUser', { conditions })
}
