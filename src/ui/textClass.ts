import styles from './Text.module.css'

/*
 * The type of the text roles as a class name, for text that is not one of the role components of Text.tsx: a
 * button's own content, a cell of a code view, a class handed to a component. The role components are built on it.
 */

/** A role's type: its family, size, weight, spacing and line height (tokens.ts, typeScale). */
export type TextLook = 'paneTitle' | 'sectionHeading' | 'sectionSubheading' | 'groupLabel' | 'itemTitle' | 'lead' | 'body' | 'meta' | 'code' | 'key' | 'iconCount'

/** The colour: `inherit` keeps the colour of the text around it. */
export type TextTone = 'inherit' | 'ink' | 'muted' | 'disabled' | 'primary' | 'danger' | 'warning' | 'success'

export interface TextOptions {
  tone?: TextTone
  /** A weight other than the look's own. */
  weight?: 'regular' | 'medium' | 'bold' | 'heavy'
  /** The code font at the look's size, for a branch, a path or a commit id. */
  mono?: boolean
  /** Keeps the text on one line, cut with an ellipsis. */
  truncate?: boolean
  /** Shows at most two lines, cut with an ellipsis; a long word breaks anywhere. */
  lines?: 2
  /** `anywhere` breaks a long word (a branch, a path) anywhere instead of overflowing. */
  wrap?: 'anywhere'
  /**
   * A line height other than the look's, in px on the grid, for a cell whose row sets the line (a diff line, a gutter);
   * `inherit` keeps the line of the text around it.
   */
  line?: 'inherit' | 16 | 20 | 24
}

/** The class names of a look and its options. A look of `undefined` changes only what the options say. */
export function textClass(look: TextLook | undefined, { tone = 'inherit', weight, mono, truncate, lines, wrap, line }: TextOptions = {}) {
  return [
    look && styles[look],
    tone !== 'inherit' && styles[tone],
    weight && styles[weight],
    mono && styles.mono,
    truncate && styles.truncate,
    lines === 2 && styles.clamp2,
    wrap === 'anywhere' && styles.wrapAnywhere,
    line !== undefined && styles[`line${line === 'inherit' ? 'Inherit' : line}`],
  ].filter(Boolean).join(' ')
}
