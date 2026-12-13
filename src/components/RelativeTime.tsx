import { Tooltip } from '../ui/Tooltip'

import { useLocale } from '../i18n/useT'
import { formatAbsoluteTime, formatRelativeTime } from '../lib/format'
import styles from './RelativeTime.module.css'

interface RelativeTimeProps {
  value: string
  /** Optional text before the time, for example 「更新」. */
  prefix?: string
  color?: 'textSecondary' | 'textPrimary'
  variant?: 'caption' | 'body2'
}

/** Relative time with the exact local time available on hover and to assistive technology. */
export function RelativeTime({ value, prefix, color = 'textSecondary', variant = 'caption' }: RelativeTimeProps) {
  // The formatters read the current language; subscribing re-renders the time when it changes.
  useLocale()
  const absolute = formatAbsoluteTime(value)
  return (
    <Tooltip content={absolute} describes>
      <time className={`${styles.time} ${styles[variant]} ${styles[color]}`} dateTime={value}>
        {prefix ? `${prefix} ` : ''}{formatRelativeTime(value)}
      </time>
    </Tooltip>
  )
}
