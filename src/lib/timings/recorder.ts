import { localDay, SLOW_INTERACTION_MS, type ContentSource, type FrameTimes, type InteractionRecord, type OpenOperation, type OpenRecord, type TimingData, type TimingDay, type TimingRecord, type TimingScreen } from './record'
import { appendTimings, loadTimings, pruneTimings, removeTimings } from './store'

/**
 * Times the operations of the running app (docs/performance.md, "The record in the installed app").
 *
 * The page is only slowed by what runs here during an operation, so the listeners and observers just note numbers.
 * They are put together and saved while the page is idle, at most every SAVE_EVERY_MS.
 */

const SAVE_EVERY_MS = 10_000
/** Entries of an operation's frames and events come after its last frame; it is put together once this has passed. */
const SETTLE_MS = 1000
/** An input this long ago did not start the navigation. */
const INPUT_BEFORE_MS = 1000
/** An operation not over by then was not waited for, or never will be over (a failed read). */
const GIVE_UP_MS = 60_000
/** Bounds what is held between two saves. */
const MAX_HELD = 500
const MAX_FAILURES = 3

export type NativeTiming = { waitMs: number; httpMs: number; saveMs: number }

/** One call of the read command. Its kind and request are compared here and never saved. */
export interface ReadNote {
  kind: string
  mode: 'cache' | 'network'
  requestId: string
  start: number
  end: number
  hit: boolean
  timing?: NativeTiming
}

export type ShownContent = 'mr' | 'changes' | 'discussion'
export type ContentSize = Pick<OpenRecord, 'files' | 'lines' | 'threads'>

interface Frame extends FrameTimes { start: number; end: number }
interface Interaction { start: number; duration: number; processingStart: number; processingEnd: number; name: string }
interface Navigation { start: number; screen: TimingScreen; opens: 'mr' | 'changes' | 'discussion'; title: boolean; content: boolean }
interface Opened extends Omit<OpenRecord, keyof FrameTimes | 'at' | 'version' | keyof ContentSize> { start: number; size?: () => ContentSize }
type Gained = Pick<TimingDay, 'interactions' | 'abandoned' | 'frames' | 'blocking' | 'longest'>

/** The reads whose data each kind of content waits for. */
const contentReads: Record<ShownContent, readonly string[]> = {
  changes: ['mr', 'diffs', 'commitDiff', 'versionCompare'],
  discussion: ['mr', 'discussions'],
  mr: ['mr'],
}

let running = false
let version = ''
let reads: ReadNote[] = []
let frames: Frame[] = []
let interactions = new Map<number, Interaction>()
let opened: Opened[] = []
let navigation: Navigation | null = null
let screens: Array<{ from: number; screen: TimingScreen }> = []
let lastInput = -Infinity
let gained = new Map<string, Gained & { day: string; screen: TimingScreen }>()
let failures = 0
let timer: ReturnType<typeof setTimeout> | undefined
/** Saves, reads and the removal run one after another, so nothing noted before a removal is saved after it. */
let work: Promise<unknown> = Promise.resolve()

function inOrder<T>(step: () => Promise<T>): Promise<T> {
  const next = work.then(step, step)
  work = next.catch(() => undefined)
  return next
}

function push<T>(list: T[], item: T) {
  list.push(item)
  if (list.length > MAX_HELD) list.shift()
}

function forget() {
  reads = []
  frames = []
  interactions = new Map()
  opened = []
  navigation = null
  gained = new Map()
  screens = screens.slice(-1)
}

function screenAt(time: number): TimingScreen | undefined {
  return (screens.filter((item) => item.from <= time).at(-1) ?? screens[0])?.screen
}

function gain(screen: TimingScreen | undefined, at: number, add: Partial<Gained>) {
  if (!screen) return
  const day = localDay(performance.timeOrigin + at)
  const key = `${day} ${screen}`
  const sum = gained.get(key) ?? { abandoned: 0, blocking: 0, day, frames: 0, interactions: 0, longest: 0, screen }
  sum.abandoned += add.abandoned ?? 0
  sum.blocking += add.blocking ?? 0
  sum.frames += add.frames ?? 0
  sum.interactions += add.interactions ?? 0
  sum.longest = Math.max(sum.longest, add.longest ?? 0)
  gained.set(key, sum)
}

function saveLater() {
  if (timer !== undefined || !running) return
  timer = setTimeout(() => {
    const save = () => { timer = undefined; void inOrder(() => saveNoted(performance.now() - SETTLE_MS)) }
    if (typeof requestIdleCallback === 'function') requestIdleCallback(save, { timeout: SAVE_EVERY_MS })
    else save()
  }, SAVE_EVERY_MS)
}

function onInput(event: Event) {
  if (event instanceof KeyboardEvent && event.repeat) return
  lastInput = event.timeStamp
  // Enter or Space on a button also clicks it: one interaction, counted at its key.
  if (event instanceof MouseEvent && event.detail === 0) return
  gain(screens.at(-1)?.screen, event.timeStamp, { interactions: 1 })
  saveLater()
}

function onHidden() {
  // A hidden window draws no frames, so what is under way cannot be timed.
  if (document.visibilityState === 'hidden') navigation = null
}

function onLeave() {
  void inOrder(() => saveNoted(Infinity))
}

// Newer than TypeScript's own type.
type PressEntry = PerformanceEventTiming & { interactionId?: number }

function onEvents(list: PerformanceObserverEntryList) {
  for (const entry of list.getEntries() as PressEntry[]) {
    const id = entry.interactionId
    if (!id) continue
    // The events of one press count as one interaction, as long as its longest event.
    if ((interactions.get(id)?.duration ?? 0) >= entry.duration) continue
    if (interactions.size >= MAX_HELD) return
    interactions.set(id, { duration: entry.duration, name: entry.name, processingEnd: entry.processingEnd, processingStart: entry.processingStart, start: entry.startTime })
  }
  saveLater()
}

interface LongFrameEntry extends PerformanceEntry { blockingDuration: number; styleAndLayoutStart: number; scripts: ReadonlyArray<PerformanceEntry> }

function onFrames(list: PerformanceObserverEntryList) {
  for (const entry of list.getEntries() as LongFrameEntry[]) {
    const end = entry.startTime + entry.duration
    push(frames, {
      blocking: entry.blockingDuration, end,
      // 0 when the frame ended without drawing.
      layout: entry.styleAndLayoutStart > 0 ? end - entry.styleAndLayoutStart : 0,
      script: entry.scripts.reduce((sum, script) => sum + script.duration, 0), start: entry.startTime,
    })
  }
  saveLater()
}

/** Whether this WebView has what the record needs; without it nothing is recorded. */
export function canRecordTimings(): boolean {
  return typeof PerformanceObserver === 'function' && typeof indexedDB === 'object'
    && ['event', 'long-animation-frame'].every((type) => PerformanceObserver.supportedEntryTypes?.includes(type))
}

/** Starts recording and returns what stops it. */
export function startTimings(appVersion: string): () => void {
  if (running || !canRecordTimings()) return () => undefined
  running = true
  version = appVersion
  failures = 0
  const observers = [new PerformanceObserver(onEvents), new PerformanceObserver(onFrames)]
  observers[0].observe({ durationThreshold: SLOW_INTERACTION_MS, type: 'event' } as PerformanceObserverInit)
  observers[1].observe({ type: 'long-animation-frame' })
  const listening = new AbortController()
  const passive = { capture: true, passive: true, signal: listening.signal }
  window.addEventListener('click', onInput, passive)
  window.addEventListener('keydown', onInput, passive)
  window.addEventListener('pagehide', onLeave, passive)
  document.addEventListener('visibilitychange', onHidden, passive)
  void inOrder(() => pruneTimings()).catch(() => undefined)
  return () => {
    running = false
    listening.abort()
    for (const observer of observers) observer.disconnect()
    clearTimeout(timer)
    timer = undefined
    void inOrder(() => saveNoted(Infinity)).finally(() => { if (!running) forget() })
  }
}

export function noteAppVersion(appVersion: string): void {
  version = appVersion
}

/** The screen on view, without a navigation to it. */
export function noteScreen(screen: TimingScreen): void {
  push(screens, { from: performance.now(), screen })
}

/** The screen on view changed; `opens` says what the reader now waits for, if it is timed. */
export function noteNavigation(screen: TimingScreen, opens?: Navigation['opens']): void {
  const now = performance.now()
  noteScreen(screen)
  if (!running) return
  abandon(now)
  if (!opens) return
  navigation = { content: false, opens, screen, start: now - lastInput < INPUT_BEFORE_MS ? lastInput : now, title: false }
  lastInput = -Infinity
}

/** An opening counts as abandoned only until the MR's title shows: which content follows it is not known here. */
function abandon(now: number) {
  if (navigation && !(navigation.opens === 'mr' ? navigation.title : navigation.content)) {
    gain(navigation.screen, now, { abandoned: 1 })
    saveLater()
  }
  navigation = null
}

export function noteRead(read: ReadNote): void {
  if (running) push(reads, read)
}

/**
 * The content is in the page and its screen is not held back, so the next frame shows it. `size` is called later,
 * while the page is idle.
 */
export function noteShown(content: ShownContent, kept: boolean, size?: () => ContentSize): void {
  const current = navigation
  if (!running || !current) return
  const opening = current.opens === 'mr'
  if (content === 'mr') {
    if (!opening || current.title) return
    current.title = true
  } else {
    if (current.content || (!opening && current.opens !== content)) return
    current.content = true
    // The location of an MR may leave the tab it opens on to its screen.
    if (current.screen === 'mr') noteScreen(content === 'changes' ? 'mrChanges' : 'mrDiscussion')
  }
  const operation: OpenOperation = content === 'mr' ? 'openMr' : opening ? content === 'changes' ? 'openMrChanges' : 'openMrDiscussion' : content
  const ready = performance.now()
  const waited = waitedFor(content, current.start, ready)
  requestAnimationFrame(() => {
    // A task after the frame's callbacks, so once it is drawn.
    setTimeout(() => {
      const end = performance.now()
      const shown = end - current.start
      if (!running || shown > GIVE_UP_MS || document.visibilityState === 'hidden') return
      push(opened, { ...waited.parts, from: waited.from, kept, kind: 'open', operation, render: end - waited.until, shown, size, start: current.start })
      saveLater()
    })
  })
}

/**
 * The last read the content waited for, among those that answered between the input and `ready`. A request asks for
 * the saved data first and then GitLab; the first of the two with data is what the content waited for.
 */
export function waitedFor(content: ShownContent, start: number, ready: number, noted: readonly ReadNote[] = reads) {
  const looked = new Map<string, ReadNote>()
  let last: { read: ReadNote; look?: ReadNote } | null = null
  const answered = new Set<string>()
  for (const read of noted) {
    if (read.end > ready) continue
    const look = looked.get(read.requestId)
    if (read.mode === 'cache') looked.set(read.requestId, read)
    // A request that never looked at the saved data refreshes what is already on screen.
    else if (!look) continue
    if (answered.has(read.requestId)) continue
    // An MR's screen is held back until its saved data was looked for, whether or not there was any.
    const holds = content === 'mr' && read.mode === 'cache'
    if (read.hit) answered.add(read.requestId)
    if (!holds && !(read.hit && contentReads[content].includes(read.kind))) continue
    if (read.end > start && (!last || read.end >= last.read.end)) last = { look, read }
  }
  const none = { before: 0, http: 0, network: 0, save: 0, saved: 0, wait: 0 }
  if (!last) return { from: 'memory' as ContentSource, parts: none, until: start }
  const { read, look } = last
  const spent = (from: number, until: number) => Math.max(0, until - Math.max(from, start))
  // The title of an MR opened from a list is there already; other reads only hold its screen back.
  const from: ContentSource = !read.hit || !contentReads[content].includes(read.kind) ? 'memory' : read.mode === 'cache' ? 'saved' : 'network'
  const began = Math.max(start, (look ?? read).start)
  const saved = read.mode === 'cache' ? spent(read.start, read.end) : look ? spent(look.start, look.end) : 0
  const network = read.mode === 'network' ? spent(read.start, read.end) : 0
  // A busy screen sends the request some time after the look found nothing. The parts add up to what was waited only with it.
  const between = read.mode === 'network' && look ? spent(look.end, read.start) : 0
  // A request already under way at the input was timed from its own start, so its parts would not fit what was waited.
  const timing = read.mode === 'network' && read.start >= start ? read.timing : undefined
  return {
    from,
    parts: { before: began - start + between, http: timing?.httpMs ?? 0, network, save: timing?.saveMs ?? 0, saved, wait: timing?.waitMs ?? 0 },
    until: read.end,
  }
}

/** Saves what ended by `settled`. */
async function saveNoted(settled: number): Promise<void> {
  if (failures >= MAX_FAILURES) { forget(); return }
  const now = performance.now()
  if (navigation && now - navigation.start > GIVE_UP_MS) navigation = null
  const records: TimingRecord[] = []
  const covered: Array<{ start: number; end: number }> = []
  const timesOf = (start: number, end: number): FrameTimes => {
    covered.push({ end, start })
    const times = { blocking: 0, layout: 0, script: 0 }
    for (const frame of frames) {
      if (frame.end <= start || frame.start >= end) continue
      times.blocking += frame.blocking
      times.layout += frame.layout
      times.script += frame.script
    }
    return times
  }
  const at = (start: number) => Math.round(performance.timeOrigin + start)
  /** The frames from here on may still belong to an operation that is not put together yet. */
  let open = Math.min(settled, navigation?.start ?? Infinity)

  const laterOpened: Opened[] = []
  for (const item of opened) {
    const { size, start, ...times } = item
    if (start + item.shown > settled) { laterOpened.push(item); open = Math.min(open, start); continue }
    records.push({ ...times, ...timesOf(start, start + item.shown), ...size?.(), at: at(start), version })
  }
  opened = laterOpened
  for (const [id, item] of interactions) {
    const end = item.start + item.duration
    if (end > settled) { open = Math.min(open, item.start); continue }
    interactions.delete(id)
    const screen = screenAt(item.start)
    if (!screen) continue
    const record: InteractionRecord = {
      ...timesOf(item.start, end), at: at(item.start), delay: item.processingStart - item.start, duration: item.duration, input: item.name.startsWith('key') ? 'key' : 'pointer',
      kind: 'interaction', presentation: Math.max(0, end - item.processingEnd), processing: item.processingEnd - item.processingStart, screen, version,
    }
    records.push(record)
  }
  const laterFrames: Frame[] = []
  for (const frame of frames) {
    if (frame.end > open) laterFrames.push(frame)
    else if (!covered.some((item) => frame.end > item.start && frame.start < item.end)) {
      gain(screenAt(frame.start), frame.start, { blocking: frame.blocking, frames: 1, longest: frame.end - frame.start })
    }
  }
  frames = laterFrames
  const days = [...gained.values()]
  gained = new Map()
  screens = screens.slice(-50)
  if (frames.length || interactions.size || opened.length) saveLater()
  if (!records.length && !days.length) return
  try {
    await appendTimings(records, days)
    failures = 0
  } catch {
    // Full or blocked storage loses timings, never anything of the app.
    failures += 1
  }
}

/** Everything recorded, what is not saved yet included. */
export function readTimings(): Promise<TimingData> {
  return inOrder(async () => {
    await saveNoted(Infinity)
    return loadTimings()
  })
}

/** Removes the record. What was noted before the call goes too. */
export function clearTimings(): Promise<void> {
  forget()
  if (typeof indexedDB !== 'object') return Promise.resolve()
  return inOrder(async () => {
    forget()
    await removeTimings()
  })
}
