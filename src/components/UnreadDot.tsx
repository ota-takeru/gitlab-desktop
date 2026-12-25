import { Tooltip } from '../ui/Tooltip'
import styles from './UnreadDot.module.css'

/** Marks an unread item of a list that also holds read ones; blue where it is for the user, gray otherwise. */
export function UnreadDot({ attention, label }: { attention: boolean; label: string }) {
  return <Tooltip content={label}><span aria-label={label} className={attention ? `${styles.dot} ${styles.attention}` : styles.dot} role="img" /></Tooltip>
}
