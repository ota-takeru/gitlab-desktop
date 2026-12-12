import NotificationsNoneRoundedIcon from '../ui/icons/NotificationsNoneRounded'
import NotificationsRoundedIcon from '../ui/icons/NotificationsRounded'
import type { ReactNode } from 'react'
import { countLabel } from '../lib/notificationCount'
import { IconCount } from '../ui/Text'
import styles from './NotificationBellIcon.module.css'

/** A small quiet tag in the place it belongs, rather than a badge on a corner. Narrow enough for "9+" in the collapsed navigation. */
function CountTag({ children }: { children: ReactNode }) {
  return <span aria-hidden className={styles.tag}>{children}</span>
}

/**
 * The notification bell. An empty bell means none. With notifications the bell is filled, and
 * `withCount` (where no label follows it, as in the collapsed navigation) puts it in a tag beside
 * the count. `more` adds "+" when further notifications were not loaded.
 * The count is decoration: the button around it names it for assistive technology.
 */
export function NotificationBellIcon({ count, more = false, withCount = true }: { count: number; more?: boolean; withCount?: boolean }) {
  if (count === 0 && !more) return <NotificationsNoneRoundedIcon />
  if (!withCount) return <NotificationsRoundedIcon />
  return <CountTag><NotificationsRoundedIcon /><IconCount className={styles.count}>{countLabel(count, more)}</IconCount></CountTag>
}

/** The count alone, at the end of a labelled row; nothing when there are none. */
export function NotificationCount({ count, more = false }: { count: number; more?: boolean }) {
  if (count === 0 && !more) return null
  return <CountTag><IconCount className={styles.count}>{countLabel(count, more)}</IconCount></CountTag>
}
