import iconStyles from '../../ui/icon.module.css'
import KeyboardArrowDownRoundedIcon from '../../ui/icons/KeyboardArrowDownRounded'
import KeyboardArrowUpRoundedIcon from '../../ui/icons/KeyboardArrowUpRounded'
import DoneRoundedIcon from '../../ui/icons/DoneRounded'
import AccountTreeOutlinedIcon from '../../ui/icons/AccountTreeOutlined'
import ViewListOutlinedIcon from '../../ui/icons/ViewListOutlined'
import { IconButton } from '../../ui/IconButton'
import { navItem } from '../../ui/navItem'
import { Pressable } from '../../ui/Pressable'
import { Input } from '../../ui/Input'
import { ToggleGroup, ToggleGroupItem } from '../../ui/ToggleGroup'
import styles from './FileNavigator.module.css'
import viewer from './DiffViewer.module.css'
import { Tooltip } from '../../ui/Tooltip'
import { Body, GroupLabel, Meta, StatusText } from '../../ui/Text'
import { textClass } from '../../ui/textClass'
import { memo } from 'react'
import { Surface } from '../../ui/Surface'
import type { Diff } from '../../types/gitlab'
import { DiffFileTree, FileThreadMark } from './DiffFileTree'
import { splitPath } from './diffFileOrder'
import { LineCounts } from './diffShared'
import { PathTooltip } from './PathTooltip'
import { PathTooltipGroup } from '../../ui/PathTooltip'
import { fileRowLabel, fileRowNotes, sameThreadCount, type FileThreadCount } from './diffLineThreads'
import { sameLineCounts, type DiffLineCounts } from './diffParser'
import { useT } from '../../i18n/useT'
import { Row } from '../../ui/Row'
import { Scroll } from '../../ui/Scroll'
import { useDiffSession } from './DiffSession'

export function FileSearch({ inTree }: { inTree: boolean }) {
  const t = useT()
  const { fileSearch, setFileSearch, displayedFileMatchIndex, fileSearchMatches, navigateFileSearch } = useDiffSession()
  return <Input onValueChange={setFileSearch} placeholder={inTree ? t('review.fileTree.filter') : t('review.fileTree.search')} size="sm" value={fileSearch} aria-label={t('review.fileTree.search')} trailing={inTree ? undefined : <><Meta aria-live="polite" className={viewer.matchCount}>{fileSearch.trim() ? `${displayedFileMatchIndex >= 0 ? displayedFileMatchIndex + 1 : 0}/${fileSearchMatches.length}` : ''}</Meta><Tooltip content={t('review.fileTree.previousMatch')}><span><IconButton label={t('review.fileTree.previousMatch')} disabled={!fileSearch.trim() || fileSearchMatches.length === 0} onClick={() => navigateFileSearch(-1)}><KeyboardArrowUpRoundedIcon /></IconButton></span></Tooltip><Tooltip content={t('review.fileTree.nextMatch')}><span><IconButton label={t('review.fileTree.nextMatch')} disabled={!fileSearch.trim() || fileSearchMatches.length === 0} onClick={() => navigateFileSearch(1)}><KeyboardArrowDownRoundedIcon /></IconButton></span></Tooltip></>} />
}

export function FileNavigator() {
  const t = useT()
  const { diffs, fileSearch, fileSearchMatches, changeFileListMode, fileListMode, reviewState, reviewedCount, displayedPath, isReviewed, fileLineCounts, selectFile, threadCount } = useDiffSession()
  return <>
    <Surface renderAs={Row} divider="bottom" className={styles.treeHeader} gap={8}>
      <GroupLabel>{t('review.fileTree.title')}</GroupLabel>
      {/* The files that match the filter out of all, only while filtering: without it, one number, apart from the reviewed count below. */}
      <Meta className={viewer.fill}>{fileSearch.trim() ? `${fileSearchMatches.length}/${diffs.length}` : diffs.length}</Meta>
      <ToggleGroup required size="sm" label={t('review.fileTree.mode')} onValueChange={changeFileListMode} value={fileListMode}>
        <ToggleGroupItem label={t('review.fileTree.tree')} tooltip={t('review.fileTree.treeTooltip')} value="tree"><AccountTreeOutlinedIcon /></ToggleGroupItem>
        <ToggleGroupItem label={t('review.fileTree.list')} tooltip={t('review.fileTree.listTooltip')} value="list"><ViewListOutlinedIcon /></ToggleGroupItem>
      </ToggleGroup>
    </Surface>
    {reviewState.enabled ? <Surface renderAs={Meta} divider="bottom" as="div" className={styles.reviewedCount}>{t('review.fileTree.reviewedCount', { reviewed: reviewedCount, total: diffs.length })}</Surface> : null}
    {/* The file-name search filters the tree, so it sits on top of it. */}
    <Surface divider="bottom" className={styles.treeFilter}><FileSearch inTree /></Surface>
    {/* The rows are buttons, not list items. */}
    <PathTooltipGroup><Scroll className={styles.treeRows}>
      {fileListMode === 'tree' ? <DiffFileTree displayedPath={displayedPath} entries={fileSearchMatches} expandAll={Boolean(fileSearch.trim())} fileMark={fileKindMark} isReviewed={isReviewed} lineCounts={fileLineCounts} onSelect={selectFile} threadCount={threadCount} /> : <FileList displayedPath={displayedPath} entries={fileSearchMatches} isReviewed={isReviewed} lineCounts={fileLineCounts} onSelect={selectFile} threadCount={threadCount} />}
      {fileSearchMatches.length === 0 ? <div className={viewer.message}><StatusText as="span" size="sm">{diffs.length === 0 ? t('review.fileTree.empty') : t('review.fileTree.noMatch')}</StatusText></div> : null}
    </Scroll></PathTooltipGroup>
  </>
}

/** The changed files as a flat list, each with its folder; renders again only when what it shows changes. */
const FileList = memo(function FileList({ displayedPath, entries, isReviewed, lineCounts, onSelect, threadCount }: { displayedPath: string | null; entries: Array<{ diff: Diff; path: string }>; isReviewed: (path: string) => boolean; lineCounts: ReadonlyMap<string, DiffLineCounts | null>; onSelect: (path: string) => void; threadCount: (path: string) => FileThreadCount | undefined }) {
  // Each row renders again only when what it shows changes, as in the tree.
  return <>{entries.map(({ diff, path }) => <FileListRow diff={diff} key={`${diff.oldPath}\0${path}`} lines={lineCounts.get(path)} onSelect={onSelect} path={path} reviewed={isReviewed(path)} selected={path === displayedPath} threads={threadCount(path)} />)}</>
})

interface FileListRowProps {
  diff: Diff
  lines?: DiffLineCounts | null
  onSelect: (path: string) => void
  path: string
  reviewed: boolean
  selected: boolean
  threads?: FileThreadCount
}

const FileListRow = memo(function FileListRow({ diff, lines, onSelect, path, reviewed, selected, threads }: FileListRowProps) {
  const t = useT()
  const { directory, name } = splitPath(path)
  const kind = diff.tooLarge ? t('review.fileTree.kind.tooLarge') : diff.untracked ? t('review.fileTree.kind.untracked') : diff.newFile ? t('review.fileTree.kind.new') : diff.deletedFile ? t('review.fileTree.kind.deleted') : diff.renamedFile ? t('review.fileTree.kind.renamed', { path: diff.oldPath }) : null
  return <PathTooltip notes={fileRowNotes(threads, reviewed, t)} oldPath={diff.renamedFile ? diff.oldPath : undefined} path={path}><Pressable aria-label={fileRowLabel(path, threads, reviewed, lines, t)} className={navItem} data-selected={selected ? 'true' : undefined} onClick={() => onSelect(path)}><div className={styles.fileListText}><span className={`${textClass('lead')} ${viewer.block}`}><Row className={styles.fileListLine} gap={8}><FileKindMark diff={diff} /><Body as="span" className={viewer.fill} truncate weight={selected ? 'bold' : undefined}>{name}</Body>{lines ? <LineCounts {...lines} /> : null}<FileThreadMark count={threads} />{reviewed ? <DoneRoundedIcon className={`${iconStyles.lg} ${iconStyles.success}`} aria-label={t('review.fileTree.reviewed')} /> : null}</Row></span><Meta className={styles.fileListFolder} truncate>{[kind, directory].filter(Boolean).join(' · ') || '/'}</Meta></div></Pressable></PathTooltip>
}, (previous, next) => previous.diff === next.diff && previous.onSelect === next.onSelect && previous.path === next.path && previous.reviewed === next.reviewed && previous.selected === next.selected && sameLineCounts(previous.lines, next.lines) && sameThreadCount(previous.threads, next.threads))
const fileKindMark = (diff: Diff) => <FileKindMark diff={diff} />

const kindClass = `${textClass('key', { weight: 'heavy', line: 'inherit' })} ${styles.kind}`

function FileKindMark({ diff }: { diff: Diff }) {
  const [label, tone] = diff.untracked ? ['U', styles.added] : diff.newFile ? ['A', styles.added] : diff.deletedFile ? ['D', styles.deleted] : diff.renamedFile ? ['R', styles.renamed] : ['M', styles.modified]
  // Drawn from `data-kind`, so the letter is not read as part of the file row's name, which already says the path.
  return <span aria-hidden className={`${kindClass} ${tone}`} data-kind={label} />
}
