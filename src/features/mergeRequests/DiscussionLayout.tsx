import type { ReactNode } from 'react'

import styles from './DiscussionLayout.module.css'

/**
 * Discussion tab layout. Wide panes (DiscussionLayout.module.css) keep the threads at a readable width and
 * put the navigator and the pending review in a sticky side column; narrow
 * panes keep one column in the order threads, pending review, new comment.
 * `end` comes last, under the new comment: the merge.
 */
export function DiscussionLayout({ composer, end, navigator, side, threads }: { composer: ReactNode; end?: ReactNode; navigator?: ReactNode; side: ReactNode; threads: ReactNode }) {
  return (
    <div className={styles.layout} data-discussion-layout>
      <div className={styles.grid}>
        <div className={styles.threads}>{threads}</div>
        <aside className={styles.side}>
          {/* Narrow panes step through unresolved threads from the MR header (and with N / P). */}
          {navigator ? <div className={styles.navigator}>{navigator}</div> : null}
          {side}
        </aside>
        <div className={styles.composer}>{composer}{end}</div>
      </div>
    </div>
  )
}
