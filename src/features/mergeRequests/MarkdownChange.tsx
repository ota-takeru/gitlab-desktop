import type { ReactNode } from 'react'

import { MarkdownLinkProvider } from '../../components/MarkdownLinks'
import { useMarkdownLinks } from '../../components/markdownLinksContext'
import { useT } from '../../i18n/useT'
import type { ChangeBand } from '../../lib/markdownReview'
import { BlameCell } from './BlamePanel'
import { ChangeMarker } from './ChangeMarker'
import styles from './MarkdownChange.module.css'

/** One side of a change in rendered Markdown, in the preview of the changes and in the whole file alike: one filled
 * band whatever blocks it holds, with its line numbers and blame at the right edge, out of the text. */
export function MarkdownChange({ anchorLine, blame, children, firstLine, kind, lastLine }: ChangeBand & {
  /** The blame of the first line stands for the band (`first`), or each block in it has its own (`blocks`). */
  blame?: 'first' | 'blocks'
  children: ReactNode
}) {
  const t = useT()
  const { oldRepository } = useMarkdownLinks()
  const removed = kind === 'remove'
  const lines = firstLine === lastLine ? String(firstLine) : t('review.lineRange', { start: String(firstLine), end: String(lastLine) })
  const band = <section aria-label={t(removed ? 'review.markdownDiff.removedLines' : 'review.markdownDiff.addedLines', { lines })} className={blame ? `${styles.band} ${styles[blame]}` : styles.band} data-change={kind} data-file-anchor={anchorLine}>
    <div className={styles.text}>{children}</div>
    <div className={styles.lines}>
      <ChangeMarker quiet firstLine={firstLine} kind={kind} lastLine={lastLine} title={t(removed ? 'review.markdownDiff.removeTitle' : 'review.markdownDiff.addTitle', { lines })} />
      {blame === 'first' ? <BlameCell block line={firstLine} side={removed ? 'old' : 'new'} /> : null}
    </div>
  </section>
  // Removed text shows the images of its own version.
  return removed && oldRepository ? <MarkdownLinkProvider repository={oldRepository}>{band}</MarkdownLinkProvider> : band
}
