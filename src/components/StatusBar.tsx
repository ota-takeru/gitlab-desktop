import type { ReactNode } from 'react'

import { useT } from '../i18n/useT'
import { hairline } from '../ui/lines'
import { StatusText } from '../ui/Text'
import { Row } from './Row'
import styles from './StatusBar.module.css'

export type StatusBarTone = 'connected' | 'warning' | 'disconnected'

export const statusBarHeight = 24

/**
 * The client's 24px bottom bar: the connection's state as a dot and one line on
 * the left (nothing when there is nothing to report), and slots of fixed height (update notice, version) on the right.
 */
export function StatusBar({ children, tone, trailing }: { children?: ReactNode; tone: StatusBarTone; trailing?: ReactNode }) {
  const warning = tone === 'warning'
  const t = useT()
  return <footer aria-label={t('common.statusBar.label')} className={`${hairline('top')} ${styles.bar}`}>
    {children == null ? null : <div className={`${styles.dot} ${styles[tone]}`} />}
    <StatusText as="span" className={styles.text} role="status" size="sm" tone={warning ? 'warning' : 'muted'} truncate>{children}</StatusText>
    {trailing ? <Row gap={12} className={styles.trailing}>{trailing}</Row> : null}
  </footer>
}
