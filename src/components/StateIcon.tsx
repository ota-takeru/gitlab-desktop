import { Tooltip } from '../ui/Tooltip'
import type { ReactNode } from 'react'

import { Meta } from '../ui/Text'
import styles from './StateIcon.module.css'

export type StateIconTone = 'success' | 'warning' | 'danger' | 'info' | 'secondary' | 'primary' | 'neutral'

/**
 * A state shown by shape and colour instead of words: a 16px icon, and an optional
 * count beside it. The state's name is the tooltip and the accessible name, so the
 * state never depends on colour alone and a reader can still ask what it means.
 */
export function StateIcon({ count, icon, label, spinning = false, tone = 'neutral' }: { count?: number; icon: ReactNode; label: string; spinning?: boolean; tone?: StateIconTone }) {
  return (
    <Tooltip content={label}>
      <span aria-label={label} className={`${styles.state} ${styles[tone]}`} role="img">
        <span className={spinning ? `${styles.icon} ${styles.spinning}` : styles.icon}>{icon}</span>
        {count !== undefined ? <Meta aria-hidden tone="inherit" weight="bold">{count}</Meta> : null}
      </span>
    </Tooltip>
  )
}
