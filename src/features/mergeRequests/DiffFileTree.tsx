import { cssVars } from '../../ui/cssVars'
import iconStyles from '../../ui/icon.module.css'
import ChatBubbleOutlineRoundedIcon from '../../ui/icons/ChatBubbleOutlineRounded'
import ChevronRightRoundedIcon from '../../ui/icons/ChevronRightRounded'
import DoneRoundedIcon from '../../ui/icons/DoneRounded'
import ExpandMoreRoundedIcon from '../../ui/icons/ExpandMoreRounded'
import FolderOutlinedIcon from '../../ui/icons/FolderOutlined'
import MarkChatUnreadOutlinedIcon from '../../ui/icons/MarkChatUnreadOutlined'
import { navItem } from '../../ui/navItem'
import { Pressable } from '../../ui/Pressable'
import styles from './FileNavigator.module.css'
import { Body, Meta } from '../../ui/Text'
import { textClass } from '../../ui/textClass'
import { memo, useMemo, useState } from 'react'
import type { ReactNode } from 'react'

import { useT } from '../../i18n/useT'
import type { Diff } from '../../types/gitlab'
import { fileRowLabel, fileRowNotes, sameThreadCount, threadLabel, type FileThreadCount } from './diffLineThreads'
import { buildFileTree, type FileEntry, type TreeNode } from './diffFileOrder'
import { sameLineCounts, type DiffLineCounts } from './diffParser'
import { useDiffSession } from './DiffSession'
import { LineCounts } from './diffShared'
import { PathTooltip } from './PathTooltip'


/**
 * Changed files as a folder tree, as in GitLab's file browser: folders first,
 * and a folder with only one folder inside shows as one row (`src/features`).
 */
export const DiffFileTree = memo(function DiffFileTree({ displayedPath, entries, expandAll, fileMark, isReviewed, lineCounts, onSelect, threadCount }: { displayedPath: string | null; entries: FileEntry[]; expandAll: boolean; fileMark: (diff: Diff) => ReactNode; isReviewed: (path: string) => boolean; /** Null for a file whose diff GitLab left out. */ lineCounts?: ReadonlyMap<string, DiffLineCounts | null>; onSelect: (path: string) => void; threadCount?: (path: string) => FileThreadCount | undefined }) {
  const tree = useMemo(() => buildFileTree(entries), [entries])
  const { collapsed, setCollapsed } = useDiffSession()
  const toggle = (path: string) => setCollapsed((current) => {
    const next = new Set(current)
    if (next.has(path)) next.delete(path)
    else next.add(path)
    return next
  })
  // The shown file's folders stay open, also when it is reached with next/previous file.
  const isOpen = (path: string) => expandAll || !collapsed.has(path) || Boolean(displayedPath?.startsWith(`${path}/`))

  // Each row renders again only when what it shows changes, so a page of the diff arriving, or another file
  // chosen, renders the rows it touches rather than every row of a long list.
  const rows: ReactNode[] = []
  const visit = (nodes: TreeNode[], depth: number) => {
    for (const node of nodes) {
      const indent = 1 + depth * 1.5
      if (node.kind === 'directory') {
        const open = isOpen(node.path)
        rows.push(<FolderRow indent={indent} key={`d:${node.path}`} name={node.name} onToggle={toggle} open={open} path={node.path} />)
        if (open) visit(node.children, depth + 1)
        continue
      }
      const { diff, path } = node.entry
      rows.push(<FileTreeRow diff={diff} fileMark={fileMark} indent={indent} key={`f:${diff.oldPath}\0${path}`} lines={lineCounts?.get(path)} name={node.name} onSelect={onSelect} path={path} reviewed={isReviewed(path)} selected={path === displayedPath} threads={threadCount?.(path)} />)
    }
  }
  visit(tree, 0)
  return <>{rows}</>
})

/** A tree of confirmed paths while their content is still being read. */
export function PreviewFileTree({ displayedPath, paths, onSelect }: { displayedPath: string | null; paths: string[]; onSelect: (path: string) => void }) {
  const tree = useMemo(() => buildFileTree(paths.map(path => ({ path }))), [paths])
  const [collapsed, setCollapsed] = useState(() => new Set<string>())
  const toggle = (path: string) => setCollapsed(current => {
    const next = new Set(current)
    if (next.has(path)) next.delete(path)
    else next.add(path)
    return next
  })
  const rows: ReactNode[] = []
  const visit = (nodes: typeof tree, depth: number) => {
    for (const node of nodes) {
      const indent = 1 + depth * 1.5
      if (node.kind === 'directory') {
        const open = !collapsed.has(node.path) || Boolean(displayedPath?.startsWith(`${node.path}/`))
        rows.push(<FolderRow indent={indent} key={`d:${node.path}`} name={node.name} onToggle={toggle} open={open} path={node.path} />)
        if (open) visit(node.children, depth + 1)
      } else {
        const { path } = node.entry
        const selected = path === displayedPath
        rows.push(<div key={`f:${path}`} style={cssVars(indentStyle(indent))}><PathTooltip path={path}><Pressable aria-current={selected || undefined} aria-label={path} className={`${navItem} ${styles.file}`} data-selected={selected ? 'true' : undefined} onClick={() => onSelect(path)}><Body as="span" className={styles.name} truncate weight={selected ? 'bold' : undefined}>{node.name}</Body></Pressable></PathTooltip></div>)
      }
    }
  }
  visit(tree, 0)
  return <>{rows}</>
}

const FolderRow = memo(function FolderRow({ indent, name, onToggle, open, path }: { indent: number; name: string; onToggle: (path: string) => void; open: boolean; path: string }) {
  const t = useT()
  return <div style={cssVars(indentStyle(indent))}><PathTooltip path={path}><Pressable aria-expanded={open} aria-label={t('review.fileTree.folder', { path })} className={`${navItem} ${styles.folder}`} onClick={() => onToggle(path)}>
    <span className={styles.chevron}>{open ? <ExpandMoreRoundedIcon /> : <ChevronRightRoundedIcon />}</span>
    <FolderOutlinedIcon className={textClass(undefined, { tone: 'muted' })} />
    <Body as="span" className={styles.name} tone="muted" truncate>{name}</Body>
  </Pressable></PathTooltip></div>
})

/** A row's indent by its depth, in grid steps, as `--indent` on an element around the row. */
const indentStyle = (indent: number) => ({ '--indent': `${indent * 8}px` })

interface FileTreeRowProps {
  diff: Diff
  fileMark: (diff: Diff) => ReactNode
  indent: number
  lines?: DiffLineCounts | null
  name: string
  onSelect: (path: string) => void
  path: string
  reviewed: boolean
  selected: boolean
  threads?: FileThreadCount
}

const FileTreeRow = memo(function FileTreeRow({ diff, fileMark, indent, lines, name, onSelect, path, reviewed, selected, threads }: FileTreeRowProps) {
  const t = useT()
  return <div style={cssVars(indentStyle(indent))}><PathTooltip notes={fileRowNotes(diff.conflicted, threads, reviewed, t)} oldPath={diff.renamedFile ? diff.oldPath : undefined} path={path}><Pressable aria-current={selected || undefined} aria-label={fileRowLabel(path, diff.conflicted, threads, reviewed, lines, t)} className={`${navItem} ${styles.file}`} data-selected={selected ? 'true' : undefined} onClick={() => onSelect(path)}>
    {fileMark(diff)}
    <Body as="span" className={styles.name} truncate weight={selected ? 'bold' : undefined}>{name}</Body>
    {lines ? <LineCounts {...lines} /> : null}
    <FileThreadMark count={threads} />
    {reviewed ? <DoneRoundedIcon className={`${iconStyles.lg} ${iconStyles.success}`} aria-label={t('review.fileTree.reviewed')} /> : null}
  </Pressable></PathTooltip></div>
}, (previous, next) => previous.diff === next.diff && previous.fileMark === next.fileMark && previous.indent === next.indent && previous.name === next.name && previous.onSelect === next.onSelect && previous.path === next.path && previous.reviewed === next.reviewed && previous.selected === next.selected && sameLineCounts(previous.lines, next.lines) && sameThreadCount(previous.threads, next.threads))

/** Threads on a file; unresolved ones get their own icon, so the state does not rest on colour alone. The row's tooltip says what the mark means. */
export function FileThreadMark({ count }: { count?: FileThreadCount }) {
  const t = useT()
  if (!count?.total) return null
  return <Meta aria-label={threadLabel(count, t)} className={styles.threadMark} data-unresolved={count.unresolved > 0 ? 'true' : undefined} role="img" tone={count.unresolved ? 'warning' : 'muted'}>
    {count.unresolved ? <MarkChatUnreadOutlinedIcon /> : <ChatBubbleOutlineRoundedIcon />}
    {/* The number is drawn from `data-count`; the label above says it, so a row's name is not given a stray digit. */}
    <span className={styles.count} data-count={count.unresolved || count.total} />
  </Meta>
}
