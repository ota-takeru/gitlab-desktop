import type { translate } from '../../i18n/i18n'
import type { LineFolds } from './lineFolds'
import { textClass } from '../../ui/textClass'

/**
 * The ▾ of a line that can be folded, in the gutter. Rows are plain elements, as a page holds many,
 * so this is one too. It shows on hover, and stays while its lines are folded. LineFold.module.css styles it
 * from the view around the rows.
 */
export function foldToggle(index: number, folds: LineFolds, t: typeof translate) {
  const end = folds.ranges.get(index)
  if (end === undefined) return null
  const folded = folds.folded.has(index)
  const label = t(folded ? 'review.fold.expand' : 'review.fold.collapse', { count: end - index })
  return <button aria-expanded={!folded} aria-label={label} className="line-fold" data-folded={folded ? 'true' : undefined} onClick={() => folds.toggle(index)} title={label} type="button">
    <svg aria-hidden focusable="false" viewBox="0 0 16 16"><path d="M4.5 6 8 9.5 11.5 6" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.6" /></svg>
  </button>
}

/** The 「⋯ n行」 after the code of a folded line; it opens the lines again. */
export function foldSummary(index: number, folds: LineFolds, t: typeof translate) {
  const folded = folds.folded.get(index)
  if (!folded) return null
  const text = t('review.fold.summary', { count: folded.lines })
  return <button aria-label={t('review.fold.expand', { count: folded.lines })} className={summaryClass} onClick={() => folds.toggle(index)} type="button">
    {folded.marked > 0 ? `${text} · ${t('review.fold.hasThreads')}` : text}
  </button>
}

/* The global name is styled from the view (LineFold.module.css). */
const summaryClass = `line-fold-summary ${textClass('meta', { line: 16 })}`
