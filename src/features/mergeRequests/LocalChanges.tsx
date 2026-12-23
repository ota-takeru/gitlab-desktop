import RefreshRoundedIcon from '../../ui/icons/RefreshRounded'
import { Alert } from '../../ui/Alert'
import { Button } from '../../ui/Button'
import { Select } from '../../ui/Select'
import styles from './LocalChanges.module.css'
import { IconButton } from '../../ui/IconButton'
import { Input } from '../../ui/Input'
import { Tooltip } from '../../ui/Tooltip'
import { Body, Code, Hint, Meta, StatusText } from '../../ui/Text'
import { textClass } from '../../ui/textClass'
import { useContext, useEffect, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'

import { RelativeTime } from '../../components/RelativeTime'
import { delayedReveal } from '../../components/paneMotion'
import { shortSha } from '../../lib/format'
import { findLocalRepository, findOwnLocalRepositories, getLocalFile, getLocalRepository, getLocalScanFolders, getLocalStatus, linkLocalRepository, onOtherBranch, pickLocalRepositoryFolder, setLocalScanFolders, summarizeLocalStatus, unlinkLocalRepository, type LocalCommit, type LocalRepository, type LocalScope, type OwnProjectSearch } from '../../lib/localRepository'
import { normalizeGitLabError } from '../../lib/gitlab'
import { DiffViewer } from './DiffViewer'
import { PreviewFileTree } from './DiffFileTree'
import navigatorStyles from './FileNavigator.module.css'
import { Scroll } from '../../ui/Scroll'
import { Surface } from '../../ui/Surface'
import { GroupLabel } from '../../ui/Text'
import { localImagesKey } from '../../components/useGitLabImage'
import { isImageOnlyPath } from '../../lib/renderedFiles'
import { useT } from '../../i18n/useT'
import { Row } from '../../ui/Row'
import { useAction } from '../../components/useAction'
import { ConnectionContext } from '../connections/connectionContext'
import { localReviewScope } from '../shared/preferences'
import { consumeLocalPrefetch, localPrefetchAttempt, localChangesQuery, localPreviewKey } from './localChangesQuery'

const NO_COMMENT = () => undefined

/**
 * Reads when the window regains focus, as after editing in another app. A read
 * under way may have passed what was edited, so one more follows when it ends.
 */
function useReadOnFocus(reading: boolean, read: () => void) {
  const latest = useRef({ read, reading })
  const queued = useRef(false)
  useEffect(() => { latest.current = { read, reading } })
  useEffect(() => {
    const handle = () => {
      if (latest.current.reading) queued.current = true
      else latest.current.read()
    }
    window.addEventListener('focus', handle)
    return () => window.removeEventListener('focus', handle)
  }, [])
  useEffect(() => {
    if (reading || !queued.current) return
    queued.current = false
    latest.current.read()
  }, [reading])
}

/**
 * The project's linked clone. When none is linked, the clone is looked for
 * below the user's scan folders and linked by the native side when found.
 */
function useLinkedRepository(sessionId: string, projectId: string, projectPath: string | null) {
  const client = useQueryClient()
  const repositoryKey = ['localRepository', sessionId, projectId]
  const repository = useQuery({ queryFn: () => getLocalRepository(sessionId, projectId), queryKey: repositoryKey, staleTime: Infinity })
  const foundKey = ['localRepositoryFind', sessionId, projectId, projectPath]
  const search = async (explicit: boolean) => {
    const next = await findLocalRepository(sessionId, projectId, projectPath ?? '', explicit)
    if (next.repository) client.setQueryData(repositoryKey, next.repository)
    return next
  }
  const found = useQuery({
    enabled: repository.data === null && Boolean(projectPath),
    queryFn: () => search(false),
    queryKey: foundKey,
    staleTime: 60_000,
  })
  // Asked for by the user, so a project they unlinked is searched for too.
  const searchNow = () => client.fetchQuery({ queryFn: () => search(true), queryKey: foundKey, staleTime: 0 }).catch(() => undefined)
  return { found, foundKey, linked: repository.data ?? null, repository, repositoryKey, searchNow }
}

/**
 * The clone's state for the 「ローカルの変更」 button, read when the MR opens and
 * whenever the window regains focus, so local work is noticed without opening
 * the view. Nothing is shown when no clone is linked or found.
 */
export function LocalStatusBadge({ headSha, projectId, projectPath, sessionId, sourceBranch }: { headSha: string; projectId: string; projectPath: string | null; sessionId: string; sourceBranch?: string }) {
  const t = useT()
  const { found, linked, repository } = useLinkedRepository(sessionId, projectId, projectPath)
  const status = useQuery({ enabled: Boolean(linked), queryFn: () => getLocalStatus(sessionId, projectId, headSha, sourceBranch), queryKey: ['localStatus', sessionId, projectId, headSha, sourceBranch, linked?.path], staleTime: 0 })
  useReadOnFocus(status.isFetching || found.isFetching, () => {
    if (linked) void status.refetch()
    else if (repository.data === null && projectPath) void found.refetch()
  })
  if (!linked) return null
  const summary = status.data ? summarizeLocalStatus(status.data, sourceBranch, t) : status.error ? { label: t('review.local.unreadable'), tone: 'warning' as const } : null
  if (!summary) return null
  return <span className={`${textClass('meta', { line: 'inherit' })} ${styles.status} ${styles[`${summary.tone}Tone`]}`}>{summary.label}</span>
}

/**
 * The MR's changes as they are in the user's own clone: its working tree
 * (unpushed commits, uncommitted edits and untracked files) against the MR head. Read-only:
 * nothing here comments, fetches or changes the clone. Files marked as viewed are kept on this computer.
 */
export function LocalChanges({ fromSha, headSha, onScopeChange, onSelectFile, onViewChange, projectId, projectPath, scope: heldScope, selectedFile, sessionId, sourceBranch, userId, view: chosenView }: { /** All the local work, the uncommitted part, or one local commit, when the caller keeps it; it applies only without `fromSha`. */ scope?: LocalScope; onScopeChange?: (scope: LocalScope) => void; /** Compared from this commit instead of the MR head. */ fromSha?: string; headSha: string; onSelectFile: (path: string) => void; /** The diff or whole-file view, when the caller keeps it so it stays when the MR's commits are shown instead. */ view?: 'diff' | 'file'; onViewChange?: (view: 'diff' | 'file') => void; projectId: string; projectPath: string | null; selectedFile: string | null; sessionId: string; sourceBranch?: string; userId: string }) {
  const t = useT()
  const client = useQueryClient()
  const { found, foundKey, linked, repository, repositoryKey, searchNow } = useLinkedRepository(sessionId, projectId, projectPath)
  // The working tree changes outside the app, so it is read again each time the view opens
  // and when the window regains focus. The last diff read stays in memory and is shown until then.
  // All the local work, the uncommitted part, or one local commit. A range of the MR's commits always ends in all of it.
  const [ownScope, setOwnScope] = useState<LocalScope>('all')
  const scope = fromSha ? 'all' : heldScope ?? ownScope
  const setScope = onScopeChange ?? setOwnScope
  const commit = typeof scope === 'object' ? scope.commit : undefined
  const target = { sessionId, projectId, headSha, sourceBranch }
  const [warmed] = useState(() => localPrefetchAttempt(client, target, linked?.path, fromSha, scope))
  useEffect(() => { if (warmed) consumeLocalPrefetch(warmed) }, [warmed])
  const forceRefresh = useRef(false)
  const query = localChangesQuery(target, linked?.path, fromSha, scope)
  const changes = useQuery({ ...query, queryFn: (context) => {
    if (!forceRefresh.current) return query.queryFn(context)
    forceRefresh.current = false
    return query.queryFn(context, true)
  }, enabled: Boolean(linked), refetchOnMount: warmed ? false : undefined, staleTime: 0 })
  const preview = useQuery<string[] | null>({ queryKey: localPreviewKey(query.queryKey), queryFn: () => null, enabled: false })
  const previewPaths = changes.isPending && !changes.error ? preview.data : null
  // The commits last listed stay to choose from while another part is read, or when it could not be read.
  const [listedCommits, setListedCommits] = useState<LocalCommit[]>([])
  const listed = changes.data?.localCommits
  if (listed && listed !== listedCommits) setListedCommits(listed)
  const [ownView, setOwnView] = useState<'diff' | 'file'>('diff')
  const view = chosenView ?? ownView
  const { busy: unlinking, run: runUnlinking } = useAction()
  const [unlinkError, setUnlinkError] = useState<string | null>(null)
  // Linking or unlinking replaces the focused control, so focus moves to its
  // counterpart as soon as that mounts.
  const focusAfter = useRef<'linked' | 'unlinked' | null>(null)
  const focusOnMount = (target: 'linked' | 'unlinked') => (node: HTMLElement | null) => {
    if (node && focusAfter.current === target) {
      node.focus()
      focusAfter.current = null
    }
  }
  // The shown file as it is now, or as the chosen commit has it, for the whole-file view and for opening the lines between hunks.
  // A chosen file not in these changes shows none: the diff says it is missing.
  const shown = selectedFile === null ? changes.data?.diffs[0] : changes.data?.diffs.find((diff) => (diff.newPath || diff.oldPath) === selectedFile)
  // An image other than an SVG has no text to read; it is shown from the clone's file.
  const readable = Boolean(shown && !shown.deletedFile && !shown.tooLarge && !isImageOnlyPath(shown.newPath))
  // One query per file, read again with the changes, so a refresh keeps showing the current body until the new one arrives.
  const file = useQuery({ enabled: readable, queryFn: () => getLocalFile(sessionId, projectId, shown?.newPath ?? '', sourceBranch, commit), queryKey: ['localFile', sessionId, projectId, sourceBranch, shown?.newPath, linked?.path, commit], staleTime: 0 })
  const reload = (force = false) => {
    if (changes.isFetching) return
    forceRefresh.current = force
    void changes.refetch()
    void client.invalidateQueries({ queryKey: localImagesKey(sessionId, projectId) })
    if (readable) void file.refetch()
  }
  useReadOnFocus(changes.isFetching, () => { if (linked) reload() })
  const instanceUrl = useContext(ConnectionContext)?.session?.instanceUrl

  if (repository.isPending) return <StatusText className={`${delayedReveal} ${styles.waiting}`} role="status">{t('review.local.checkingLink')}</StatusText>
  if (repository.error) return <Alert tone="danger">{t('review.local.linkReadError', { message: normalizeGitLabError(repository.error).message })}</Alert>
  if (!linked) return <LinkRepository fieldRef={focusOnMount('unlinked')} onLinked={(next) => { focusAfter.current = 'linked'; client.setQueryData(repositoryKey, next) }} projectId={projectId} projectPath={projectPath} search={{ declined: Boolean(found.data?.declined), error: found.error ? normalizeGitLabError(found.error).message : null, notFound: found.data?.repository === null && !found.isFetching, onSearch: () => void searchNow(), searchedAt: found.dataUpdatedAt, searching: found.isFetching }} sessionId={sessionId} userId={userId} />

  const unlink = async () => {
    setUnlinkError(null)
    return await runUnlinking(async () => {
      try {
        await unlinkLocalRepository(sessionId, projectId)
        focusAfter.current = 'unlinked'
        // The native side no longer links this project from the scan folders.
        client.setQueryData(foundKey, { declined: true, repository: null })
        client.setQueryData(repositoryKey, null)
      } catch (error) {
        setUnlinkError(normalizeGitLabError(error).message)
      }
    })
  }
  const data = changes.data
  const imageSource = data ? { after: commit, before: data.comparedSha || undefined, projectId, sessionId, sourceBranch } : undefined
  const error = changes.error ? normalizeGitLabError(changes.error) : null
  const otherBranch = data ? onOtherBranch(data.branch, sourceBranch) : false
  // The work tree read: a `git worktree` of the linked clone when that one is on the MR's branch.
  const readPath = data?.repositoryPath ?? linked.path
  // Facts about the clone, on one line so the diff starts close to the comparison targets.
  const facts = data ? [
    <>{t('review.local.branch')} <Code className={styles.code} tone="ink">{data.branch ?? t('review.local.detachedHead')}</Code></>,
    data.localHead ? <>HEAD <Code className={styles.code} tone="ink">{shortSha(data.localHead)}</Code></> : null,
    data.containsMrHead && !otherBranch && data.aheadCount ? t('review.local.ahead', { count: data.aheadCount }) : null,
    data.untrackedIncluded ? t('review.local.untrackedIncluded', { count: data.untrackedIncluded }) : null,
  ].filter(Boolean) : []
  // The same facts as text, for the tooltip when the line is cut off.
  const factsText = data ? [
    `${t('review.local.branch')} ${data.branch ?? t('review.local.detachedHead')}`,
    data.localHead ? `HEAD ${shortSha(data.localHead)}` : null,
    data.containsMrHead && !otherBranch && data.aheadCount ? t('review.local.ahead', { count: data.aheadCount }) : null,
    data.untrackedIncluded ? t('review.local.untrackedIncluded', { count: data.untrackedIncluded }) : null,
  ].filter(Boolean).join(' · ') : ''
  // Local commits are offered alone only while the clone is on the MR's branch and has the MR head.
  const scopeKey = typeof scope === 'object' ? scope.commit : scope
  const scopeOffered = !fromSha && (scope !== 'all' || Boolean(data?.containsMrHead && !otherBranch && listedCommits.length))
  // A commit chosen before it left the branch stays named, so the field does not go blank.
  const staleCommit = commit && !listedCommits.some(({ sha }) => sha === commit) ? commit : null
  const commitOptions = [
    ...listedCommits.map((commit) => ({ value: commit.sha, label: <><Code className={`${styles.code} ${styles.sha}`} tone="ink">{shortSha(commit.sha)}</Code>{commit.title}</>, selectedLabel: `${shortSha(commit.sha)} ${commit.title}` })),
    ...(staleCommit ? [{ value: staleCommit, label: <Code className={styles.code} tone="ink">{shortSha(staleCommit)}</Code>, selectedLabel: `${shortSha(staleCommit)} ` }] : []),
  ]
  const scopeItems = [
    { value: 'all', label: t('review.local.scope.all') },
    { value: 'uncommitted', label: t('review.local.scope.uncommitted') },
    ...(listedCommits.length ? [{ label: t('review.local.scope.commits'), items: commitOptions }] : commitOptions),
  ]
  const scopeSelect = scopeOffered ? <Select<string> appearance="pill" className={`${styles.noShrink} ${styles.scope}`} items={scopeItems} label={t('review.local.scope.label')} onValueChange={(next) => { setScope(next === 'all' || next === 'uncommitted' ? next : { commit: next }) }} value={scopeKey} /> : null
  // Marks belong to the work tree, the MR's branch and the part of the work shown. Only the file's own diff takes one back:
  // a commit or a push of the same work leaves it as it was read.
  const reviewContext = data && instanceUrl ? { ...localReviewScope({ instanceUrl, userId }), mergeRequestIid: `${sourceBranch ?? ''}:${fromSha ? `from:${fromSha}` : scopeKey}`, projectId: data.repositoryPath, revision: 'local' } : undefined
  const conflicts = data?.diffs.filter((diff) => diff.conflicted).length
  // With diffs, this line is the diff's summary line, which stays in view while the files scroll.
  const lead = <>
    {scopeSelect}
    <Tooltip content={readPath}><Meta className={styles.readPath} truncate><Code className={styles.code} tone="ink">{readPath}</Code></Meta></Tooltip>
    <Tooltip content={factsText}><Meta className={styles.facts} truncate>{facts.map((fact, index) => <span key={index}>{index ? ' · ' : ''}{fact}</span>)}</Meta></Tooltip>
  </>
  const end = <>
        {data?.updatedAt ? <div className={styles.noShrink}><RelativeTime prefix={t('review.local.updatedAt')} value={new Date(data.updatedAt).toISOString()} /></div> : null}
        {changes.isFetching && data ? <StatusText as="span" className={styles.noShrink} role="status" size="sm">{t('review.local.reloading')}</StatusText> : changes.dataUpdatedAt && data ? <div className={styles.noShrink}><RelativeTime prefix={t('review.local.readAt')} value={new Date(changes.dataUpdatedAt).toISOString()} /></div> : null}
        <Tooltip content={t('review.local.reloadTooltip')}><span><IconButton aria-disabled={changes.isFetching} label={t('review.local.reload')} onClick={() => reload(true)} ref={focusOnMount('linked')}><RefreshRoundedIcon /></IconButton></span></Tooltip>
        <Button disabled={unlinking} onClick={() => void unlink()} className={styles.noShrink}>{t('review.local.unlink')}</Button>
  </>
  return (
    <div className={styles.changes}>
      {data?.diffs.length ? null : <Row className={styles.line} gap={8}>{lead}<div className={styles.spacer} />{end}</Row>}
      {unlinkError ? <Alert tone="danger">{t('review.local.unlinkError', { message: unlinkError })}</Alert> : null}
      {error && !data ? <Alert tone="danger">{t('review.local.readError', { message: error.message })}</Alert> : null}
      {error && data ? <Alert tone="warning">{t('review.local.staleError', { message: error.message })}</Alert> : null}
      {changes.isPending && !error ? <StatusText className={previewPaths ? undefined : `${delayedReveal} ${styles.waiting}`} role="status">{t(previewPaths ? 'review.local.previewLoading' : 'review.local.loading')}</StatusText> : null}
      {previewPaths ? <Surface renderAs="nav" divider="right" aria-label={t('review.fileTree.title')} className={styles.previewTree}>
        <Row className={navigatorStyles.treeHeader} gap={8}><GroupLabel>{t('review.fileTree.title')}</GroupLabel></Row>
        {selectedFile ? <Code className={styles.previewPath} tone="ink">{selectedFile}</Code> : null}
        <Scroll className={navigatorStyles.treeRows}><PreviewFileTree displayedPath={selectedFile} paths={previewPaths} onSelect={onSelectFile} /></Scroll>
      </Surface> : null}
      {data && otherBranch ? <Alert tone="warning">{t('review.local.otherBranch', { branch: data.branch ?? '', source: sourceBranch ?? '' })}</Alert> : null}
      {conflicts ? <Alert tone="warning">{t('review.local.conflicts', { count: conflicts })}</Alert> : null}
      {data?.rebase ? <Alert tone="warning">{data.rebase.step && data.rebase.total ? t('review.local.rebasingStep', { step: data.rebase.step, total: data.rebase.total }) : t('review.local.rebasing')}</Alert>
        : data && !data.containsMrHead ? <Alert tone="warning">{data.aheadCount && data.behindCount && !otherBranch ? t('review.local.diverged', { ahead: data.aheadCount, behind: data.behindCount }) : t('review.local.missingMrHead', { sha: shortSha(headSha) })}</Alert> : null}
      {data?.truncated ? <Alert tone="warning">{t('review.local.truncated')}</Alert> : null}
      {data && (data.untrackedCount > data.untrackedIncluded || data.untrackedMore) ? <Alert tone="warning">{t(data.untrackedMore ? 'review.local.untrackedOmittedMore' : 'review.local.untrackedOmitted', { count: data.untrackedCount - data.untrackedIncluded })}</Alert> : null}
      {data && !data.diffs.length && !data.truncated ? <StatusText role="status">{t('review.local.noDiff')}</StatusText> : null}
      {data?.diffs.length ? <DiffViewer allowComments={false} diffs={data.diffs} fileContent={readable ? file.data?.content : null} fileLoading={file.isLoading} localSource={imageSource} key={`local:${fromSha ?? headSha}:${scopeKey}`} revision={`local:${fromSha ?? headSha}:${scopeKey}`} showMissingSelection onComment={NO_COMMENT} onSelectFile={onSelectFile} reviewContext={reviewContext} onViewChange={onViewChange ?? setOwnView} selectedFile={selectedFile} selectedPosition={undefined} summaryEnd={end} summaryLead={lead} view={view} /> : null}
      {view === 'file' && shown?.deletedFile ? <StatusText role="status">{t(commit ? 'review.local.fileDeletedInCommit' : 'review.local.fileDeleted')}</StatusText> : null}
      {view === 'file' && file.error ? <Alert tone="danger">{t('review.local.fileReadError', { message: normalizeGitLabError(file.error).message })}</Alert> : null}
    </div>
  )
}

function LinkRepository({ fieldRef, onLinked, projectId, projectPath, search, sessionId, userId }: { fieldRef: (node: HTMLElement | null) => void; onLinked: (repository: LocalRepository) => void; projectId: string; projectPath: string | null; search: ProjectSearch; sessionId: string; userId: string }) {
  const t = useT()
  const [path, setPath] = useState('')
  const { busy: linking, run: runLinking } = useAction()
  const [error, setError] = useState<string | null>(null)
  const submit = async (folder = path) => {
    if (!projectPath || !folder.trim()) return
    setError(null)
    return await runLinking(async () => {
      try {
        onLinked(await linkLocalRepository(sessionId, projectId, projectPath, folder))
      } catch (cause) {
        setError(normalizeGitLabError(cause).message)
      }
    })
  }
  const pick = async () => {
    setError(null)
    try {
      const folder = await pickLocalRepositoryFolder()
      if (!folder) return
      setPath(folder)
      await submit(folder)
    } catch (cause) {
      setError(normalizeGitLabError(cause).message)
    }
  }
  return (
    <form className={styles.link} onSubmit={(event) => { event.preventDefault(); void submit() }}>
      <Body>{t('review.local.link.description')}</Body>
      <Hint as="span">{t('review.local.link.readOnly', { project: projectPath ?? t('review.local.link.thisProject') })}</Hint>
      {projectPath ? null : <Alert tone="warning">{t('review.local.link.noProjectPath')}</Alert>}
      <Row align="top" gap={8}>
        <Input disabled={linking || !projectPath} onValueChange={setPath} ref={fieldRef} placeholder={'C:\\path\\to\\repository'} aria-label={t('review.local.link.folder')} spellCheck={false} value={path} />
        <Button disabled={linking || !projectPath} onClick={() => void pick()} variant="outline" className={styles.noShrink}>{t('review.local.link.pick')}</Button>
        <Button disabled={linking || !projectPath || !path.trim()} variant="solid" className={styles.noShrink} type="submit">{linking ? t('review.local.link.checking') : t('review.local.link.submit')}</Button>
      </Row>
      {error ? <Alert tone="danger">{error}</Alert> : null}
      <ScanFolders project={projectPath ? { path: projectPath, search } : undefined} sessionId={sessionId} userId={userId} />
    </form>
  )
}

/** The search for this MR's project below the scan folders, as last run. */
interface ProjectSearch {
  declined: boolean
  error: string | null
  notFound: boolean
  onSearch: () => void
  /** When the last search ended; 0 before the first. */
  searchedAt: number
  searching: boolean
}

/**
 * The folders where clones are looked for, so projects are linked without
 * choosing each folder. Saving them searches again for this MR's project, and
 * the projects of the user's own open MRs can be searched for at once.
 */
export function ScanFolders({ project, sessionId, userId }: { project?: { path: string; search: ProjectSearch }; sessionId: string; userId: string }) {
  const t = useT()
  const client = useQueryClient()
  const foldersKey = ['localScanFolders', sessionId]
  const folders = useQuery({ queryFn: () => getLocalScanFolders(sessionId), queryKey: foldersKey, staleTime: Infinity })
  const { busy: saving, run: runSaving } = useAction()
  const [error, setError] = useState<string | null>(null)
  const { busy: ownSearching, run: runOwnSearching } = useAction()
  const [ownResults, setOwnResults] = useState<OwnProjectSearch[] | null>(null)
  const saved = folders.data ?? []
  const save = async (next: string[]) => {
    setError(null)
    return await runSaving(async () => {
      try {
        client.setQueryData(foldersKey, await setLocalScanFolders(sessionId, next))
        await client.invalidateQueries({ queryKey: ['localRepositoryFind', sessionId] })
      } catch (cause) {
        setError(normalizeGitLabError(cause).message)
      }
    })
  }
  const add = async () => {
    setError(null)
    try {
      const folder = await pickLocalRepositoryFolder()
      if (folder) await save([...saved, folder])
    } catch (cause) {
      setError(normalizeGitLabError(cause).message)
    }
  }
  const searchOwn = async () => {
    setError(null)
    return await runOwnSearching(async () => {
      try {
        setOwnResults(await findOwnLocalRepositories(sessionId, userId))
        // Open MRs show the clones linked here without searching again.
        await client.invalidateQueries({ queryKey: ['localRepository', sessionId] })
        await client.invalidateQueries({ queryKey: ['localRepositoryFind', sessionId] })
      } catch (cause) {
        setError(normalizeGitLabError(cause).message)
      }
    })
  }
  const search = project?.search
  const busy = saving || ownSearching || Boolean(search?.searching)
  const projectStatus = !project || !search ? null
    : search.searching ? t('review.local.scan.searching')
    : search.declined ? t('review.local.scan.declined', { project: project.path })
    : saved.length && search.notFound ? t('review.local.scan.notFound', { project: project.path })
    : null
  return (
    <section aria-label={t('review.local.scan.label')} className={styles.scan}>
      <Body>{t('review.local.scan.description')}</Body>
      <Hint as="span">{t('review.local.scan.readOnly')}</Hint>
      {saved.map((folder) => <Row className={styles.line} key={folder} gap={8}>
        <Tooltip content={folder}><Meta className={`${styles.code} ${styles.facts}`} mono tone="ink" truncate>{folder}</Meta></Tooltip>
        <Button aria-label={t('review.local.scan.removeLabel', { folder })} disabled={saving} onClick={() => void save(saved.filter((known) => known !== folder))} className={styles.noShrink}>{t('review.local.scan.remove')}</Button>
      </Row>)}
      <Row className={styles.buttons} gap={8}>
        <Button disabled={saving || folders.isPending} onClick={() => void add()} variant="outline" className={styles.noShrink}>{t('review.local.scan.add')}</Button>
        {project && search ? <Button disabled={busy || !saved.length} onClick={search.onSearch} className={styles.noShrink}>{t('review.local.scan.searchProject')}</Button> : null}
        <Button disabled={busy || !saved.length} onClick={() => void searchOwn()} className={styles.noShrink}>{t('review.local.scan.searchOwn')}</Button>
      </Row>
      {projectStatus ? <StatusText as="span" role="status" size="sm">{projectStatus}{!search?.searching && search?.searchedAt ? <> <RelativeTime prefix={t('review.local.scan.searchedAt')} value={new Date(search.searchedAt).toISOString()} /></> : null}</StatusText> : null}
      {search?.error ? <Alert tone="danger">{t('review.local.scan.searchError', { message: search.error })}</Alert> : null}
      {ownSearching ? <StatusText as="span" role="status" size="sm">{t('review.local.scan.searchingOwn')}</StatusText> : ownResults ? <OwnSearchResults results={ownResults} /> : null}
      {folders.error ? <Alert tone="danger">{t('review.local.scan.readError', { message: normalizeGitLabError(folders.error).message })}</Alert> : null}
      {error ? <Alert tone="danger">{error}</Alert> : null}
    </section>
  )
}

/** What the search for the projects of the user's own open MRs found, one line per project. */
function OwnSearchResults({ results }: { results: OwnProjectSearch[] }) {
  const t = useT()
  if (!results.length) return <StatusText as="span" role="status" size="sm">{t('review.local.scan.ownNone')}</StatusText>
  const linked = results.filter((item) => item.result?.repository).length
  return (
    <section aria-label={t('review.local.scan.ownResults')} className={styles.ownResults}>
      <StatusText as="span" role="status" size="sm">{t('review.local.scan.ownSummary', { count: results.length, linked })}</StatusText>
      {results.map((item) => <Meta key={item.projectId} tone="inherit" truncate>
        <Code className={styles.code} tone="ink">{item.projectPath}</Code>{' — '}
        <span className={textClass(undefined, { tone: item.error ? 'danger' : item.result?.repository ? 'ink' : 'muted' })}>
          {item.error ? t('review.local.scan.ownError', { message: item.error })
            : item.result?.repository ? item.result.repository.path
            : item.result?.declined ? t('review.local.scan.ownDeclined')
            : t('review.local.scan.ownNotFound')}
        </span>
      </Meta>)}
    </section>
  )
}
