import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import type { TimingDay, TimingRecord } from './record'
import { clearTimings, noteNavigation, noteRead, noteScreen, noteShown, readTimings, startTimings, waitedFor, type ReadNote } from './recorder'
import * as store from './store'

vi.mock('./store', () => ({ appendTimings: vi.fn(), loadTimings: vi.fn(), pruneTimings: vi.fn(), removeTimings: vi.fn() }))

const read = (more: Partial<ReadNote>): ReadNote => ({ end: 0, hit: true, kind: 'diffs', mode: 'cache', requestId: 'a', start: 0, ...more })

let observers: FakeObserver[] = []
class FakeObserver {
  static supportedEntryTypes = ['event', 'long-animation-frame']
  options: PerformanceObserverInit = {}
  constructor(readonly report: (list: { getEntries: () => unknown[] }) => void) { observers.push(this) }
  observe(options: PerformanceObserverInit) { this.options = options }
  disconnect() { observers = observers.filter((item) => item !== this) }
}
const report = (type: string, ...entries: unknown[]) => observers.find((item) => item.options.type === type)!.report({ getEntries: () => entries })
const saved = () => vi.mocked(store.appendTimings).mock.calls.reduce<{ days: TimingDay[]; records: TimingRecord[] }>((all, [records, days]) => ({ days: [...all.days, ...days], records: [...all.records, ...records] }), { days: [], records: [] })

let stop: () => void
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance', 'Date', 'requestAnimationFrame', 'cancelAnimationFrame'] })
  observers = []
  vi.stubGlobal('PerformanceObserver', FakeObserver)
  vi.stubGlobal('indexedDB', {})
  vi.stubGlobal('requestIdleCallback', undefined)
  vi.mocked(store.appendTimings).mockReset().mockResolvedValue()
  vi.mocked(store.loadTimings).mockReset().mockResolvedValue({ days: [], records: [] })
  vi.mocked(store.pruneTimings).mockReset().mockResolvedValue()
  vi.mocked(store.removeTimings).mockReset().mockResolvedValue()
  vi.advanceTimersByTime(5000)
  stop = startTimings('1.2.3')
  noteScreen('mrList')
})
afterEach(async () => {
  stop()
  await clearTimings()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

it('times an opening from the click to the frame that shows it, split by what it waited for', async () => {
  const start = performance.now()
  noteNavigation('mrChanges', 'changes')
  noteRead(read({ end: start + 20, hit: false, start }))
  vi.advanceTimersByTime(300)
  noteRead(read({ end: start + 300, mode: 'network', start: start + 20, timing: { httpMs: 230, saveMs: 10, waitMs: 5 } }))
  vi.advanceTimersByTime(40)
  noteShown('changes', false, () => ({ files: 2, lines: 70 }))
  vi.advanceTimersByTime(17)
  await readTimings()
  const [record] = saved().records
  expect(record).toMatchObject({ files: 2, from: 'network', http: 230, kept: false, kind: 'open', lines: 70, network: 280, operation: 'changes', save: 10, saved: 20, version: '1.2.3', wait: 5 })
  if (record.kind !== 'open') throw new Error('not an opening')
  expect(record.shown).toBeGreaterThanOrEqual(340)
  expect(record.before + record.saved + record.network + record.render).toBeCloseTo(record.shown)
})

it('times the title of an MR and the content of the tab it opens on from the same click', async () => {
  noteNavigation('mr', 'mr')
  vi.advanceTimersByTime(50)
  noteShown('mr', false)
  vi.advanceTimersByTime(100)
  noteShown('discussion', false, () => ({ threads: 4 }))
  vi.advanceTimersByTime(20)
  window.dispatchEvent(new MouseEvent('click', { detail: 1 }))
  // Shown again without a navigation, as after a refresh.
  noteShown('discussion', true)
  vi.advanceTimersByTime(20)
  await readTimings()
  expect(saved().records.map((record) => record.kind === 'open' && record.operation)).toEqual(['openMr', 'openMrDiscussion'])
  // The location named no tab; the content told which one the MR opened on.
  expect(saved().days).toEqual([expect.objectContaining({ interactions: 1, screen: 'mrDiscussion' })])
})

it('counts an opening left before its content showed, without a time', async () => {
  noteNavigation('mrChanges', 'changes')
  noteNavigation('mrDiscussion', 'discussion')
  noteShown('changes', false)
  noteShown('discussion', false)
  vi.advanceTimersByTime(20)
  await readTimings()
  expect(saved().records.map((record) => record.kind === 'open' && record.operation)).toEqual(['discussion'])
  expect(saved().days).toEqual([expect.objectContaining({ abandoned: 1, screen: 'mrChanges' })])
})

it('keeps the longest event of a press, where it began, with its frames', async () => {
  const start = performance.now()
  const event = (name: string, duration: number) => ({ duration, interactionId: 7, name, processingEnd: start + 150, processingStart: start + 4, startTime: start })
  vi.advanceTimersByTime(10)
  noteNavigation('settings')
  report('event', event('pointerup', 120), event('click', 160), { ...event('pointermove', 400), interactionId: 0 })
  report('long-animation-frame', { blockingDuration: 100, duration: 150, scripts: [{ duration: 90 }, { duration: 30 }], startTime: start, styleAndLayoutStart: start + 130 },
    // Drew nothing and overlaps no interaction.
    { blockingDuration: 20, duration: 70, scripts: [], startTime: start + 2000, styleAndLayoutStart: 0 })
  await readTimings()
  const { days, records } = saved()
  expect(records).toEqual([expect.objectContaining({ blocking: 100, delay: 4, duration: 160, input: 'pointer', layout: 20, presentation: 10, processing: 146, screen: 'mrList', script: 120 })])
  expect(days).toEqual([expect.objectContaining({ blocking: 20, frames: 1, longest: 70, screen: 'settings' })])
})

it('counts each click and key press once', async () => {
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }))
  window.dispatchEvent(new MouseEvent('click', { detail: 0 }))
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'j', repeat: true }))
  window.dispatchEvent(new MouseEvent('click', { detail: 1 }))
  await readTimings()
  expect(saved().days).toEqual([expect.objectContaining({ interactions: 2, screen: 'mrList' })])
})

it('saves by itself, and not before the operation has settled', async () => {
  window.dispatchEvent(new MouseEvent('click', { detail: 1 }))
  await vi.advanceTimersByTimeAsync(9000)
  expect(store.appendTimings).not.toHaveBeenCalled()
  await vi.advanceTimersByTimeAsync(1100)
  expect(store.appendTimings).toHaveBeenCalledOnce()
})

it('saves nothing noted before a removal after it', async () => {
  window.dispatchEvent(new MouseEvent('click', { detail: 1 }))
  await clearTimings()
  await vi.advanceTimersByTimeAsync(20_000)
  expect(store.removeTimings).toHaveBeenCalledOnce()
  expect(store.appendTimings).not.toHaveBeenCalled()
})

it('notes nothing once stopped, and gives up on storage that keeps failing', async () => {
  vi.mocked(store.appendTimings).mockRejectedValue(new Error('full'))
  for (let i = 0; i < 5; i += 1) {
    window.dispatchEvent(new MouseEvent('click', { detail: 1 }))
    await vi.advanceTimersByTimeAsync(11_000)
  }
  expect(store.appendTimings).toHaveBeenCalledTimes(3)
  stop()
  expect(observers).toHaveLength(0)
  vi.mocked(store.appendTimings).mockClear()
  window.dispatchEvent(new MouseEvent('click', { detail: 1 }))
  await vi.advanceTimersByTimeAsync(11_000)
  expect(store.appendTimings).not.toHaveBeenCalled()
})

it('does not start without the browser parts it needs', () => {
  stop()
  vi.stubGlobal('indexedDB', undefined)
  stop = startTimings('1.2.3')
  expect(observers).toHaveLength(0)
})

it('takes the first answer with data of each request as what the content waited for', () => {
  const noted = [
    read({ end: 30, start: 10 }),
    // The refresh of what the saved data already showed.
    read({ end: 60, mode: 'network', start: 30 }),
    // A refresh of a screen already loaded never looks at the saved data.
    read({ end: 70, mode: 'network', requestId: 'b', start: 5 }),
    read({ end: 65, kind: 'approvals', requestId: 'c', start: 5 }),
    read({ end: 90, requestId: 'd', start: 40 }),
  ]
  expect(waitedFor('changes', 0, 80, noted)).toEqual({ from: 'saved', parts: { before: 10, http: 0, network: 0, save: 0, saved: 20, wait: 0 }, until: 30 })
})

it('counts a read made before the click as memory, and one under way only from the click', () => {
  expect(waitedFor('changes', 100, 200, [read({ end: 90, start: 10 })])).toMatchObject({ from: 'memory', until: 100 })
  const { parts } = waitedFor('changes', 100, 200, [read({ end: 60, hit: false, start: 50 }), read({ end: 150, mode: 'network', start: 60, timing: { httpMs: 80, saveMs: 1, waitMs: 1 } })])
  expect(parts).toMatchObject({ before: 0, http: 0, network: 50, saved: 0 })
})

it('counts the time between a look that found nothing and its request as before the read', () => {
  const { parts, until } = waitedFor('discussion', 0, 100, [read({ end: 30, hit: false, kind: 'discussions', start: 10 }), read({ end: 70, kind: 'discussions', mode: 'network', start: 50 })])
  expect(parts).toMatchObject({ before: 30, network: 20, saved: 20 })
  expect(parts.before + parts.saved + parts.network).toBe(until)
})

it('counts the look for saved data that holds an MR back, though the title was in memory', () => {
  expect(waitedFor('mr', 0, 100, [read({ end: 40, hit: false, kind: 'discussions', start: 5 })])).toMatchObject({ from: 'memory', parts: { before: 5, saved: 35 }, until: 40 })
})
