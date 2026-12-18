import InboxOutlinedIcon from '../ui/icons/InboxOutlined'
import type { ReactNode } from 'react'
import styles from './EmptyState.module.css'
import { Surface } from '../ui/Surface'
import { Hint, SectionHeading } from '../ui/Text'

interface EmptyStateProps {
  title: string
  description: string
  action?: ReactNode
}

export function EmptyState({ title, description, action }: EmptyStateProps) {
  return (
    <Surface renderAs="section" outline="panel"
      className={styles.panel}
    >
      <div className={styles.content}>
        <div
          className={styles.mark}
        >
          <InboxOutlinedIcon />
        </div>
        <SectionHeading>
          {title}
        </SectionHeading>
        <Hint size="md">
          {description}
        </Hint>
        {action}
      </div>
    </Surface>
  )
}
