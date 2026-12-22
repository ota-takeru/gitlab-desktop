import { expect, it } from 'vitest'

import type { InteractionRecord, OpenRecord, TimingDay } from './record'
import { percentile, summarizeTimings, withinDays } from './summary'

const at = new Date(2026, 11, 22, 12).getTime()
const open = (shown: number, more: Partial<OpenRecord> = {}): OpenRecord => ({ at, before: 0, blocking: 0, from: 'saved', http: 0, kept: false, kind: 'open', layout: 0, network: 0, operation: 'changes', render: shown, save: 0, saved: 0, script: 0, shown, version: '1.0.0', wait: 0, ...more })
const press = (duration: number, more: Partial<InteractionRecord> = {}): InteractionRecord => ({ at, blocking: 0, delay: 0, duration, input: 'pointer', kind: 'interaction', layout: 0, presentation: 0, processing: 0, screen: 'mrList', script: 0, version: '1.0.0', ...more })
const day = (more: Partial<TimingDay> = {}): TimingDay => ({ abandoned: 0, blocking: 0, day: '2026-12-22', frames: 0, interactions: 0, longest: 0, screen: 'mrList', ...more })

it('takes the nearest value for a percentile', () => {
  expect(percentile([1, 2, 3, 4], 0.5)).toBe(2)
  expect(percentile([1, 2, 3, 4], 0.95)).toBe(4)
  expect(percentile([], 0.5)).toBe(0)
})

it('adds up openings by operation, apart for kept screens', () => {
  const { opens } = summarizeTimings({ days: [], records: [open(300), open(100, { from: 'network', network: 60, render: 40 }), open(200), open(20, { from: 'memory', kept: true })] })
  expect(opens).toHaveLength(2)
  expect(opens[0]).toMatchObject({ count: 3, kept: false, longest: 300, median: 200, p95: 300, sources: { memory: 0, network: 1, saved: 2 } })
  expect(opens[1]).toMatchObject({ count: 1, kept: true, median: 20 })
})

it('leaves out one slow interaction for every 50, as INP does', () => {
  const records = [press(500), press(300), press(200)]
  const inp = (interactions: number) => summarizeTimings({ days: [day({ interactions })], records }).screens[0].inp
  expect(inp(49)).toBe(500)
  expect(inp(50)).toBe(300)
  expect(inp(100)).toBe(200)
  // The 98th percentile is among the interactions too short to be kept one by one.
  expect(inp(150)).toBeNull()
})

it('counts today as the first of the days shown', () => {
  const data = { days: [day(), day({ day: '2026-12-16' }), day({ day: '2026-12-15' })], records: [open(1), open(2, { at: at - 7 * 86_400_000 })] }
  const week = withinDays(data, 7, at)
  expect(week.days.map((item) => item.day)).toEqual(['2026-12-22', '2026-12-16'])
  expect(week.records).toHaveLength(1)
})

it('lists the slowest operations of both kinds first', () => {
  expect(summarizeTimings({ days: [], records: [open(100), press(400), open(250)] }).slowest.map((record) => record.kind)).toEqual(['interaction', 'open', 'open'])
})
