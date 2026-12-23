import type { BlameBlock } from '../../types/gitlab'
import { blameAttributions, blameWindowStart } from './blameLines'
import type { ParsedLine } from './diffParser'
import type { LineRange } from './lineHistory'

/** With more lines of one commit around, as after reformatting, only the chosen line is followed. */
export const MAX_GROUP_LINES = 50

export interface LineGroup {
  range: LineRange
  /** The commit wrote more lines around the chosen one than a group holds, so `range` is that line alone. */
  wide: boolean
}

export const lineCount = (range: LineRange) => range.end - range.start + 1

export const holdsLine = (range: LineRange, line: number) => line >= range.start && line <= range.end

/**
 * The neighbouring lines a diff adds around the new line `line`, or null when it does not add it. In Markdown, unchanged
 * blank lines between them do not end the change, as in its rendered form.
 */
export function addedRun(lines: readonly ParsedLine[], line: number, markdown = false): LineRange | null {
  const added = new Set<number>()
  const blank = new Set<number>()
  for (const { kind, newLine, text } of lines) {
    if (newLine === undefined) continue
    if (kind === 'add') added.add(newLine)
    else if (markdown && !text.trim()) blank.add(newLine)
  }
  if (!added.has(line)) return null
  const reach = (step: -1 | 1) => {
    let edge = line
    for (let at = line + step; added.has(at) || blank.has(at); at += step) if (added.has(at)) edge = at
    return edge
  }
  return { end: reach(1), start: reach(-1) }
}

/**
 * The neighbouring lines that the commit of `line` wrote with it. `readWindow` reads the blame of an aligned window;
 * the next one is read only when the group reaches its edge.
 */
export async function changedTogether(line: number, readWindow: (start: number) => Promise<BlameBlock[]>): Promise<LineGroup> {
  const commits = new Map<number, string>()
  const read = new Set<number>()
  const load = async (start: number) => {
    read.add(start)
    for (const [at, { block }] of blameAttributions(await readWindow(start), start)) commits.set(at, block.commitId)
  }
  await load(blameWindowStart(line))
  const commit = commits.get(line)
  const alone = { end: line, start: line }
  if (commit === undefined) return { range: alone, wide: false }
  const sameCommit = async (at: number) => {
    if (at < 1) return false
    const start = blameWindowStart(at)
    // A window past the end of the file cannot be read, so the group ends before it.
    if (!read.has(start)) await load(start).catch(() => undefined)
    return commits.get(at) === commit
  }
  const range = { ...alone }
  for (const step of [-1, 1] as const) {
    const edge = () => step < 0 ? range.start - 1 : range.end + 1
    while (await sameCommit(edge())) {
      if (lineCount(range) === MAX_GROUP_LINES) return { range: alone, wide: true }
      if (step < 0) range.start -= 1
      else range.end += 1
    }
  }
  return { range, wide: false }
}
