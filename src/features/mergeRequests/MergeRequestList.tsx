import { LoadingSkeleton } from '../../components/LoadingPanel'
import { Freshness, ReadView } from '../../components/ReadView'
import { LoadMore } from '../../components/LoadMore'
import BookmarksOutlinedIcon from '../../ui/icons/BookmarksOutlined'
import RefreshRoundedIcon from '../../ui/icons/RefreshRounded'
import SaveRoundedIcon from '../../ui/icons/SaveRounded'
import DeleteOutlineRoundedIcon from '../../ui/icons/DeleteOutlineRounded'
import EditOutlinedIcon from '../../ui/icons/EditOutlined'
import LaunchRoundedIcon from '../../ui/icons/LaunchRounded'
import PushPinIcon from '../../ui/icons/PushPin'
import PushPinOutlinedIcon from '../../ui/icons/PushPinOutlined'
import EditNoteRoundedIcon from '../../ui/icons/EditNoteRounded'
import AssignmentIndOutlinedIcon from '../../ui/icons/AssignmentIndOutlined'
import PersonSearchOutlinedIcon from '../../ui/icons/PersonSearchOutlined'
import MarkChatUnreadRoundedIcon from '../../ui/icons/MarkChatUnreadRounded'
import VisibilityOffOutlinedIcon from '../../ui/icons/VisibilityOffOutlined'
import VisibilityOutlinedIcon from '../../ui/icons/VisibilityOutlined'
import { Alert } from '../../ui/Alert'
import { Button } from '../../ui/Button'
import { ButtonLink } from '../../ui/ButtonLink'
import { Pressable } from '../../ui/Pressable'
import { Select } from '../../ui/Select'
import styles from './MergeRequestList.module.css'
import { CountBadge } from '../../ui/CountBadge'
import { Tag } from '../../ui/Tag'
import { ToggleChip } from '../../ui/ToggleChip'
import { Dialog, DialogActions, DialogBody, DialogTitle } from '../../ui/Dialog'
import { IconButton } from '../../ui/IconButton'
import { Field, FieldLabel } from '../../ui/Field'
import { Input } from '../../ui/Input'
import { Tooltip } from '../../ui/Tooltip'
import { ToggleGroup, ToggleGroupItem } from '../../ui/ToggleGroup'
import { useQueryClient, type QueryClient } from '@tanstack/react-query'
import { Fragment, memo, startTransition, useCallback, useEffect, useMemo, useOptimistic, useRef, useState } from 'react'
import type { MouseEvent, PointerEvent, ReactElement, ReactNode, RefObject } from 'react'

import { ApprovalIcon, type Approval } from '../../components/ApprovalIcon'
import { ConditionSearchField } from '../../components/ConditionSearchField'
import { ListRow } from '../../components/ListRow'
import { MergeRequestStateIcon } from '../../components/MergeRequestStateIcon'
import { RovingRows } from '../../app/commands/RovingRows'
import { Screen, TopBar } from '../../app/shell/Screen'
import { Scroll } from '../../ui/Scroll'
import { PaneEmpty, PaneHeader, PaneStatus } from '../../components/Pane'
import { PipelineStatus } from '../../components/PipelineStatus'
import { RelativeTime } from '../../components/RelativeTime'
import { StateIcon } from '../../components/StateIcon'
import { translate, type MessageKey } from '../../i18n/i18n'
import { useT } from '../../i18n/useT'
import type { ApprovalsQuery, GitLabCommandError, GitLabUser, MergeRequest, MergeRequestsQuery, MrApproval, MrApprovalsQuery } from '../../types/gitlab'
import { normalizeGitLabError, openGitLabUrl } from '../../lib/gitlab'
import { useConnection } from '../connections/connectionContext'
import { preferenceScope, readSavedSearches, type SavedMergeRequestSearch, writeSavedSearches } from '../shared/preferences'
import { useSearchTarget } from '../../app/router/focus'
import { prefetchGitLabQuery, useGitLabQueries, useGitLabQuery, type GitLabPageState, type GitLabRead } from '../shared/useGitLabQuery'
import { useAccumulatedPages } from '../shared/usePagedRead'
import { usePersonalWorkspace, type MrRef } from '../shared/personalWorkspace'
import { orderInvolvedRows, splitInvolvedPage } from './involvedRows'
import { listTitle } from './listTitle'
import { approvalKey, approvalsQuery } from './mergeRequestApprovals'
import { MergeRequestPreview, type PointerSpot } from './MergeRequestPreview'
import { personalQueueFor, type PersonalQueue } from './personalQueue'
import { CONDITION_KINDS, CONDITION_NAMES, STATE_NAMES, type ConditionKind } from './conditionNames'
import { ConditionEditor } from './SearchConditions'
import { type AppliedSearch, type ApprovalView, buildQuery, canonicalLabels, cleanOptional, defaultSearchLabel, makeInitialState, type OrderBy, parseLabels, sameSavedSearch, type SearchDraft, serializeSearch, type SortDirection, toDateInputValue, validateDraft, validOrderBy, validSort, withoutConflicts } from './mergeRequestSearch'
import { Row } from '../../ui/Row'
import { Divider, Surface } from '../../ui/Surface'
import { paneResults } from '../../components/paneMotion'
import { GroupLabel, ItemTitle, Meta, StatusText } from '../../ui/Text'
import { textClass } from '../../ui/textClass'

type StoredSearch = SavedMergeRequestSearch & { orderBy?: OrderBy; sort?: SortDirection }

export interface MergeRequestListProps {
  /** The MR currently shown in the detail pane. */
  selected?: MrRef | null
  projectId?: string
  projectName?: string
  /** Fixes the list to merge requests authored by this user. */
  author?: GitLabUser
  params?: Record<string, string>
  initialParams?: Record<string, string>
  onOpenMergeRequest: (mergeRequest: MergeRequest) => void
  onSearchStateChange?: (params: Record<string, string>) => void
  /** Tabs to the sibling lists, shown in place of the title. */
  navigation?: ReactNode
  /** One-off actions of the screen, beside the list's own. */
  actions?: ReactNode
  /** The MR just returned from, as `<projectId>-<iid>`; its row keeps the selected look. */
  recentMrId?: string | null
}


export function MergeRequestList(props: MergeRequestListProps) {
  // Switching the fixed author must not carry one person's draft or applied filters to another.
  const [local, setLocal] = useState(props.initialParams)
  const change = (next: Record<string, string>) => {
    if (!props.params) setLocal(next)
    props.onSearchStateChange?.(next)
  }
  return <MergeRequestListContent key={props.author ? `author:${props.author.id}` : 'all-authors'} {...props} initialParams={props.params ?? local} onSearchStateChange={change} />
}

function MergeRequestListContent({ actions, author, initialParams = {}, navigation, onOpenMergeRequest, onSearchStateChange, projectId, projectName, recentMrId = null, selected }: MergeRequestListProps) {
  const t = useT()
  const { session } = useConnection()
  const fixedAuthorId = author?.id
  const personalWorkspace = usePersonalWorkspace(session)
  const scope = useMemo(() => preferenceScope(session?.instanceUrl ?? 'anonymous', session?.user.id ?? 'anonymous'), [session?.instanceUrl, session?.user.id])
  const searchInputRef = useRef<HTMLInputElement>(null)
  const initial = useMemo(() => makeInitialState(fixedAuthorId !== undefined ? { ...initialParams, authorId: fixedAuthorId, involved: '' } : initialParams, projectId, session?.user.id), [fixedAuthorId, initialParams, projectId, session?.user.id])
  const [draft, setDraft] = useState<SearchDraft>(initial.draft)
  // Every condition is a tag inside the search field; the field's options and a tag open the same editor for one condition.
  const [editing, setEditing] = useState<{ anchor: HTMLElement; kind: ConditionKind } | null>(null)
  // Names of people and projects chosen in the editor, keyed by `<kind>:<id>`; the condition keeps the ID.
  const [conditionNames, setConditionNames] = useState<Record<string, string>>({})
  const [preview, setPreview] = useState<RowPreview | null>(null)
  const [filterError, setFilterError] = useState<string | null>(initial.error)
  const applied = initial.error ? null : initial.applied
  // The conditions as last chosen: the field shows them at once, before the location and the list follow, so the next
  // change builds on them (Backspace pressed twice removes two).
  const [chosen, setChosen] = useOptimistic(applied)
  const appliedKey = new URLSearchParams(serializeSearch(initial.applied)).toString()
  const edited = useRef(appliedKey)
  useEffect(() => {
    if (edited.current === appliedKey) return
    edited.current = appliedKey
    setDraft(initial.draft)
    setFilterError(initial.error)
    setPreview(null)
  }, [appliedKey, initial])
  const [savedSearches, setSavedSearches] = useState<StoredSearch[]>(() => readSavedSearches(scope))
  const [saveLabel, setSaveLabel] = useState('')
  const [savedSearchesOpen, setSavedSearchesOpen] = useState(false)
  const [renameLabels, setRenameLabels] = useState<Record<string, string>>({})
  const [pipelineOpenError, setPipelineOpenError] = useState<string | null>(null)
  // Full paths of groups chosen in the picker; the condition itself keeps the ID.
  const [groupPaths, setGroupPaths] = useState<Record<string, string>>({})
  const query = useMemo<MergeRequestsQuery | null>(() => applied && session ? buildQuery(fixedAuthorId !== undefined ? { ...applied, authorId: fixedAuthorId } : applied, session.user.id) : null, [applied, fixedAuthorId, session])
  const result = useGitLabQuery(session?.id ?? null, query, { keepPrevious: true })
  // Pages after the first are loaded as the list is scrolled; while another query's rows are kept on screen, none.
  const later = useAccumulatedPages(session?.id ?? null, result.previous ? null : query, MAX_LOADED_PAGES - 1)
  const resultsRef = useRef<HTMLDivElement>(null)

  useSearchTarget(searchInputRef)

  const emitApplied = (next: AppliedSearch) => {
    const conditions = serializeSearch(next)
    edited.current = new URLSearchParams(conditions).toString()
    startTransition(() => {
      setChosen(next)
      onSearchStateChange?.(conditions)
    })
  }

  const applyDraft = () => {
    const nextDraft = author ? { ...draft, authorId: author.id } : draft
    const error = validateDraft(nextDraft, session?.user.id)
    if (error) {
      setFilterError(error)
      return
    }
    const next: AppliedSearch = { ...nextDraft, page: 1 }
    setDraft(nextDraft)
    setFilterError(null)
    emitApplied(next)
  }

  // Saves the conditions the list shows, not text typed but not yet searched.
  const saveSearch = (): boolean => {
    if (!applied) {
      setFilterError(t('mrList.saved.applyFirst'))
      return false
    }
    const nextSearch: StoredSearch = {
      assignee: cleanOptional(applied.assignee),
      authorId: cleanOptional(applied.authorId),
      groupId: cleanOptional(applied.groupId),
      id: `search-${Date.now()}`,
      labels: canonicalLabels(applied.labels),
      label: cleanOptional(saveLabel) ?? defaultSearchLabel(applied),
      orderBy: applied.orderBy,
      projectId: cleanOptional(applied.projectId),
      query: applied.search.trim(),
      reviewer: cleanOptional(applied.reviewer),
      involved: applied.involved ? 'self' : undefined,
      sort: applied.sort,
      approval: applied.approval === 'all' ? undefined : applied.approval,
      sourceBranch: cleanOptional(applied.sourceBranch),
      state: applied.state,
      targetBranch: cleanOptional(applied.targetBranch),
      updatedAfter: cleanOptional(applied.updatedAfter),
      updatedBefore: cleanOptional(applied.updatedBefore),
    }
    const next = [nextSearch, ...savedSearches.filter((item) => !sameSavedSearch(item, nextSearch))].slice(0, 20)
    setSavedSearches(next)
    writeSavedSearches(scope, next)
    setSaveLabel('')
    setFilterError(null)
    return true
  }

  const applySavedSearch = (saved: SavedMergeRequestSearch) => {
    const nextDraft: SearchDraft = {
      assignee: saved.assignee ?? '',
      authorId: author?.id ?? saved.authorId ?? '',
      groupId: saved.groupId ?? '',
      labels: saved.labels ?? '',
      projectId: saved.projectId ?? (saved.groupId ? '' : projectId ?? ''),
      reviewer: saved.reviewer ?? '',
      involved: author ? '' : saved.involved ?? '',
      search: saved.query,
      sourceBranch: saved.sourceBranch ?? '',
      state: saved.state,
      targetBranch: saved.targetBranch ?? '',
      updatedAfter: saved.updatedAfter ?? '',
      updatedBefore: saved.updatedBefore ?? '',
      orderBy: validOrderBy(saved.orderBy) ? saved.orderBy : 'updated_at',
      sort: validSort(saved.sort) ? saved.sort : 'desc',
      approval: saved.approval ?? 'all',
    }
    const error = validateDraft(nextDraft, session?.user.id)
    setDraft(nextDraft)
    if (error) {
      setFilterError(error)
      return
    }
    const next: AppliedSearch = { ...nextDraft, page: 1 }
    setFilterError(null)
    emitApplied(next)
  }

  /**
   * Applies one condition at once, on top of what the list shows: tags and the
   * order change the results immediately, while typed text waits for Enter.
   */
  const applyConditions = (change: Partial<SearchDraft>) => {
    const patch = withoutConflicts(change)
    const fixedPatch = author ? { ...patch, authorId: author.id } : patch
    const nextDraft = { ...draft, ...fixedPatch }
    const next: AppliedSearch = { ...(chosen ?? nextDraft), ...fixedPatch, page: 1 }
    setDraft(nextDraft)
    const error = validateDraft(next, session?.user.id)
    if (error) {
      setFilterError(error)
      return
    }
    setFilterError(null)
    emitApplied(next)
  }
  const closePreview = () => setPreview(null)
  const openMergeRequest = (mergeRequest: MergeRequest) => {
    setPreview(null)
    onOpenMergeRequest(mergeRequest)
  }

  const updatePage = (page: number) => {
    if (!applied) return
    const next = { ...applied, page }
    emitApplied(next)
  }

  const openPipeline = async (url: string) => {
    if (!session) return
    try {
      await openGitLabUrl(session.id, url)
      setPipelineOpenError(null)
    } catch (error) {
      setPipelineOpenError(normalizeGitLabError(error).message)
    }
  }

  const renameSavedSearch = (saved: StoredSearch) => {
    const label = cleanOptional(renameLabels[saved.id])
    if (!label || label === saved.label) return
    const next = savedSearches.map((item) => item.id === saved.id ? { ...item, label } : item)
    setSavedSearches(next)
    writeSavedSearches(scope, next)
    setRenameLabels((current) => ({ ...current, [saved.id]: label }))
  }

  const deleteSavedSearch = (id: string) => {
    const next = savedSearches.filter((item) => item.id !== id)
    setSavedSearches(next)
    writeSavedSearches(scope, next)
    setRenameLabels((current) => Object.fromEntries(Object.entries(current).filter(([key]) => key !== id)))
  }

  if (!session) {
    return <Screen header={<TopBar />}><PaneEmpty description={t('mrList.noSession.description')} title={t('mrList.noSession.title')}><ButtonLink href="#client/settings" variant="solid">{t('mrList.noSession.openSettings')}</ButtonLink></PaneEmpty></Screen>
  }

  // One condition on the reader (with text, state and order) is a personal queue: it gets its title and grouping.
  const personalQueue = author ? null : personalQueueFor(applied ? serializeSearch(applied) : initialParams, session.user.id)
  const title = projectName ?? (author ? t('mrList.title.author', { name: author.name }) : personalQueue === 'own' ? t('mrList.title.own') : personalQueue === 'assigned' ? t('mrList.title.assigned') : personalQueue === 'created' ? t('mrList.title.created') : personalQueue === 'waiting' ? t('mrList.title.waiting') : t('mrList.title.search'))
  const page = applied?.page ?? 1
  const loaded: PageResult[] = [
    { data: result.data, error: result.error, loading: result.loading, nextPage: result.snapshot?.nextPage ?? null, refresh: result.refresh },
    ...later.pages.map((entry) => ({ data: entry.data, error: entry.error, loading: entry.loading, nextPage: entry.snapshot?.nextPage ?? null, refresh: () => { void entry.refresh() } })),
  ]
  // A row that moved to a later page while scrolling is shown once, where it was first seen.
  const seen = new Set<string>()
  const pages: MergeRequest[][] = []
  for (const entry of loaded) {
    if (!entry.data) break
    pages.push(entry.data.filter((mergeRequest) => {
      const id = `${mergeRequest.projectId}:${mergeRequest.iid}`
      if (seen.has(id)) return false
      seen.add(id)
      return true
    }))
  }
  const last = loaded.at(-1)
  const hasNext = Boolean(last?.data && last.nextPage !== null)
  // While another query's rows are kept on screen, they stay as that query listed them.
  const involved = applied?.involved && !result.previous ? applied : null
  // The last page may still be loading or have failed, so only a read of the end says that no rows follow.
  const rows = involved ? orderInvolvedRows(pages, { hasMore: !(last?.data && last.nextPage === null), orderBy: involved.orderBy, search: involved.search, sort: involved.sort, userId: session.user.id }) : pages.flat()
  // Approvals are read for at most one GitLab page at once, and a page of the reader's own MRs joins two.
  const approvalPages = involved ? pages.map((items) => splitInvolvedPage(items, session.user.id)) : pages.map((items) => [items])
  const canLoadMore = hasNext && !result.previous && loaded.length < MAX_LOADED_PAGES
  // A queue of open MRs is grouped by approval, and a section is whole only once every page is in,
  // so its pages load one after another without scrolling (up to MAX_LOADED_PAGES).
  const loadsEveryPage = Boolean(personalQueue) && applied?.state === 'opened'
  const chips = chosen ? conditionChips(t, chosen, { conditionNames, currentUserId: session.user.id, fixedAuthor: author, fixedProjectId: projectId, groupPaths, rows }) : []
  // A project's list keeps its project.
  const addableKinds = CONDITION_KINDS.filter((kind) => !(projectName && (kind === 'project' || kind === 'group')) && !(author && kind === 'author'))
  const shown = chosen ?? draft
  // The chips switch between the reader's review requests and own MRs: one replaces another condition on the reader,
  // and choosing the one shown removes it.
  const queueSwitches = projectName || author ? [] : QUEUE_SWITCHES.map(({ icon, key, label }) => {
    const active = shown[key] === 'self'
    const patch: Partial<SearchDraft> = active ? { [key]: '' } : {
      ...(shown.assignee === 'self' ? { assignee: '' } : {}),
      ...(shown.authorId === session.user.id ? { authorId: '' } : {}),
      ...(shown.reviewer === 'self' ? { reviewer: '' } : {}),
      involved: '',
      [key]: 'self',
      ...(shown.state === 'all' ? { state: 'opened' as const } : {}),
    }
    return { active, icon, label: t(label), patch }
  })
  // The search word is the field's own text, so only the other conditions are tags in it.
  const fieldChips = chips.filter((chip) => chip.kind !== 'search')
  const searchTarget = t('mrList.search.target')
  const defaults = defaultConditions(projectId, author?.id ?? '')
  const conditionsChanged = !sameConditions(shown, defaults) || !sameConditions(draft, defaults)
  const resetConditions = () => {
    const next: AppliedSearch = { ...defaults, page: 1 }
    setDraft(defaults)
    setFilterError(null)
    emitApplied(next)
  }
  const applyEdited = (kind: ConditionKind, patch: Partial<SearchDraft>, name?: string) => {
    if (name) {
      const id = kind === 'group' ? patch.groupId : kind === 'project' ? patch.projectId : kind === 'author' ? patch.authorId : kind === 'reviewer' ? patch.reviewer : patch.assignee
      if (kind === 'group' && id) setGroupPaths((current) => ({ ...current, [id]: name }))
      else if (id) {
        const key = `${kind}:${id}`
        setConditionNames((current) => ({ ...current, [key]: name }))
      }
    }
    applyConditions(patch)
  }

  return (
    <Screen as="section" scroll={false} header={<>
      <PaneHeader
        actions={<>
          {actions}
          <IconButton label={t('mrList.header.manageSaved', { count: savedSearches.length })} onClick={() => setSavedSearchesOpen(true)} tooltip={t('mrList.saved.title')}><BookmarksOutlinedIcon /></IconButton>
          <Tooltip content={t('mrList.header.refresh')}><span><IconButton label={t('mrList.header.refresh')} disabled={result.loading || result.refreshing} onClick={() => { result.refresh(); later.refresh() }}><RefreshRoundedIcon /></IconButton></span></Tooltip>
        </>}
        navigation={navigation}
        title={title}
      >
        <form onSubmit={(event) => { event.preventDefault(); applyDraft() }}>
          <ConditionSearchField
            appliedLabel={t('mrList.search.applied')}
            inputRef={searchInputRef}
            label={personalQueue ? t('mrList.search.ariaIn', { title }) : t('mrList.search.aria')}
            menu={{ id: 'mr-search-options', label: t('mrList.search.conditionsMenu'), onChoose: (kind, anchor) => setEditing({ anchor, kind }), options: addableKinds.map((kind) => ({ kind, label: t(CONDITION_NAMES[kind]) })), title: t('mrList.search.addCondition') }}
            onChange={(value) => setDraft((current) => ({ ...current, search: value }))}
            placeholder={personalQueue ? t('mrList.search.placeholderIn', { title }) : t('mrList.search.placeholder')}
            submitLabel={t('mrList.search.submit')}
            submitTooltip={t('mrList.search.submitTooltip')}
            tags={fieldChips.map((chip) => {
              const { clear, kind } = chip
              return { code: chip.code, key: chip.name, label: chip.label, onOpen: kind && kind !== 'search' ? (event: MouseEvent<HTMLElement>) => setEditing({ anchor: event.currentTarget, kind }) : undefined, onRemove: clear ? () => applyConditions(clear) : undefined, removeLabel: t('mrList.search.removeCondition', { name: chip.name }) }
            })}
            value={draft.search}
          />
          <Row className={styles.filters}>
            {queueSwitches.length ? <Row aria-label={t('mrList.queue.group')} className={styles.queues} role="group">
              {queueSwitches.map(({ active, icon, label, patch }) => <ToggleChip icon={icon} key={label} size="md" onPressedChange={() => applyConditions(patch)} pressed={active}>{label}</ToggleChip>)}
            </Row> : null}
            {conditionsChanged ? <Button onClick={resetConditions}>{t('mrList.search.clear')}</Button> : null}
            {/* The order is not a condition, so it stays a pull-down beside the field. */}
            <Row className={styles.order}>
              <Select<OrderBy> appearance="pill" items={[{ value: 'updated_at', label: t('mrList.order.updated') }, { value: 'created_at', label: t('mrList.order.created') }]} label={t('mrList.order.aria')} onValueChange={(orderBy) => applyConditions({ orderBy })} value={draft.orderBy} />
              <Select<SortDirection> appearance="pill" items={[{ value: 'desc', label: t('mrList.order.desc') }, { value: 'asc', label: t('mrList.order.asc') }]} label={t('mrList.order.directionAria')} onValueChange={(sort) => applyConditions({ sort })} value={draft.sort} />
            </Row>
          </Row>
          <ConditionEditor
            returnFocus={searchInputRef}
            anchor={editing?.anchor ?? null}
            currentUserId={session.user.id}
            groupPath={groupPaths[draft.groupId]}
            kind={editing?.kind ?? null}
            nameOf={(kind, id) => conditionName(kind, id, conditionNames, rows)}
            onApply={(patch, name) => { if (editing) applyEdited(editing.kind, patch, name) }}
            onClose={() => setEditing(null)}
            values={shown}
          />
          {filterError ? <Alert tone="danger" className={styles.alertBelow}>{filterError}</Alert> : null}
        </form>
      </PaneHeader>

      <Dialog onOpenChange={() => setSavedSearchesOpen(false)} open={savedSearchesOpen}>
        <DialogTitle>{t('mrList.saved.title')}</DialogTitle>
        <DialogBody>
          <div className={styles.savedSections}>
            <div>
              <GroupLabel className={styles.savedHeading}>{t('mrList.saved.saveCurrent')}</GroupLabel>
              <Row gap={8}>
                <Field><FieldLabel>{t('mrList.saved.nameOptional')}</FieldLabel><Input onValueChange={setSaveLabel} value={saveLabel} /></Field>
                <Button onClick={() => { if (saveSearch()) setSavedSearchesOpen(false) }} icon={<SaveRoundedIcon />} type="button" variant="solid">{t('mrList.saved.save')}</Button>
              </Row>
            </div>
            <div>
              <GroupLabel className={styles.savedHeading}>{t('mrList.saved.listHeading', { count: savedSearches.length })}</GroupLabel>
              {savedSearches.length === 0 ? <StatusText>{t('mrList.saved.empty')}</StatusText> : (
                <Surface outline="panel" className={styles.savedList}>
                  {savedSearches.map((saved, index) => <Fragment key={saved.id}>
                    {index ? <Divider className={styles.savedDivider} /> : null}
                    <div className={styles.saved}>
                      <Row gap={4}>
                        <Pressable className={`${textClass('body', { weight: 'medium' })} ${styles.savedSearch}`} onClick={() => { applySavedSearch(saved); setSavedSearchesOpen(false) }}>
                          {saved.label}
                        </Pressable>
                        <IconButton label={t('mrList.saved.deleteAria', { name: saved.label })} onClick={() => deleteSavedSearch(saved.id)} tooltip={t('mrList.saved.delete')}><DeleteOutlineRoundedIcon /></IconButton>
                      </Row>
                      <Row gap={8}>
                        <Field><FieldLabel>{t('mrList.saved.name')}</FieldLabel><Input onValueChange={(value) => setRenameLabels((current) => ({ ...current, [saved.id]: value }))} value={renameLabels[saved.id] ?? saved.label} /></Field>
                        <Button disabled={!cleanOptional(renameLabels[saved.id]) || (renameLabels[saved.id] ?? saved.label).trim() === saved.label} onClick={() => renameSavedSearch(saved)} icon={<EditOutlinedIcon />} className={styles.noShrink}>{t('mrList.saved.rename')}</Button>
                      </Row>
                    </div>
                  </Fragment>)}
                </Surface>
              )}
            </div>
          </div>
        </DialogBody>
        <DialogActions><Button onClick={() => setSavedSearchesOpen(false)}>{t('mrList.saved.close')}</Button></DialogActions>
      </Dialog>

      <PaneStatus announcement={<>{result.data && !result.previous ? page > 1 ? t('mrList.status.announceFromPage', { count: rows.length, page }) : t('mrList.status.announce', { count: rows.length }) : null}<Freshness state={result} prefix=" · " /></>}>{result.data && !result.previous ? <>{page > 1 ? t('mrList.status.loadedFromPage', { count: rows.length, page }) : t('mrList.status.loaded', { count: rows.length })}<Freshness state={result} prefix=" · " /></> : result.loading || result.previous ? t('mrList.status.loading') : result.error ? t('mrList.status.failed') : null}</PaneStatus>
    </>}>
      {/* The preview sits beside the results, so it hides none of them. */}
      <div className={styles.resultsArea}>
      <Scroll aria-busy={result.previous} className={paneResults(result.previous)} ref={resultsRef}>
        {pipelineOpenError ? <Alert onClose={() => setPipelineOpenError(null)} tone="danger" className={styles.paneAlert}>{t('mrList.results.pipelineError', { error: pipelineOpenError })}</Alert> : null}
        {!result.loading && !result.data && !result.error && !filterError ? <PaneEmpty description={t('mrList.empty.description', { target: searchTarget })} title={t('mrList.empty.title')} /> : null}
        <ReadView state={result} loading={result.loading ? <LoadingSkeleton variant="rows" label={t('mrList.results.loading')} /> : null}
          failed={error => <Alert action={<Button tone="neutral" onClick={result.refresh}>{t('mrList.results.retry')}</Button>} tone="danger" className={styles.paneAlert}>{error.message}</Alert>}
          warning={error => <Alert action={<Button tone="neutral" onClick={result.refresh}>{t('mrList.results.retry')}</Button>} tone="warning" className={styles.paneAlert}>{t('mrList.results.staleError', { error: error.message })}</Alert>}>
          {() => <>
            {result.data && result.data.length === 0 ? <PaneEmpty description={<>{t('mrList.empty.appliedConditions', { conditions: chips.length ? chips.map((chip) => chip.label).join(' · ') : t('mrList.empty.noConditions') })}<br />{searchTarget}</>} title={t('mrList.empty.noMatchTitle')}>{conditionsChanged ? <Button onClick={resetConditions} variant="outline">{t('mrList.search.clear')}</Button> : null}</PaneEmpty> : null}
            {page > 1 && rows.length ? <Surface divider="bottom" className={styles.fromFirstPage}><Button onClick={() => updatePage(1)}>{t('mrList.results.fromFirstPage')}</Button></Surface> : null}
            {rows.length ? <MergeRequestResults complete={Boolean(last?.data && last.nextPage === null)} currentUserId={session.user.id} approvalView={applied?.approval ?? 'all'} onApprovalViewChange={(approval) => applyConditions({ approval })} approvalPages={approvalPages} mergeRequests={rows} onFocusRow={(next) => setPreview((current) => current ? next : current)} onOpenMergeRequest={openMergeRequest} onOpenPipeline={openPipeline} onPreview={(next) => setPreview((current) => current?.mergeRequest.id === next.mergeRequest.id ? null : next)} orderBy={applied?.orderBy ?? 'updated_at'} personalWorkspace={personalWorkspace} previewing={preview?.mergeRequest ?? null} queue={personalQueue} recentMrId={recentMrId} selected={selected ?? null} sessionId={session.id} showProject={!projectName} /> : null}
            {rows.length && (later.pages.length > 0 || hasNext) ? <MoreRows
              capped={hasNext && loaded.length >= MAX_LOADED_PAGES}
              count={rows.length}
              eager={loadsEveryPage}
              error={last && !last.data ? last.error : null}
              loading={Boolean(last?.loading && !last.data)}
              onLoad={canLoadMore ? later.loadNext : undefined}
              onRetry={() => last?.refresh()}
              rootRef={resultsRef}
            /> : null}
          </>}
        </ReadView>
      </Scroll>
      {/* Under an open MR the list is out of sight, and Esc there is the MR's: the preview waits for the list to show again. */}
      {preview && !selected ? <MergeRequestPreview approval={preview.approval} closeAt={preview.closeAt} mergeRequest={preview.mergeRequest} onClose={closePreview} onOpen={() => openMergeRequest(preview.mergeRequest)} /> : null}
      </div>
    </Screen>
  )
}

/**
 * Pages kept by scrolling, the first included (300 rows). Each page and its
 * approvals are one request; beyond this the conditions narrow the list instead.
 */
const MAX_LOADED_PAGES = 10

/** One page of the list as far as it has loaded. */
interface PageResult { data: MergeRequest[] | null; error: GitLabCommandError | null; loading: boolean; nextPage: number | null; refresh: () => void }

/**
 * The end of the list: the next page loads when it comes near the bottom of
 * the pane, or from the button for keyboard use; an eager list loads it at
 * once. Its height stays the same while loading so the rows above do not move.
 */
function MoreRows({ capped, count, eager, error, loading, onLoad, onRetry, rootRef }: { capped: boolean; count: number; eager: boolean; error: GitLabCommandError | null; loading: boolean; onLoad?: () => void; onRetry: () => void; rootRef: RefObject<HTMLDivElement | null> }) {
  const t = useT()
  // An eager list reads its next page as soon as the last one is in; a read already under way is not started twice.
  useEffect(() => {
    if (eager && onLoad && !loading && !error) onLoad()
  }, [eager, error, loading, onLoad])
  return (
    <LoadMore className={styles.more} rootRef={rootRef} rootMargin="0px 0px 480px 0px" onLoad={eager ? undefined : onLoad}>
      {error ? <Alert action={<Button tone="neutral" onClick={onRetry}>{t('mrList.results.retry')}</Button>} tone="danger" className={styles.inlineAlert}>{t('mrList.more.error', { error: error.message })}</Alert>
        : loading ? <StatusText as="span" role="status" size="sm">{t('mrList.more.loading')}</StatusText>
          : capped ? <StatusText as="span" size="sm">{t('mrList.more.capped', { count })}</StatusText>
            : onLoad ? <Button onClick={onLoad}>{t('mrList.more.load')}</Button>
              : <StatusText as="span" size="sm">{t('mrList.more.all')}</StatusText>}
    </LoadMore>
  )
}

/** Condition selects are the theme's small Select on the pane surface, with caption-sized text. */
// Body-size text and an 18px arrow, so the text is not lost inside the 32px control.

/** The approval line of the preview, saying what the row's approval mark says. */
function approvalText(approval: Approval | null, state: string): string | null {
  if (!approval) return null
  if (approval.count === 0) return state === 'opened' ? translate('mrList.approval.none') : null
  return approval.byMe ? translate('mrList.approval.countWithMe', { count: approval.count }) : translate('mrList.approval.count', { count: approval.count })
}

/** A tag without `clear` is a condition the list keeps. */
interface ConditionChip { name: string; label: string; clear?: Partial<SearchDraft>; kind?: ConditionKind | 'search'; code?: boolean }

interface ChipContext {
  conditionNames: Record<string, string>
  currentUserId: string
  fixedAuthor: GitLabUser | undefined
  fixedProjectId: string | undefined
  groupPaths: Record<string, string>
  rows: MergeRequest[]
}

/**
 * Every applied condition except the order, as tags. IDs are named from the
 * editor's choices or from the fetched rows when they say who or what the ID is.
 */
function conditionChips(t: typeof translate, applied: AppliedSearch, { conditionNames, currentUserId, fixedAuthor, fixedProjectId, groupPaths, rows }: ChipContext): ConditionChip[] {
  const chips: ConditionChip[] = []
  const person = (kind: 'reviewer' | 'assignee' | 'author', id: string) => id === 'self' || id === currentUserId ? t('mrList.chip.self') : conditionName(kind, id, conditionNames, rows) ?? `ID ${id}`
  const label = (name: string, value: string) => t('mrList.chip.value', { name, value })
  const named = (kind: ConditionKind) => t(CONDITION_NAMES[kind])
  if (applied.search.trim()) chips.push({ clear: { search: '' }, kind: 'search', label: label(t('mrList.chip.search'), applied.search.trim()), name: t('mrList.chip.search') })
  if (applied.state !== 'all') chips.push({ clear: { state: 'all' }, kind: 'state', label: label(named('state'), t(STATE_NAMES[applied.state])), name: named('state') })
  if (applied.reviewer) chips.push({ clear: { reviewer: '' }, kind: 'reviewer', label: label(named('reviewer'), person('reviewer', applied.reviewer)), name: named('reviewer') })
  if (applied.assignee) chips.push({ clear: { assignee: '' }, kind: 'assignee', label: label(named('assignee'), person('assignee', applied.assignee)), name: named('assignee') })
  if (applied.involved) chips.push({ clear: { involved: '' }, label: label(t('mrList.condition.involved'), t('mrList.chip.self')), name: t('mrList.condition.involved') })
  if (fixedAuthor) chips.push({ label: label(named('author'), fixedAuthor.name), name: named('author') })
  else if (applied.authorId) chips.push({ clear: { authorId: '' }, kind: 'author', label: label(named('author'), person('author', applied.authorId)), name: named('author') })
  if (applied.projectId && applied.projectId !== fixedProjectId) {
    const path = conditionName('project', applied.projectId, conditionNames, rows)
    chips.push({ clear: { projectId: '' }, kind: 'project', label: label(named('project'), path || `ID ${applied.projectId}`), name: named('project') })
  }
  if (applied.groupId) chips.push({ clear: { groupId: '' }, kind: 'group', label: label(named('group'), groupPaths[applied.groupId] ?? (/^\d+$/u.test(applied.groupId) ? `ID ${applied.groupId}` : applied.groupId)), name: named('group') })
  if (applied.labels) chips.push({ clear: { labels: '' }, kind: 'labels', label: label(named('labels'), parseLabels(applied.labels).join(', ')), name: named('labels') })
  if (applied.sourceBranch) chips.push({ clear: { sourceBranch: '' }, code: true, kind: 'sourceBranch', label: label(t('mrList.chip.sourceBranch'), applied.sourceBranch), name: t('mrList.chip.sourceBranch') })
  if (applied.targetBranch) chips.push({ clear: { targetBranch: '' }, code: true, kind: 'targetBranch', label: label(t('mrList.chip.targetBranch'), applied.targetBranch), name: named('targetBranch') })
  if (applied.updatedAfter || applied.updatedBefore) chips.push({ clear: { updatedAfter: '', updatedBefore: '' }, kind: 'updated', label: label(named('updated'), t('mrList.chip.updatedRange', { from: toDateInputValue(applied.updatedAfter), to: toDateInputValue(applied.updatedBefore) })), name: named('updated') })
  return chips
}

/** Who or what an ID condition names: the editor's choice, or a fetched row that mentions the ID. */
function conditionName(kind: 'reviewer' | 'assignee' | 'author' | 'project', id: string, conditionNames: Record<string, string>, rows: MergeRequest[]): string | undefined {
  const chosen = conditionNames[`${kind}:${id}`]
  if (chosen) return chosen
  if (kind === 'reviewer') return rows.flatMap((row) => row.reviewers ?? []).find((user) => user.id === id)?.name
  if (kind === 'assignee') return rows.flatMap((row) => row.assignees ?? []).find((user) => user.id === id)?.name
  if (kind === 'author') return rows.find((row) => row.author.id === id)?.author.name
  return rows.find((row) => row.projectId === id)?.projectPath || undefined
}

/**
 * The chips under the search field, each one condition on the reader. Assigned and authored are one chip: apart, they
 * looked alike and were pressed for each other. The conditions still narrow to one of them.
 */
const QUEUE_SWITCHES: Array<{ icon: ReactElement; key: 'reviewer' | 'involved'; label: MessageKey }> = [
  { icon: <PersonSearchOutlinedIcon />, key: 'reviewer', label: 'mrList.queue.waiting' },
  { icon: <AssignmentIndOutlinedIcon />, key: 'involved', label: 'mrList.queue.own' },
]

/** What 「条件をクリア」 returns to: every MR, keeping a project's scope. */
function defaultConditions(projectId: string | undefined, authorId = ''): SearchDraft {
  return { approval: 'all', assignee: '', authorId, groupId: '', involved: '', labels: '', orderBy: 'updated_at', projectId: projectId ?? '', reviewer: '', search: '', sort: 'desc', sourceBranch: '', state: 'all', targetBranch: '', updatedAfter: '', updatedBefore: '' }
}

function sameConditions(left: SearchDraft, right: SearchDraft): boolean {
  return (Object.keys(right) as Array<keyof SearchDraft>).every((key) => key === 'labels' ? canonicalLabels(left.labels) === canonicalLabels(right.labels) : left[key].trim() === right[key].trim())
}

/**
 * Personal queues are split by approval like GitLab's dashboard: the review
 * queue by whether you approved, your own MRs by whether anyone has. Approvals
 * of the whole page come from one request; until they arrive the grouped queues
 * show placeholders instead of a flat list that would then reorder.
 */
/** `closeAt` is where the pointer opened the preview, so a second click there closes it. */
interface RowPreview { approval: string | null; closeAt?: PointerSpot; mergeRequest: MergeRequest }

/** The sections of a grouped queue, in their order on screen. */
const SECTION_IDS = ['waiting', 'done', 'pending', 'unknown'] as const
type SectionId = typeof SECTION_IDS[number]

function MergeRequestResults({ approvalPages: approvalBatches, approvalView, complete, currentUserId, onApprovalViewChange, onFocusRow, onOpenMergeRequest, onOpenPipeline, onPreview, orderBy, mergeRequests, personalWorkspace, previewing, queue, recentMrId, selected, sessionId, showProject }: { /** The MRs whose approvals are read together, by page. */ approvalPages: MergeRequest[][][]; approvalView: ApprovalView; complete: boolean; currentUserId: string; onApprovalViewChange: (view: ApprovalView) => void; onFocusRow: (preview: RowPreview) => void; onOpenMergeRequest: (mergeRequest: MergeRequest) => void; onOpenPipeline: (url: string) => Promise<void>; onPreview: (preview: RowPreview) => void; orderBy: OrderBy; mergeRequests: MergeRequest[]; personalWorkspace: ReturnType<typeof usePersonalWorkspace>; previewing: MergeRequest | null; queue: PersonalQueue | null; recentMrId: string | null; selected: MrRef | null; sessionId: string; showProject: boolean }) {
  const t = useT()
  // The review queue is split by your own approval, the other queues by anyone's.
  const grouping = queue === 'waiting' ? 'mine' : queue ? 'any' : null
  // Approvals come in one request per loaded page, as GitLab is asked for at most a page at once.
  // Sorted, so a page whose rows only change order keeps its approvals.
  const pageKeys = approvalBatches.map((batches) => batches.map((items) => items.filter((mergeRequest) => mergeRequest.projectPath).map(approvalKey).sort().join(' ')))
  const approvalKeys = pageKeys.flat().filter(Boolean)
  const approvalReads = approvalKeys.map((itemsKey): GitLabRead<MrApprovalsQuery> => ({ query: approvalsQuery(itemsKey) }))
  const approvalStates = useGitLabQueries(sessionId, approvalReads, keepApprovalStates)
  const approvalPages = new Map(approvalKeys.map((itemsKey, index) => [itemsKey, approvalStates[index]]))
  const approvedBy = new Map<string, string[] | null>()
  const pendingRows = new Set<string>()
  let approvalsError: GitLabCommandError | null = null
  for (const itemsKey of approvalKeys) {
    const approvals = approvalPages.get(itemsKey)
    for (const item of approvals?.data ?? []) approvedBy.set(approvalKey(item), item.approvedBy)
    if (!approvals?.data && (!approvals || approvals.loading)) for (const key of itemsKey.split(' ')) pendingRows.add(key)
    if (!approvals?.data && approvals?.error && !approvalsError) approvalsError = approvals.error
  }
  const approvalOf = (mergeRequest: MergeRequest): Approval | null => {
    const users = approvedBy.get(approvalKey(mergeRequest))
    return users ? rowApproval(users.includes(currentUserId), users.length) : null
  }
  // A row the pointer rests on or the keyboard reaches reads what its MR opens on.
  const queryClient = useQueryClient()
  const prefetchTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const prefetchSoon = useCallback((mergeRequest: MergeRequest | undefined) => {
    globalThis.clearTimeout(prefetchTimer.current)
    if (mergeRequest) prefetchTimer.current = globalThis.setTimeout(() => prefetchMergeRequest(queryClient, sessionId, mergeRequest), PREFETCH_DELAY_MS)
  }, [queryClient, sessionId])
  useEffect(() => () => globalThis.clearTimeout(prefetchTimer.current), [])
  const hoveredRow = useRef<string | undefined>(undefined)
  // The rows are memoized: their handlers stay the same functions and reach the latest props here.
  const latest = useRef({ approvalOf, onFocusRow, onOpenMergeRequest, onOpenPipeline, onPreview, personalWorkspace, prefetchSoon })
  useEffect(() => { latest.current = { approvalOf, onFocusRow, onOpenMergeRequest, onOpenPipeline, onPreview, personalWorkspace, prefetchSoon } })
  const [handlers] = useState<RowHandlers>(() => ({
    focus: (mergeRequest) => {
      latest.current.prefetchSoon(mergeRequest)
      latest.current.onFocusRow({ approval: approvalText(latest.current.approvalOf(mergeRequest), mergeRequest.state), mergeRequest })
    },
    open: (mergeRequest) => latest.current.onOpenMergeRequest(mergeRequest),
    openPipeline: (url) => latest.current.onOpenPipeline(url),
    preview: (mergeRequest, closeAt) => latest.current.onPreview({ approval: approvalText(latest.current.approvalOf(mergeRequest), mergeRequest.state), closeAt, mergeRequest }),
    togglePinned: (mergeRequest) => latest.current.personalWorkspace.togglePinned({ iid: mergeRequest.iid, projectId: mergeRequest.projectId }, { projectPath: mergeRequest.projectPath ?? '', state: mergeRequest.state, title: mergeRequest.title }),
  }))

  // Rows show at once; only their approval mark waits for the approvals request.
  const approvalPending = (mergeRequest: MergeRequest) => pendingRows.has(approvalKey(mergeRequest))
  const row = (mergeRequest: MergeRequest) => <MergeRequestResultRow
    approval={approvalOf(mergeRequest)}
    approvalPending={approvalPending(mergeRequest)}
    key={`${mergeRequest.projectId}:${mergeRequest.iid}`}
    handlers={handlers}
    mergeRequest={mergeRequest}
    orderBy={orderBy}
    pinned={personalWorkspace.isPinned({ iid: mergeRequest.iid, projectId: mergeRequest.projectId })}
    previewing={previewing?.id === mergeRequest.id}
    unread={personalWorkspace.unreadCount({ iid: mergeRequest.iid, projectId: mergeRequest.projectId })}
    // The MR just returned from keeps the selected look, so the reader sees where they were.
    selected={(selected?.projectId === mergeRequest.projectId && selected.iid === mergeRequest.iid) || recentMrId === `${mergeRequest.projectId}-${mergeRequest.iid}`}
    showProject={showProject}
  />
  const rowsById = new Map(mergeRequests.map((mergeRequest) => [`${mergeRequest.projectId}-${mergeRequest.iid}`, mergeRequest]))
  const prefetchHovered = (event: PointerEvent<HTMLElement>) => {
    const id = (event.target as Element).closest('[data-mr-id]')?.getAttribute('data-mr-id')
    if (id !== hoveredRow.current) {
      hoveredRow.current = id ?? undefined
      prefetchSoon(id ? rowsById.get(id) : undefined)
    }
  }
  // The queues are split by approval once the first page's approvals are known; until then, or when they fail,
  // the full list stays flat. Every view is one list with the section headings among the rows, so rows keep their
  // elements (and focus) when grouping starts or they move.
  const grouped = Boolean(grouping && pageKeys[0]?.every((itemsKey) => approvalPages.get(itemsKey)?.data))
  const labels: Record<SectionId, string> = grouping === 'mine'
    ? { done: t('mrList.sections.doneMine'), pending: t('mrList.sections.pending'), unknown: t('mrList.sections.unknown'), waiting: t('mrList.sections.waitingMine') }
    : { done: t('mrList.sections.doneAny'), pending: t('mrList.sections.pending'), unknown: t('mrList.sections.unknown'), waiting: t('mrList.sections.waitingAny') }
  const sections: Record<SectionId, MergeRequest[]> = { done: [], pending: [], unknown: [], waiting: [] }
  for (const mergeRequest of mergeRequests) {
    const approval = approvalOf(mergeRequest)
    const done = approval && (grouping === 'mine' ? approval.byMe : approval.count > 0)
    sections[approval ? done ? 'done' : 'waiting' : approvalPending(mergeRequest) ? 'pending' : 'unknown'].push(mergeRequest)
  }
  // A view of one section shows it from the start, then the rows whose approval is still loading or unknown.
  const view: ApprovalView = grouping ? approvalView : 'all'
  const shown: SectionId[] | null = view === 'all'
    ? grouped ? SECTION_IDS.filter((id) => sections[id].length > 0 || id === 'waiting' || id === 'done') : null
    : SECTION_IDS.filter((id) => id === view || ((id === 'pending' || id === 'unknown') && sections[id].length > 0))
  // With pages still to load, more MRs can join a section, so its count is shown as a lower bound.
  const countLabel = (label: string, count: number, atLeast: boolean) => t(atLeast ? 'mrList.sections.headingAtLeast' : 'mrList.sections.heading', { count, label })
  const sectionCount = (id: SectionId) => countLabel(labels[id], sections[id].length, !complete || (id !== 'pending' && sections.pending.length > 0))
  const order = shown ? shown.flatMap(id => sections[id]) : mergeRequests
  const items: ReactNode[] = shown ? shown.flatMap((id) => [
    // The chosen section is the view's name, so only the others get a heading.
    ...(view === 'all' || id !== view ? [<li className={styles.sectionHeading} key={`section:${id}`}>
      <Surface renderAs={GroupLabel} divider="bottom" as="h2" className={styles.sectionHeadingText}>{sectionCount(id)}</Surface>
    </li>] : []),
    ...sections[id].map(row),
  ]) : mergeRequests.map(row)
  const viewIsEmpty = view !== 'all' && sections[view].length === 0 && complete && sections.pending.length === 0
  const option = (id: Exclude<ApprovalView, 'all'>) => grouped ? sectionCount(id) : labels[id]
  return <>
    {grouping ? <div className={styles.approvalBar}>
      <ToggleGroup<ApprovalView> required size="sm" label={t('mrList.approvalView.aria')} onValueChange={onApprovalViewChange} value={view}>
        <ToggleGroupItem value="all">{countLabel(t('mrList.approvalView.all'), mergeRequests.length, !complete)}</ToggleGroupItem>
        <ToggleGroupItem value="waiting">{option('waiting')}</ToggleGroupItem>
        <ToggleGroupItem value="done">{option('done')}</ToggleGroupItem>
      </ToggleGroup>
    </div> : null}
    {approvalsError && !grouped ? <StatusText as="div" className={styles.approvalsError} size="sm">{t('mrList.results.approvalsError', { error: approvalsError.message })}</StatusText> : null}
    <RovingRows order={order.map(mr => mr.projectId + '-' + mr.iid)} aria-label={t('mrList.results.aria')} className={styles.rows} onPointerLeave={() => { hoveredRow.current = undefined; prefetchSoon(undefined) }} onPointerOver={prefetchHovered} role="list">{items}</RovingRows>
    {viewIsEmpty ? <div className={styles.approvalEmpty}>
      <StatusText>{t('mrList.approvalView.empty', { label: labels[view] })}</StatusText>
      <Button onClick={() => onApprovalViewChange('all')}>{t('mrList.approvalView.showAll')}</Button>
    </div> : null}
  </>
}

/** How long the pointer rests on a row before its MR is read ahead; passing over rows reads nothing. */
const PREFETCH_DELAY_MS = 250

/** The reads every opened MR makes whichever tab it opens on, keyed as MergeRequestDetail keys them. */
function prefetchMergeRequest(queryClient: QueryClient, sessionId: string, mergeRequest: MergeRequest) {
  const { iid, projectId } = mergeRequest
  prefetchGitLabQuery(queryClient, sessionId, { iid, kind: 'mr' as const, projectId })
  prefetchGitLabQuery(queryClient, sessionId, { iid, kind: 'approvals', projectId } as ApprovalsQuery)
}

const rowApprovals = new Map<string, Approval>()
/** One object per approval mark, so a memoized row sees the same approval as long as its mark is the same. */
function rowApproval(byMe: boolean, count: number): Approval {
  const key = `${byMe}:${count}`
  let approval = rowApprovals.get(key)
  if (!approval) rowApprovals.set(key, approval = { byMe, count })
  return approval
}

function keepApprovalStates(pages: GitLabPageState<MrApproval[]>[]): GitLabPageState<MrApproval[]>[] {
  return pages
}

/** Labels shown on a row before the rest fold into 「+N」. */
const ROW_LABELS = 3

/** What a row does, the same functions for every row and render. */
interface RowHandlers { focus: (mergeRequest: MergeRequest) => void; open: (mergeRequest: MergeRequest) => void; openPipeline: (url: string) => Promise<void>; preview: (mergeRequest: MergeRequest, closeAt?: PointerSpot) => void; togglePinned: (mergeRequest: MergeRequest) => void }

/** Memoized: opening an MR or moving the preview renders only the rows whose marks change, not the whole list. */
const MergeRequestResultRow = memo(function MergeRequestResultRow({ approval, approvalPending, handlers, mergeRequest, orderBy, pinned, previewing, selected, showProject, unread }: { approval: Approval | null; approvalPending: boolean; handlers: RowHandlers; mergeRequest: MergeRequest; orderBy: OrderBy; pinned: boolean; previewing: boolean; selected: boolean; showProject: boolean; unread: number | undefined }) {
  const t = useT()
  const labels = mergeRequest.labels ?? []
  const hiddenLabels = labels.slice(ROW_LABELS)
  // The time matches the order of the list; GitLab's creation time is used once the MR carries it.
  const createdAt = mergeRequest.createdAt
  const byCreation = orderBy === 'created_at' && Boolean(createdAt)
  // CI is shown only when GitLab included it; the row does not offer a lookup.
  const pipeline = mergeRequest.pipeline
  const hasUnread = unread !== undefined && unread > 0
  const project = showProject ? mergeRequest.projectPath || t('mrList.row.project', { id: mergeRequest.projectId }) : ''
  const pinButton = <IconButton label={pinned ? t('mrList.row.unpinAria', { iid: mergeRequest.iid }) : t('mrList.row.pinAria', { iid: mergeRequest.iid })} tone={pinned ? 'primary' : undefined} onClick={() => handlers.togglePinned(mergeRequest)} tooltip={pinned ? t('mrList.row.unpin') : t('mrList.row.pin')}>{pinned ? <PushPinIcon /> : <PushPinOutlinedIcon />}</IconButton>

  return (
    <ListRow
      actions={<>
        {previewing
          ? <IconButton label={t('mrList.row.closePreviewAria', { iid: mergeRequest.iid })} pressed tone="primary" onClick={() => handlers.preview(mergeRequest)} tooltip={t('mrList.row.closePreview')}><VisibilityOffOutlinedIcon /></IconButton>
          : <IconButton label={t('mrList.row.previewAria', { iid: mergeRequest.iid })} onClick={(event) => handlers.preview(mergeRequest, event.detail > 0 ? { x: event.clientX, y: event.clientY } : undefined)} tooltip={t('mrList.row.preview')}><VisibilityOutlinedIcon /></IconButton>}
        {pipeline?.webUrl ? <IconButton label={t('mrList.row.openPipelineAria', { iid: mergeRequest.iid })} onClick={() => void handlers.openPipeline(pipeline.webUrl)} tooltip={t('mrList.row.openPipeline')}><LaunchRoundedIcon /></IconButton> : null}
        {pinned ? null : pinButton}
      </>}
      // The state leads the row as an icon, so a list reads by shape and colour before words.
      leading={<MergeRequestStateIcon state={mergeRequest.state} />}
      leadingLine="itemTitle"
      // A pinned row keeps its pin in view: the mark and the button to unpin are one control.
      stickyActions={pinned ? pinButton : undefined}
      mrId={`${mergeRequest.projectId}-${mergeRequest.iid}`}
      onFocus={() => handlers.focus(mergeRequest)}
      onOpen={() => handlers.open(mergeRequest)}
      onPreview={() => handlers.preview(mergeRequest)}
      previewing={previewing}
      // The last line keeps room for the buttons itself (rowMeta in MergeRequestList.module.css).
      reserveActionsSpace={false}
      selected={selected}
    >
      {/* The title comes first, as in a sidebar tab, so the same MR is found by the same words in both. */}
      <ItemTitle as="h6" lines={2}>{listTitle(mergeRequest)}</ItemTitle>
      <Row className={styles.rowMeta}>
        {/* One line, so its separators stay between its items; only a long project path is cut, and the labels wrap. */}
        <Row className={styles.rowSource} gap={8}>
          {/* States first, as icons with counts; their names are in the tooltips. */}
          {mergeRequest.draft ? <StateIcon icon={<EditNoteRoundedIcon />} label={t('mrList.row.draft')} /> : null}
          {pipeline ? <PipelineStatus iconOnly status={pipeline.status} /> : null}
          <ApprovalStatus approval={approval} pending={approvalPending} state={mergeRequest.state} />
          {hasUnread ? <Tooltip content={t('mrList.row.unread', { count: unread })} describes><CountBadge label={t('mrList.row.unreadAria', { count: unread })} icon={<MarkChatUnreadRoundedIcon />} count={unread} /></Tooltip> : null}
          <Meta tone="inherit" weight="medium">{mergeRequest.author.name}</Meta>
          <Meta aria-hidden>·</Meta>
          <Row className={styles.rowReference} gap={4}>
            {project ? <Tooltip content={`${project} !${mergeRequest.iid}`}><Meta className={styles.rowProject} truncate>{project}</Meta></Tooltip> : null}
            <Meta>!{mergeRequest.iid}</Meta>
          </Row>
          <Meta aria-hidden>·</Meta>
          <RelativeTime prefix={byCreation ? t('mrList.row.created') : t('mrList.row.updated')} value={byCreation && createdAt ? createdAt : mergeRequest.updatedAt} />
        </Row>
        {labels.slice(0, ROW_LABELS).map((label) => <Tag key={label}>{label}</Tag>)}
        {hiddenLabels.length ? <Tooltip content={hiddenLabels.join(', ')}><Tag aria-label={t('mrList.row.moreLabels', { count: hiddenLabels.length, labels: hiddenLabels.join(', ') })}>{`+${hiddenLabels.length}`}</Tag></Tooltip> : null}
      </Row>
    </ListRow>
  )
})

/** Approval beside the state: who approved, or that an open MR has none yet. A placeholder while loading; nothing when unknown. */
function ApprovalStatus({ approval, pending, state }: { approval: Approval | null; pending: boolean; state: string }) {
  const t = useT()
  if (!approval && pending) return <div aria-label={t('mrList.approval.pending')} className={styles.approvalPending} role="img" />
  if (!approval) return null
  if (approval.count === 0 && state !== 'opened') return null
  return <ApprovalIcon approval={approval} />
}
