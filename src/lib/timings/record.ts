/**
 * What the app notes about how long operations take (docs/performance.md, "The record in the installed app").
 *
 * A record holds durations, counts and names from the lists below, and nothing else: no title, project, URL, text,
 * user or element of the page. `cleanRecord` and `cleanDay` build each record again from the known fields before it
 * is saved and after it is read, so a field that is not listed here cannot be kept.
 */

/** Interactions at least this long are kept one by one; shorter ones are only counted. Event Timing rounds to 8 ms. */
export const SLOW_INTERACTION_MS = 104

export const timingScreens = ['mrList', 'projects', 'project', 'user', 'settings', 'mr', 'mrOverview', 'mrChanges', 'mrDiscussion', 'mrPipelines'] as const
export type TimingScreen = typeof timingScreens[number]

/** openMr ends when the MR's title shows; openMrChanges and openMrDiscussion when the tab it opened on shows its content. */
export const openOperations = ['openMr', 'openMrChanges', 'openMrDiscussion', 'changes', 'discussion'] as const
export type OpenOperation = typeof openOperations[number]

/** Where the content shown first came from. */
export const contentSources = ['memory', 'saved', 'network'] as const
export type ContentSource = typeof contentSources[number]

/** The long animation frames that overlap an operation. */
export interface FrameTimes {
  blocking: number
  script: number
  /** Style and layout. */
  layout: number
}

interface Noted {
  /** When it started, in milliseconds since 1970. */
  at: number
  version: string
}

export interface InteractionRecord extends Noted, FrameTimes {
  kind: 'interaction'
  screen: TimingScreen
  input: 'pointer' | 'key'
  /** From the input to the next frame, as Event Timing gives it. */
  duration: number
  delay: number
  processing: number
  presentation: number
}

export interface OpenRecord extends Noted, FrameTimes {
  kind: 'open'
  operation: OpenOperation
  /** The screen was still kept from an earlier visit. */
  kept: boolean
  from: ContentSource
  /** From the input to the frame that shows the content. */
  shown: number
  /** Before the last read the content waited for began, and between its look at the saved data and its request. */
  before: number
  /** That read's look at the saved data. */
  saved: number
  /** That read's request, as the screen waited for it. */
  network: number
  /** Parts of the request, timed by Rust; the rest is the transfer to the screen. */
  wait: number
  http: number
  save: number
  /** From the data's arrival to `shown`. */
  render: number
  files?: number
  lines?: number
  threads?: number
}

export type TimingRecord = InteractionRecord | OpenRecord

/** What one screen's day adds up to. */
export interface TimingDay {
  /** The local date, as 2026-12-22. */
  day: string
  screen: TimingScreen
  /** Clicks and key presses, slow or not. */
  interactions: number
  /** Operations left for another before their content showed. */
  abandoned: number
  /** Long animation frames outside every recorded operation, such as while scrolling. */
  frames: number
  blocking: number
  longest: number
}

export interface TimingData { records: TimingRecord[]; days: TimingDay[] }

export function localDay(at: number): string {
  const date = new Date(at)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

type Fields = Record<string, unknown>

function oneOf<T extends string>(values: readonly T[], value: unknown): T | undefined {
  return values.find((item) => item === value)
}

/** A duration or a count: whole, not negative; anything else counts as 0. */
function amount(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.round(value) : 0
}

function optional(name: 'files' | 'lines' | 'threads', value: unknown) {
  return typeof value === 'number' ? { [name]: amount(value) } : {}
}

export function cleanRecord(value: unknown): TimingRecord | null {
  if (!value || typeof value !== 'object') return null
  const fields = value as Fields
  const at = amount(fields.at)
  if (!at) return null
  const noted = {
    at,
    blocking: amount(fields.blocking),
    layout: amount(fields.layout),
    script: amount(fields.script),
    version: typeof fields.version === 'string' && /^\d+\.\d+\.\d+$/u.test(fields.version) ? fields.version : '',
  }
  if (fields.kind === 'interaction') {
    const screen = oneOf(timingScreens, fields.screen)
    const input = oneOf(['pointer', 'key'] as const, fields.input)
    if (!screen || !input) return null
    return { ...noted, delay: amount(fields.delay), duration: amount(fields.duration), input, kind: 'interaction', presentation: amount(fields.presentation), processing: amount(fields.processing), screen }
  }
  const operation = oneOf(openOperations, fields.operation)
  const from = oneOf(contentSources, fields.from)
  if (fields.kind !== 'open' || !operation || !from) return null
  return {
    ...noted, before: amount(fields.before), from, http: amount(fields.http), kept: fields.kept === true, kind: 'open', network: amount(fields.network), operation,
    render: amount(fields.render), save: amount(fields.save), saved: amount(fields.saved), shown: amount(fields.shown), wait: amount(fields.wait),
    ...optional('files', fields.files), ...optional('lines', fields.lines), ...optional('threads', fields.threads),
  }
}

export function cleanDay(value: unknown): TimingDay | null {
  if (!value || typeof value !== 'object') return null
  const fields = value as Fields
  const screen = oneOf(timingScreens, fields.screen)
  if (!screen || typeof fields.day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/u.test(fields.day)) return null
  return { abandoned: amount(fields.abandoned), blocking: amount(fields.blocking), day: fields.day, frames: amount(fields.frames), interactions: amount(fields.interactions), longest: amount(fields.longest), screen }
}
