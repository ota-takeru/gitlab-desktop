import InboxOutlinedIcon from '../ui/icons/InboxOutlined'
import type { ReactNode } from 'react'
import styles from './EmptyState.module.css'
import { panelFrame } from '../ui/lines'

interface EmptyStateProps {
  title: string
  description: string
  action?: ReactNode
}

export function EmptyState({ title, description, action }: EmptyStateProps) {
  return (
    <section
      className={`${panelFrame()} ${styles.paper1}`}
    >
      <div className={styles.stack1}>
        <div
          className={styles.box1}
        >
          <InboxOutlinedIcon />
        </div>
        <h2 className={styles.text1}>
          {title}
        </h2>
        <p className={styles.text2}>
          {description}
        </p>
        {action}
      </div>
    </section>
  )
}
