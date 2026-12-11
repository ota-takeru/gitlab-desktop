import type { ReactNode } from 'react'

import { hairline } from '../ui/lines'
import styles from './SettingsSection.module.css'

/** A titled block of the settings page. Sections are separated by rules, not cards. */
export function SettingsSection({ title, description, children, id }: { title: string; description?: ReactNode; children: ReactNode; id?: string }) {
  return (
    <section aria-labelledby={id} className={`${hairline('top')} ${styles.section}`}>
      <div>
        <h2 className={styles.text1} id={id}>{title}</h2>
        {description ? <p className={styles.text2}>{description}</p> : null}
      </div>
      <div className={styles.box1}>{children}</div>
    </section>
  )
}
