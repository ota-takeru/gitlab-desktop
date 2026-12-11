import type { typeLines } from '../tokens'
import styles from './rows.module.css'

/** A first line given as grid steps, for one set by controls. */
export type FirstLineSteps = 4 | 5 | 6 | 7 | 8 | 9 | 10

/** A box as tall as the first line of the content beside it (a text role, or grid steps), centring the mark it wraps; as a class name. */
export function firstLine(line: keyof typeof typeLines | FirstLineSteps) {
  return `${styles.firstLine} ${styles[typeof line === 'number' ? `steps${line}` : line]}`
}

/** A row whose first and last frameless controls meet its edge lines, as a class name. */
export const edgeRow = styles.edgeRow
