import { localDay, openOperations, timingScreens, type ContentSource, type OpenOperation, type OpenRecord, type TimingData, type TimingRecord, type TimingScreen } from './record'

export interface OpenSummary {
  operation: OpenOperation
  kept: boolean
  count: number
  median: number
  p95: number
  longest: number
  /** The median of each part. The parts of one operation add up to its time; their medians need not. */
  parts: Record<'before' | 'saved' | 'network' | 'http' | 'render', number>
  sources: Record<ContentSource, number>
}

export interface ScreenSummary {
  screen: TimingScreen
  interactions: number
  slow: number
  /** As INP counts it: the longest, leaving out one for every 50 interactions. Null when it is below the shortest one kept. */
  inp: number | null
  longest: number | null
  /** Long animation frames outside the recorded operations. */
  frames: number
  blocking: number
  longestFrame: number
  abandoned: number
}

export interface TimingSummary { opens: OpenSummary[]; screens: ScreenSummary[]; slowest: TimingRecord[] }

const DAY_MS = 24 * 60 * 60_000
const SLOWEST = 10

/** The value that `share` of the sorted values are at or below. */
export function percentile(sorted: readonly number[], share: number): number {
  return sorted.length ? sorted[Math.max(0, Math.ceil(sorted.length * share) - 1)] : 0
}

const ascending = (values: number[]) => values.sort((left, right) => left - right)
const total = (record: TimingRecord) => record.kind === 'open' ? record.shown : record.duration

export function withinDays(data: TimingData, days: number, now = Date.now()): TimingData {
  const from = localDay(now - (days - 1) * DAY_MS)
  return { days: data.days.filter((day) => day.day >= from), records: data.records.filter((record) => localDay(record.at) >= from) }
}

function openSummary(operation: OpenOperation, kept: boolean, records: OpenRecord[]): OpenSummary {
  const sorted = (field: 'shown' | keyof OpenSummary['parts']) => ascending(records.map((record) => record[field]))
  const shown = sorted('shown')
  const median = (field: keyof OpenSummary['parts']) => percentile(sorted(field), 0.5)
  const from = (source: ContentSource) => records.filter((record) => record.from === source).length
  return {
    count: records.length, kept, longest: shown.at(-1) ?? 0, median: percentile(shown, 0.5), operation, p95: percentile(shown, 0.95),
    parts: { before: median('before'), http: median('http'), network: median('network'), render: median('render'), saved: median('saved') },
    sources: { memory: from('memory'), network: from('network'), saved: from('saved') },
  }
}

export function summarizeTimings({ days, records }: TimingData): TimingSummary {
  const opens = openOperations.flatMap((operation) => [false, true].flatMap((kept) => {
    const matching = records.filter((record): record is OpenRecord => record.kind === 'open' && record.operation === operation && record.kept === kept)
    return matching.length ? [openSummary(operation, kept, matching)] : []
  }))
  const screens = timingScreens.flatMap((screen): ScreenSummary[] => {
    const own = days.filter((day) => day.screen === screen)
    const sum = (field: 'interactions' | 'frames' | 'blocking' | 'abandoned') => own.reduce((all, day) => all + day[field], 0)
    const slow = ascending(records.flatMap((record) => record.kind === 'interaction' && record.screen === screen ? [record.duration] : [])).reverse()
    const interactions = Math.max(sum('interactions'), slow.length)
    const frames = sum('frames')
    const abandoned = sum('abandoned')
    if (!interactions && !frames && !abandoned) return []
    return [{
      abandoned, blocking: sum('blocking'), frames, inp: slow[Math.floor(interactions / 50)] ?? null, interactions, longest: slow[0] ?? null,
      longestFrame: Math.max(0, ...own.map((day) => day.longest)), screen, slow: slow.length,
    }]
  })
  return { opens, screens, slowest: [...records].sort((left, right) => total(right) - total(left)).slice(0, SLOWEST) }
}
