import type { ReactNode } from 'react'

import { Surface } from '../ui/Surface'
import { Hint, SectionHeading } from '../ui/Text'
import styles from './SettingsSection.module.css'

/** A titled block of the settings page. Sections are separated by rules, not cards. */
export function SettingsSection({ title, description, children, id }: { title: string; description?: ReactNode; children: ReactNode; id?: string }) {
  return (
    <Surface renderAs="section" divider="top" aria-labelledby={id} className={styles.section}>
      <div>
        <SectionHeading id={id}>{title}</SectionHeading>
        {description ? <Hint className={styles.description}>{description}</Hint> : null}
      </div>
      <div className={styles.content}>{children}</div>
    </Surface>
  )
}
