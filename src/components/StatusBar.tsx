import type { ReactNode } from 'react'

import { useT } from '../i18n/useT'
import { Surface } from '../ui/Surface'
import { StatusText } from '../ui/Text'
import { Row } from '../ui/Row'
import styles from './StatusBar.module.css'

/**
 * The client's bottom bar for problems: the connection's on the left and a notice (update failure) on the right.
 * With nothing to say it takes no room, but stays mounted so a new status is read aloud.
 */
export function StatusBar({ children, trailing }: { children?: ReactNode; trailing?: ReactNode }) {
  const t = useT()
  return <Surface renderAs="footer" divider="top" aria-label={t('common.statusBar.label')} className={styles.bar}>
    {children == null ? null : <div className={styles.dot} />}
    <StatusText as="span" className={styles.text} role="status" size="sm" tone="warning" truncate>{children}</StatusText>
    {trailing ? <Row gap={12} className={styles.trailing}>{trailing}</Row> : null}
  </Surface>
}
