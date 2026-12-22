import { registerScrollItem } from '../../ui/scrollController'
import grid from './CodeGrid.module.css'
import { useMemo } from 'react'

import { MarkdownBody } from '../../components/MarkdownBody'
import { MarkdownLinkProvider } from '../../components/MarkdownLinks'
import type { MarkdownRepositoryFile } from '../../lib/markdownLinks'
import { MarkdownChange } from './MarkdownChange'
import { markdownDiffChanges, type MarkdownDiffSource } from './markdownDiff'
import type { ParsedLine } from './diffParser'
import { useT } from '../../i18n/useT'
import { useGitLabQuery } from '../shared/useGitLabQuery'
import type { FileQuery } from '../../types/gitlab'
import styles from './MarkdownDiffPreview.module.css'
import { Hint, StatusText } from '../../ui/Text'

interface MarkdownDiffPreviewProps {
  blameEnabled?: boolean
  layout: 'unified' | 'split'
  lines: ParsedLine[]
  /** The version before the change, for the images of removed lines. */
  oldRepository?: MarkdownRepositoryFile
  /** The whole diff and file the lines around each edit are read from. */
  source?: MarkdownDiffSource
}

/** Render only edited fragments, not the entire README or source-code rows.
 * Line-accurate review actions remain available through the source-diff switch. */
export function MarkdownDiffPreview({ blameEnabled = false, layout, lines, oldRepository, source }: MarkdownDiffPreviewProps) {
  const t = useT()
  const changes = useMemo(() => markdownDiffChanges(lines, source), [lines, source])
  return <section aria-label={t('review.markdownDiff.label')} className={`${styles.preview} ${grid.fragmentBlame}`}>
    <div className={styles.note}><Hint as="span">{t('review.markdownDiff.hint')}</Hint></div>
    {changes.length === 0 ? <StatusText className={styles.note} role="status">{t('review.markdownDiff.empty')}</StatusText> : null}
    <MarkdownLinkProvider oldRepository={oldRepository}><div className={styles.changes}>
      {changes.map((change, index) => <section aria-label={t('review.markdownDiff.block', { number: index + 1 })} data-file-anchor={change.newLine} ref={node => registerScrollItem(node, `change:${index}:${change.new?.lastLine ?? change.newLine}:${change.newLine}`)} key={change.id}>
        <div className={layout === 'split' ? `${styles.fragments} ${styles.split}` : styles.fragments}>
          {change.old ? <MarkdownChange blame={blameEnabled ? 'first' : undefined} firstLine={change.old.firstLine} kind="remove" lastLine={change.old.lastLine}><MarkdownBody body={change.old.text} changed size="body1" /></MarkdownChange> : layout === 'split' ? <div /> : null}
          {change.new ? <MarkdownChange blame={blameEnabled ? 'first' : undefined} firstLine={change.new.firstLine} kind="add" lastLine={change.new.lastLine}><MarkdownBody body={change.new.text} changed size="body1" /></MarkdownChange> : null}
        </div>
      </section>)}
    </div></MarkdownLinkProvider>
  </section>
}

/** The preview with the lines around each edit read from the whole new file once it has been read. */
export function FetchedMarkdownDiffPreview({ query, sessionId, source, ...props }: MarkdownDiffPreviewProps & { query: FileQuery; sessionId: string }) {
  const file = useGitLabQuery<FileQuery>(sessionId, query)
  const content = file.data?.content
  const fetched = source && content !== undefined ? { ...source, content } : source
  return <MarkdownDiffPreview {...props} source={fetched} />
}
