import type { TagTone } from '../ui/Tag'
import type { Translator } from '../i18n/useT'
import { currentLocale, translate } from '../i18n/i18n'

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR
/** How far ahead of now a time may be and still read as now: clock differences between GitLab and this computer. */
const CLOCK_SKEW = 10 * MINUTE

const dateTimeFormats = new Map<string, Intl.DateTimeFormat>()

/**
 * A date format for the current language, made once per language and options: making one takes about a
 * millisecond, which adds up in lists that format a time on every row each time they render.
 */
export function dateTimeFormat(options: Intl.DateTimeFormatOptions, locale = currentLocale()): Intl.DateTimeFormat {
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
function relativeTimeFormat(locale: string): Intl.RelativeTimeFormat {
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
export function formatRelativeTime(value: string | number, now = Date.now(), locale = currentLocale()): string {
  const timestamp = typeof value === 'number' ? value : Date.parse(value)
  if (Number.isNaN(timestamp)) return String(value)
  const elapsed = now - timestamp
  // A comment posted a moment ago can carry a server time a little ahead of this computer's clock, or of the minute
  // RelativeTime last read. It reads 「今」, not today's date, which would look older than the comments before it.
  if (elapsed <= -CLOCK_SKEW) return formatCalendarDate(timestamp, now, locale)
  const relative = relativeTimeFormat(locale)
  if (elapsed < MINUTE) return relative.format(0, 'second')
  if (elapsed < HOUR) return relative.format(-Math.floor(elapsed / MINUTE), 'minute')
  // Past an hour, days count local calendar days, so last night reads 「昨日」 rather than hours ago.
  const days = calendarDaysBetween(timestamp, now)
  if (days === 0) return relative.format(-Math.floor(elapsed / HOUR), 'hour')
  if (days < 7) return relative.format(-days, 'day')
  return formatCalendarDate(timestamp, now, locale)
}

function calendarDaysBetween(from: number, to: number): number {
  const start = new Date(from)
  const end = new Date(to)
  return Math.round((Date.UTC(end.getFullYear(), end.getMonth(), end.getDate()) - Date.UTC(start.getFullYear(), start.getMonth(), start.getDate())) / DAY)
}

/** Full local date and time, used for tooltips and machine-readable labels. */
export function formatAbsoluteTime(value: string | number, locale = currentLocale()): string {
  const timestamp = typeof value === 'number' ? value : Date.parse(value)
  if (Number.isNaN(timestamp)) return String(value)
  return dateTimeFormat({ dateStyle: 'medium', timeStyle: 'short' }, locale).format(timestamp)
}

/** Time a saved list was fetched, for the 「保存済み · 時刻」 status shown while it is stale. */
export function formatFetchedAt(timestamp: number | undefined, t: Translator): string {
  if (!timestamp) return t('time.unknown')
  return dateTimeFormat({ hour: '2-digit', minute: '2-digit' }, t.locale).format(timestamp)
}

function formatCalendarDate(timestamp: number, now: number, locale: ReturnType<typeof currentLocale>): string {
  const sameYear = new Date(timestamp).getFullYear() === new Date(now).getFullYear()
  return dateTimeFormat(sameYear ? { month: 'numeric', day: 'numeric' } : { year: 'numeric', month: 'numeric', day: 'numeric' }, locale).format(timestamp)
}

export function formatMergeRequestState(state: string, t = translate): string {
  if (state === 'opened' || state === 'open') return t('common.mergeRequestState.open')
  if (state === 'merged') return t('common.mergeRequestState.merged')
  if (state === 'closed') return t('common.mergeRequestState.closed')
  if (state === 'locked') return t('common.mergeRequestState.locked')
  return state || t('common.mergeRequestState.unknown')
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
