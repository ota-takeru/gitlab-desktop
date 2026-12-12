import type { TagTone } from '../ui/Tag'
import { currentLocale, translate } from '../i18n/i18n'

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

const dateTimeFormats = new Map<string, Intl.DateTimeFormat>()

/**
 * A date format for the current language, made once per language and options: making one takes about a
 * millisecond, which adds up in lists that format a time on every row each time they render.
 */
export function dateTimeFormat(options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const locale = currentLocale()
  const key = `${locale}\0${JSON.stringify(options)}`
  let format = dateTimeFormats.get(key)
  if (!format) {
    format = new Intl.DateTimeFormat(locale, options)
    dateTimeFormats.set(key, format)
  }
  return format
}

const relativeTimeFormats = new Map<string, Intl.RelativeTimeFormat>()

/** Relative times in the current language, with its words for now, yesterday and the like; made once per language. */
function relativeTimeFormat(): Intl.RelativeTimeFormat {
  const locale = currentLocale()
  let format = relativeTimeFormats.get(locale)
  if (!format) {
    format = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' })
    relativeTimeFormats.set(locale, format)
  }
  return format
}

/**
 * Short relative time for dense lists. Older values fall back to a calendar
 * date so the text stays meaningful when a list is left open for a long time.
 */
export function formatRelativeTime(value: string | number, now = Date.now()): string {
  const timestamp = typeof value === 'number' ? value : Date.parse(value)
  if (Number.isNaN(timestamp)) return String(value)
  const elapsed = now - timestamp
  if (elapsed < 0) return formatCalendarDate(timestamp, now)
  const relative = relativeTimeFormat()
  if (elapsed < MINUTE) return relative.format(0, 'second')
  if (elapsed < HOUR) return relative.format(-Math.floor(elapsed / MINUTE), 'minute')
  // Past an hour, days count local calendar days, so last night reads 「昨日」 rather than hours ago.
  const days = calendarDaysBetween(timestamp, now)
  if (days === 0) return relative.format(-Math.floor(elapsed / HOUR), 'hour')
  if (days < 7) return relative.format(-days, 'day')
  return formatCalendarDate(timestamp, now)
}

function calendarDaysBetween(from: number, to: number): number {
  const start = new Date(from)
  const end = new Date(to)
  return Math.round((Date.UTC(end.getFullYear(), end.getMonth(), end.getDate()) - Date.UTC(start.getFullYear(), start.getMonth(), start.getDate())) / DAY)
}

/** Full local date and time, used for tooltips and machine-readable labels. */
export function formatAbsoluteTime(value: string | number): string {
  const timestamp = typeof value === 'number' ? value : Date.parse(value)
  if (Number.isNaN(timestamp)) return String(value)
  return dateTimeFormat({ dateStyle: 'medium', timeStyle: 'short' }).format(timestamp)
}

/** Time a saved list was fetched, for the 「保存済み · 時刻」 status shown while it is stale. */
export function formatFetchedAt(timestamp?: number): string {
  if (!timestamp) return translate('time.unknown')
  return dateTimeFormat({ hour: '2-digit', minute: '2-digit' }).format(timestamp)
}

function formatCalendarDate(timestamp: number, now: number): string {
  const sameYear = new Date(timestamp).getFullYear() === new Date(now).getFullYear()
  return dateTimeFormat(sameYear ? { month: 'numeric', day: 'numeric' } : { year: 'numeric', month: 'numeric', day: 'numeric' }).format(timestamp)
}

export function formatMergeRequestState(state: string): string {
  if (state === 'opened' || state === 'open') return translate('common.mergeRequestState.open')
  if (state === 'merged') return translate('common.mergeRequestState.merged')
  if (state === 'closed') return translate('common.mergeRequestState.closed')
  if (state === 'locked') return translate('common.mergeRequestState.locked')
  return state || translate('common.mergeRequestState.unknown')
}

export function shortSha(value: string): string {
  return value.length > 10 ? value.slice(0, 8) : value
}

export function mergeRequestStateTone(state: string): TagTone {
  if (state === 'opened' || state === 'open') return 'success'
  // Merged is purple as in GitLab, apart from the blue used for actions.
  if (state === 'merged') return 'merged'
  if (state === 'closed') return 'neutral'
  return 'warning'
}
