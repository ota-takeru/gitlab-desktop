import type { BlameBlock } from '../../types/gitlab'

/** Lines of one blame read, at most Rust's MAX_BLAME_LINES. GitLab takes as long for these as for 80; see docs/validation.md. */
export const BLAME_WINDOW = 500

/** Aligned windows share one React Query cache entry across nearby rows. */
export function blameWindowStart(line: number): number {
  return Math.floor((Math.max(1, line) - 1) / BLAME_WINDOW) * BLAME_WINDOW + 1
}

/** The GitLab API returns ordered runs; each belongs to consecutive line numbers
 * at the requested revision, not to diff-row indices. */
export function blameByLine(blocks: readonly BlameBlock[], startLine: number): ReadonlyMap<number, BlameBlock> {
  const lines = new Map<number, BlameBlock>()
  let line = startLine
  for (const block of blocks) {
    for (let offset = 0; offset < block.lines.length; offset += 1) {
      lines.set(line, block)
      line += 1
    }
  }
  return lines
}

const DAY = 24 * 60 * 60 * 1000
/** Each step is about three times as long as the one before it: a month, three months, a year, three years. */
const AGE_STEPS = [30, 90, 365, 3 * 365]

/** How old a commit is, from 0, the newest, to 4; undefined when its time is not known. The same for every file. */
export function blameAge(committedAt: string, now = Date.now()): number | undefined {
  const days = (now - Date.parse(committedAt)) / DAY
  if (Number.isNaN(days)) return undefined
  const step = AGE_STEPS.findIndex((limit) => days < limit)
  return step < 0 ? AGE_STEPS.length : step
}
