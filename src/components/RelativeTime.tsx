import { useSyncExternalStore } from 'react'

import { Tooltip } from '../ui/Tooltip'

import { useLocale } from '../i18n/useT'
import { formatAbsoluteTime, formatRelativeTime } from '../lib/format'
import { textClass } from '../ui/textClass'
import styles from './RelativeTime.module.css'
import { readRelativeTimeClock, subscribeToRelativeTimeClock } from './relativeTimeClock'

interface RelativeTimeProps {
  value: string
  /** Optional text before the time, for example 「更新」. */
  prefix?: string
  color?: 'textSecondary' | 'textPrimary'
  variant?: 'caption' | 'body2'
}

/** Relative time with the exact local time available on hover and to assistive technology. */
export function RelativeTime({ value, prefix, color = 'textSecondary', variant = 'caption' }: RelativeTimeProps) {
  const locale = useLocale()
  const absolute = formatAbsoluteTime(value, locale)
  // The text, not the moment, is the snapshot: a tick renders only the times whose text changes.
  const relative = useSyncExternalStore(subscribeToRelativeTimeClock, () => formatRelativeTime(value, readRelativeTimeClock(), locale))
  return (
    <Tooltip content={absolute} describes>
      <time className={`${textClass(variant === 'body2' ? 'body' : 'meta', { tone: color === 'textPrimary' ? 'ink' : 'muted' })} ${styles.time}`} dateTime={value}>
        {prefix ? `${prefix} ` : ''}{relative}
      </time>
    </Tooltip>
  )
}
