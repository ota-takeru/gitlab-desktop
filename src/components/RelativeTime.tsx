import { useSyncExternalStore } from 'react'

import { Tooltip } from '../ui/Tooltip'

import { useLocale } from '../i18n/useT'
import { formatAbsoluteTime, formatRelativeTime } from '../lib/format'
import { textClass } from '../ui/textClass'
import styles from './RelativeTime.module.css'

const listeners = new Set<() => void>()
let timer: ReturnType<typeof setInterval>

function subscribeToMinute(listener: () => void) {
  listeners.add(listener)
  if (listeners.size === 1) {
    timer = setInterval(() => {
      for (const notify of listeners) notify()
    }, 60_000)
  }
  return () => {
    listeners.delete(listener)
    if (!listeners.size) clearInterval(timer)
  }
}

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
  const relative = useSyncExternalStore(subscribeToMinute, () => formatRelativeTime(value, Date.now(), locale))
  return (
    <Tooltip content={absolute} describes>
      <time className={`${textClass(variant === 'body2' ? 'body' : 'meta', { tone: color === 'textPrimary' ? 'ink' : 'muted' })} ${styles.time}`} dateTime={value}>
        {prefix ? `${prefix} ` : ''}{relative}
      </time>
    </Tooltip>
  )
}
