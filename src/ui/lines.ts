import styles from './lines.module.css'

export type Side = 'top' | 'right' | 'bottom' | 'left'

/** The line colours: the divider by default, or one of the tokens' line and state colours. */
export type LineTone = 'strong' | 'input' | 'primary' | 'success' | 'warning' | 'error' | 'transparent'

export interface LineOptions {
  tone?: LineTone
  /** 3 for a bar that marks a block (a quote, a removed comment); 1 otherwise. */
  width?: 1 | 3
}

const join = (...names: (string | false | undefined)[]) => names.filter(Boolean).join(' ')
const look = ({ tone, width = 1 }: LineOptions) => join(tone && styles[tone], width === 3 && styles.thick)

/** Lines along some edges, as a class name. `position: false` when the box is placed by its own position. */
export function hairline(sides: Side | readonly Side[] = 'bottom', { position = true, ...options }: LineOptions & { position?: boolean } = {}) {
  const list: readonly Side[] = typeof sides === 'string' ? [sides] : sides
  return join(styles.hairline, position && styles.placed, ...list.map((side) => styles[side]), look(options))
}

/** An inset outline for a box whose content never paints over its edge, as a class name. */
export function frame(options: LineOptions = {}) {
  return join(styles.frame, look(options))
}

/** A frame kept above a panel's rows, as a class name. */
export function panelFrame({ position = true, ...options }: LineOptions & { position?: boolean } = {}) {
  return join(styles.panel, position && styles.placed, look(options))
}
