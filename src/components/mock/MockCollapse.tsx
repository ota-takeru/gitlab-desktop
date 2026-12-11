import type { ReactNode } from 'react'

import styles from './MockCollapse.module.css'

/** Content of the mock screens that folds away to no height, in place of MUI's Collapse; folded, it is hidden from focus and screen readers too. */
export function MockCollapse({ open, children }: { open: boolean; children: ReactNode }) {
  return (
    <div className={styles.collapse} data-open={open ? 'true' : undefined}>
      <div className={styles.inner}>{children}</div>
    </div>
  )
}
