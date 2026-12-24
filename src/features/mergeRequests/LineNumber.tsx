import type { translate } from '../../i18n/i18n'
import grid from './CodeGrid.module.css'
import type { Side } from './lineOriginTarget'

/**
 * A line number that shows the origin of its line when pressed; the row or the cell around it names the line
 * (`originTarget`). It is a plain element, as a page holds many rows, and out of the Tab order: B does the same for the
 * line with the keyboard, so that Tab goes from one 「+」 to the next. In the unified view it is a `cell` of its own.
 */
export function originNumber(shown: number, side: Side, line: number, t: typeof translate, cell?: { className: string; marked: boolean; /** The line's other number is its button. */ second: boolean }) {
  const label = t(side === 'old' ? 'review.origin.titleOld' : 'review.origin.title', { lines: String(line) })
  if (!cell) return <button aria-label={label} className={grid.originNumber} data-line-number="" tabIndex={-1} title={label} type="button">{shown}</button>
  const className = `${grid.originNumber} ${cell.className}`
  const marked = cell.marked ? 'true' : undefined
  return cell.second
    ? <span className={className} data-diff-number="" data-marked={marked} title={label}>{shown}</span>
    : <button aria-label={label} className={className} data-diff-number="" data-marked={marked} tabIndex={-1} title={label} type="button">{shown}</button>
}
