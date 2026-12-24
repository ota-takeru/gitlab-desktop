import { Freshness } from '../../components/ReadView'
import { usePagedRead } from '../shared/usePagedRead'
import { useDismiss } from '../../app/commands/useCommands'
import { ScreenStack } from '../../app/stack/ScreenStack'
import ArrowUpwardRoundedIcon from '../../ui/icons/ArrowUpwardRounded'
import FolderOutlinedIcon from '../../ui/icons/FolderOutlined'
import InsertDriveFileOutlinedIcon from '../../ui/icons/InsertDriveFileOutlined'
import LinkRoundedIcon from '../../ui/icons/LinkRounded'
import RefreshRoundedIcon from '../../ui/icons/RefreshRounded'
import { Breadcrumbs } from '../../ui/Breadcrumbs'
import { Button } from '../../ui/Button'
import { ButtonLink } from '../../ui/ButtonLink'
import { IconButton } from '../../ui/IconButton'
import { TextLink } from '../../ui/TextLink'
import { Tooltip } from '../../ui/Tooltip'
import { useMemo, useRef, useState, type ReactNode } from 'react'

import { Surface } from '../../ui/Surface'
import { paneResults } from '../../components/paneMotion'
import { ListRow } from '../../components/ListRow'
import { MarkdownLinkProvider } from '../../components/MarkdownLinks'
import { RovingRows } from '../../app/commands/RovingRows'
import { Screen, TopBar } from '../../app/shell/Screen'
import { Scroll } from '../../ui/Scroll'
import { PaneEmpty, PaneHeader, PaneStatus } from '../../components/Pane'
import { Pager } from '../../components/Pager'
import { useT } from '../../i18n/useT'
import { isMediaPath, renderedFileKind } from '../../lib/renderedFiles'
import { languageForPath } from '../../lib/syntaxHighlight'
import type { BlobQuery, FileQuery, RepositoryCommitsQuery, TreeEntry, TreeQuery } from '../../types/gitlab'
import { useConnection } from '../connections/connectionContext'
import { BlameProvider } from '../mergeRequests/BlamePanel'
import { LineOriginLayout, LineOriginPanel } from '../mergeRequests/LineOriginPanel'
import { useLineOrigin, useOriginLines, type OriginSource } from '../mergeRequests/useLineOrigin'
import { BranchSelect } from './BranchSelect'
import { FullFileView } from '../mergeRequests/FullFileView'
import { ProjectRead } from './ProjectRead'
import { useGitLabQuery } from '../shared/useGitLabQuery'
import { Row } from '../../ui/Row'
import styles from './CodeBrowser.module.css'
import layout from './layout.module.css'
import { Body, Meta } from '../../ui/Text'

/** Where the code browser is: a branch (none for the default one), a folder, and the file open in it. */
export interface CodeLocation {
  ref?: string
  /** The folder shown, '' for the top. */
  path: string
  /** The file shown instead of the folder, by its path and the blob id from the listing. */
  file?: { path: string; sha: string }
}

/**
 * A project's repository, one folder at a time; a file opens in place with
 * line numbers and highlighting. Read only, and fetched only when shown.
 */
export function CodeBrowser({ location, navigation, onNavigate, onShowHistory, projectId, projectName, projectUrl }: { location: CodeLocation; navigation?: ReactNode; onNavigate: (next: CodeLocation) => void; /** Shows the commits of the folder or file on screen. */ onShowHistory?: (path: string) => void; projectId: string; projectName: string; projectUrl?: string }) {
  const { session } = useConnection()
  const t = useT()
  const { file, path, ref } = location
  // Pages of a large folder; a different folder or branch starts at its first page.
  const folderKey = `${ref ?? ''}\n${path}`
  const [page, setPage] = usePagedRead(folderKey)
  const mediaOnly = isMediaPath(file?.path)
  const treeQuery = useMemo<TreeQuery | null>(() => file ? null : { kind: 'tree', page, path, projectId, ...(ref ? { ref } : {}) }, [file, page, path, projectId, ref])
  const tree = useGitLabQuery(session?.id ?? null, session ? treeQuery : null, { keepPrevious: true })
  // The latest commit of the branch. A file is read at it, so a refresh brings a newer version and blame belongs to the
  // lines shown. When it cannot be had, the file is the version that the folder listed.
  const headQuery = useMemo<RepositoryCommitsQuery>(() => ({ kind: 'repositoryCommits', page: 1, projectId, ...(ref ? { ref } : {}) }), [projectId, ref])
  const head = useGitLabQuery(session?.id ?? null, session ? headQuery : null)
  const headSha = head.data?.[0]?.id
  const headUnknown = !headSha && !head.data && !head.error
  const sourceQuery = useMemo<FileQuery | BlobQuery | null>(() => {
    if (!file || mediaOnly || headUnknown) return null
    return headSha ? { kind: 'file', path: file.path, projectId, sha: headSha } : { kind: 'blob', projectId, sha: file.sha }
  }, [file, headSha, headUnknown, mediaOnly, projectId])
  // The version on screen stays until the newer one is there; another file does not.
  const source = useGitLabQuery<FileQuery | BlobQuery>(session?.id ?? null, session ? sourceQuery : null, { keepPrevious: (previous) => previous.kind === 'file' && previous.path === file?.path })
  const [shownSha, setShownSha] = useState<string>()
  if (source.data && !source.previous && shownSha !== headSha) setShownSha(headSha)
  const [blameOpen, setBlameOpen] = useState(false)
  // Blame needs the commit the lines on screen were read at.
  const blameSha = source.previous ? shownSha : headSha
  const originSource: OriginSource | null = file && blameSha && source.data && session ? { newPath: file.path, oldPath: file.path, projectId, projectUrl, sessionId: session.id, sha: blameSha } : null
  const fileScroll = useRef<HTMLDivElement>(null)
  const origin = useLineOrigin({ file: file && originSource ? `${blameSha}\n${file.path}` : null, path: file?.path ?? null, scrollRef: fileScroll })
  const originLines = useOriginLines(originSource, origin.choice)
  useDismiss(origin.close, { when: origin.choice !== null })

  if (!session) {
    return <Screen header={<TopBar />}><PaneEmpty description={t('project.connect.code')} title={t('project.connect.title')}><ButtonLink href="#client/settings" variant="solid">{t('project.connect.openSettings')}</ButtonLink></PaneEmpty></Screen>
  }

  // An image or a video is no text to read: once its version is known, or cannot be, it reads itself.
  const mediaRead = { ...head, data: head.data ?? (head.error ? [] : null), error: null }
  const refreshSource = () => { head.refresh(); if (source.error) source.refresh() }
  const sourceRead = { ...source, loading: source.loading || headUnknown, refresh: refreshSource, refreshing: source.refreshing || (head.refreshing && Boolean(source.data)) }
  const refreshTree = () => { head.refresh(); tree.refresh() }
  const shown = !file ? { ...tree, refresh: refreshTree } : mediaOnly ? mediaRead : sourceRead
  const segments = path ? path.split('/') : []
  const openFolder = (folder: string) => onNavigate({ path: folder, ref })
  const entries = sortEntries(tree.data ?? [])
  // Relative images in a Markdown file are read from the same branch. An image or video file is read at the branch's latest
  // commit when that is known, so that a newer version is not hidden by the one kept under the branch's name.
  const mediaRef = renderedFileKind(file?.path) === 'markdown' ? ref : headSha ?? ref
  const markdownRepository = file ? { projectId, path: file.path, ...(mediaRef ? { ref: mediaRef } : {}) } : undefined
  const canBlame = originSource !== null

  return (
    <Screen as="section" scroll={false} header={<>
      <PaneHeader
        actions={<>{onShowHistory && (file || path) ? <Button onClick={() => onShowHistory(file?.path ?? path)}>{t(file ? 'project.history.ofFile' : 'project.history.ofFolder')}</Button> : null}{canBlame ? <Button variant="outline" pressed={blameOpen} onClick={() => setBlameOpen((value) => !value)}>{t('review.diff.blame')}</Button> : null}<Tooltip content={t('project.refresh')}><span><IconButton label={t('project.refresh')} disabled={shown.loading || shown.refreshing} onClick={shown.refresh}><RefreshRoundedIcon /></IconButton></span></Tooltip></>}
        navigation={navigation}
        title={t('project.code.title', { project: projectName })}
      >
        <Row className={layout.shrinkable} gap={8}>
          <BranchSelect onChange={(next) => onNavigate({ path: '', ...(next ? { ref: next } : {}) })} projectId={projectId} value={ref} />
          <Breadcrumbs label={t('project.code.location')} className={layout.shrinkable} maxItems={6}>
            {segments.length || file ? <TextLink onClick={() => openFolder('')}>{projectName}</TextLink> : <Body tone="ink">{projectName}</Body>}
            {segments.map((segment, index) => {
              const folder = segments.slice(0, index + 1).join('/')
              return index < segments.length - 1 || file
                ? <TextLink key={folder} onClick={() => openFolder(folder)}>{segment}</TextLink>
                : <Body key={folder} tone="ink">{segment}</Body>
            })}
            {file ? <Body mono tone="ink">{file.path.split('/').at(-1)}</Body> : null}
          </Breadcrumbs>
        </Row>
      </PaneHeader>
      <PaneStatus announcement={<>{file ? null : tree.data && !tree.previous ? t('project.code.count', { count: entries.length }) : null}<Freshness state={shown} prefix=" · " /></>}>
        {file
          ? <>{file.path}<Freshness state={shown} prefix=" · " /></>
          : tree.data && !tree.previous ? <>{t('project.code.count', { count: entries.length })}{page > 1 || tree.snapshot?.nextPage != null ? ` · ${t('project.status.page', { page })}` : ''}<Freshness state={shown} prefix=" · " /></> : tree.loading || tree.previous ? t('project.code.loading') : null}
      </PaneStatus>
    </>} footer={!file && tree.data && (page > 1 || tree.snapshot?.nextPage != null) ? <Surface divider="top" className={layout.pager}><Pager disabled={tree.refreshing} hasNext={tree.snapshot?.nextPage != null} hasPrevious={page > 1} onNext={() => setPage(tree.snapshot!.nextPage!)} onPrevious={() => setPage(Math.max(1, page - 1))} page={page} /></Surface> : null}>
      <div className={styles.stack}>
      <ScreenStack activeKey={file ? 'file' : 'tree'} className={styles.entry} max={2}>
      <LineOriginLayout marked={originLines.marked} onPick={origin.choose} sides={originSource ? 'new' : null} panel={origin.choice && originSource ? <LineOriginPanel choice={origin.choice} onClose={origin.close} onNarrow={origin.narrow} panelRef={origin.panelRef} source={originSource} state={originLines} /> : null}>
      <Scroll aria-busy={!file && tree.previous} className={paneResults(!file && tree.previous)} ref={fileScroll}>
        <ProjectRead state={shown} failed={shown.error ? errorMessage(shown.error, Boolean(file), path, t) : ''} refreshFailed={t('project.code.refreshFailed', { message: shown.error?.message ?? '' })}>
          {file
            ? <>

                <MarkdownLinkProvider instanceUrl={session.instanceUrl} projectUrl={projectUrl} repository={markdownRepository} sessionId={session.id}>
                  {canBlame && blameSha
                    ? <BlameProvider enabled={blameOpen} key={`${blameSha}:${file.path}`} newPath={file.path} oldPath={file.path} projectId={projectId} sessionId={session.id} sha={blameSha}>
                      <FullFileView blameEnabled={blameOpen} content={source.data?.content} key={file.path} language={languageForPath(file.path)} loading={sourceRead.loading} path={file.path} />
                    </BlameProvider>
                    : <FullFileView key={file.path} content={source.data?.content} language={languageForPath(file.path)} loading={sourceRead.loading} path={file.path} />}
                </MarkdownLinkProvider>
            </>
            : <>
              {tree.data && entries.length === 0 && !path ? <PaneEmpty description={t('project.code.empty.description')} icon={<FolderOutlinedIcon />} title={t('project.code.empty.title')} /> : null}
              {tree.data && (entries.length || path) ? <RovingRows aria-label={t('project.code.label')} className={layout.list}>
                {path ? <ListRow ariaLabel={t('project.code.parentFolder')} leading={<ArrowUpwardRoundedIcon className={layout.rowIcon} />} onOpen={() => openFolder(segments.slice(0, -1).join('/'))}><Body>..</Body></ListRow> : null}
                {entries.map((entry) => <TreeRow entry={entry} key={entry.path} onOpenFile={() => onNavigate({ file: { path: entry.path, sha: entry.id }, path, ref })} onOpenFolder={() => openFolder(entry.path)} />)}
              </RovingRows> : null}
            </>}
        </ProjectRead>
      </Scroll>
      </LineOriginLayout>
      </ScreenStack>
      </div>
    </Screen>
  )
}

function TreeRow({ entry, onOpenFile, onOpenFolder }: { entry: TreeEntry; onOpenFile: () => void; onOpenFolder: () => void }) {
  const t = useT()
  const icon = entry.type === 'tree' ? <FolderOutlinedIcon className={`${layout.rowIcon} ${layout.placeIcon}`} /> : entry.type === 'commit' ? <LinkRoundedIcon className={layout.rowIcon} /> : <InsertDriveFileOutlinedIcon className={layout.rowIcon} />
  // A submodule points at another repository, so it has nothing to open here.
  return <ListRow disabled={entry.type === 'commit'} leading={icon} onOpen={entry.type === 'tree' ? onOpenFolder : onOpenFile}>
    <Row className={layout.shrinkable} gap={8}>
      <Body className={layout.shrinkable} mono truncate>{entry.name}</Body>
      {entry.type === 'commit' ? <Meta>{t('project.code.submodule')}</Meta> : null}
    </Row>
  </ListRow>
}

/** Folders first, then files, each by name, as GitLab shows a repository. */
function sortEntries(entries: TreeEntry[]): TreeEntry[] {
  return [...entries].sort((left, right) => Number(left.type !== 'tree') - Number(right.type !== 'tree') || left.name.localeCompare(right.name))
}

function errorMessage(error: { code?: string; message: string }, file: boolean, path: string, t: ReturnType<typeof useT>): string {
  if (error.code !== 'NOT_FOUND') return error.message
  if (file) return t('project.code.fileNotFound')
  return t(path ? 'project.code.folderNotFound' : 'project.code.repositoryNotFound')
}
