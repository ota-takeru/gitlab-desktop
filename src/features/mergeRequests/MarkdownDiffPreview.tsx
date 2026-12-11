import { useMemo } from 'react'

import { hairline, panelFrame } from '../../ui/lines'
import { MockMarkdown } from '../../components/mock/MockMarkdown'
import { BlameCell } from './BlamePanel'
import { ChangeMarker } from './ChangeMarker'
import { markdownDiffChanges, type MarkdownChangeSide, type MarkdownDiffSource } from './markdownDiff'
import type { ParsedLine } from './diffParser'
import { useT } from '../../i18n/useT'
import { useGitLabQuery } from '../shared/useGitLabQuery'
import type { FileQuery } from '../../types/gitlab'
import { Row } from '../../components/Row'
import styles from './MarkdownDiffPreview.module.css'
import text from './text.module.css'

interface MarkdownDiffPreviewProps {
  blameEnabled?: boolean
  layout: 'unified' | 'split'
  lines: ParsedLine[]
  /** The whole diff and file the lines around each edit are read from. */
  source?: MarkdownDiffSource
}

/** Render only edited fragments, not the entire README or source-code rows.
 * Line-accurate review actions remain available through the source-diff switch. */
export function MarkdownDiffPreview({ blameEnabled = false, layout, lines, source }: MarkdownDiffPreviewProps) {
  const t = useT()
  const changes = useMemo(() => markdownDiffChanges(lines, source), [lines, source])
  return <section aria-label={t('review.markdownDiff.label')} className={styles.preview}>
    <span className={`${text.caption} ${text.muted}`}>{t('review.markdownDiff.hint')}</span>
    {changes.length === 0 ? <p className={`${text.body2} ${text.muted}`} role="status">{t('review.markdownDiff.empty')}</p> : null}
    <div className={styles.changes}>
      {changes.map((change, index) => <section aria-label={t('review.markdownDiff.block', { number: index + 1 })} className={changeClass} data-file-anchor={change.new?.firstLine ?? lines.find((line) => line.kind !== 'remove' && line.oldLine !== undefined && change.old && line.oldLine >= change.old.lastLine)?.newLine ?? change.old?.firstLine ?? 1} key={change.id}>
        <div className={positionClass}>
          <span className={`${text.caption} ${text.muted}`}>{t('review.markdownDiff.position', { number: index + 1, total: changes.length })}</span>
        </div>
        <div className={layout === 'split' ? `${styles.fragments} ${styles.split}` : styles.fragments}>
          {change.old ? <ChangedFragment blameEnabled={blameEnabled} kind="remove" side={change.old} /> : layout === 'split' && change.new ? <div /> : null}
          {change.new ? <ChangedFragment blameEnabled={blameEnabled} kind="add" side={change.new} /> : null}
        </div>
      </section>)}
    </div>
  </section>
}

/** The preview with the lines around each edit read from the whole new file once it has been read. */
export function FetchedMarkdownDiffPreview({ query, sessionId, source, ...props }: MarkdownDiffPreviewProps & { query: FileQuery; sessionId: string }) {
  const file = useGitLabQuery<FileQuery>(sessionId, query)
  const content = file.data?.content
  const fetched = useMemo(() => source && content !== undefined ? { ...source, content } : source, [content, source])
  return <MarkdownDiffPreview {...props} source={fetched} />
}

function ChangedFragment({ blameEnabled, kind, side }: { blameEnabled: boolean; kind: 'add' | 'remove'; side: MarkdownChangeSide }) {
  const t = useT()
  const removed = kind === 'remove'
  const sideType = removed ? 'old' : 'new'
  const lineLabel = side.firstLine === side.lastLine ? String(side.firstLine) : t('review.lineRange', { start: String(side.firstLine), end: String(side.lastLine) })
  return <section aria-label={t(removed ? 'review.markdownDiff.removedLines' : 'review.markdownDiff.addedLines', { lines: lineLabel })} className={removed ? removedClass : addedClass} data-kind={kind}>
    <Row className={styles.fragmentHeading} spacing={1}>
      <ChangeMarker firstLine={side.firstLine} kind={kind} lastLine={side.lastLine} title={t(removed ? 'review.markdownDiff.removeTitle' : 'review.markdownDiff.addTitle', { lines: lineLabel })} />
      {blameEnabled ? <BlameCell line={side.firstLine} side={sideType} /> : null}
    </Row>
    <MockMarkdown body={side.text} size="body1" />
  </section>
}

const changeClass = `${panelFrame()} ${styles.change}`
const positionClass = `${hairline('bottom')} ${styles.position}`
const removedClass = `${hairline('left', { tone: 'error', width: 3 })} ${styles.fragment}`
const addedClass = `${hairline('left', { tone: 'success', width: 3 })} ${styles.fragment}`
