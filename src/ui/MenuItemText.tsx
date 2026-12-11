import type { ReactNode } from 'react'
import styles from './MenuItemText.module.css'

/*
 * The text of a menu item with a second, muted line under it (docs/base-ui-target-api.md, Menu).
 */

export interface MenuItemTextProps {
  primary: ReactNode
  /** The muted line under the text. */
  secondary?: ReactNode
  /** Keeps the second line on one line, cut with an ellipsis. */
  truncate?: boolean
}

export function MenuItemText({ primary, secondary, truncate }: MenuItemTextProps) {
  return <div className={styles.text}>
    <span className={styles.primary}>{primary}</span>
    {secondary != null ? <p className={truncate ? `${styles.secondary} ${styles.truncate}` : styles.secondary}>{secondary}</p> : null}
  </div>
}
