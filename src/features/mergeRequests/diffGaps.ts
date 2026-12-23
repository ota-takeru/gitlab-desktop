import { splitFileLines, type ParsedLine } from './diffParser'

/** Hidden lines are revealed a bounded step at a time, like a diff page. */
export const GAP_STEP = 600

/** Unchanged lines Git shows on each side of a change, where the file has them. */
const CONTEXT_LINES = 3

/** Unchanged lines GitLab omitted before a displayed diff line, or after the last one. */
export interface DiffGapInfo {
  /** Infinity for the rest of the file, whose length only the file tells. */
  count: number
  /** The file may end before `count` lines. */
  toEnd?: boolean
  oldPath: string
  newPath: string
  /** First hidden line on each side; unknown when the diff around the gap does not tell. */
  start?: { oldLine: number; newLine: number }
  /** A displayed new-side line beside the gap, to check the file matches the diff. */
  beside?: { newLine: number; text: string }
}

/**
 * Number of unchanged lines omitted before each displayed line, and where they
 * start. Hidden lines are unchanged, so both sides shift by the offset of the
 * context line next to the gap (zero before the first change of the file).
 */
export function diffGaps(lines: ParsedLine[], startIndex: number): DiffGapInfo[] {
  let lastOld: number | undefined
  let lastNew: number | undefined
  return lines.map((line, index) => {
    const first = startIndex + index === 0
    let count = 0
    if (first) count = Math.max(0, (line.newLine ?? line.oldLine ?? 1) - 1)
    else if (line.newLine !== undefined && lastNew !== undefined) count = Math.max(0, line.newLine - lastNew - 1)
    else if (line.oldLine !== undefined && lastOld !== undefined) count = Math.max(0, line.oldLine - lastOld - 1)
    if (line.oldLine !== undefined) lastOld = line.oldLine
    if (line.newLine !== undefined) lastNew = line.newLine
    const gap: DiffGapInfo = { count, newPath: line.newPath, oldPath: line.oldPath }
    if (count === 0) return gap
    const previous = index > 0 ? lines[index - 1] : undefined
    const offset = line.kind === 'context' ? line.oldLine! - line.newLine!
      : previous?.kind === 'context' ? previous.oldLine! - previous.newLine!
        : first ? 0 : undefined
    if (offset !== undefined) {
      const newEnd = line.newLine !== undefined ? line.newLine - 1 : line.oldLine! - 1 - offset
      const start = { newLine: newEnd - count + 1, oldLine: newEnd - count + 1 + offset }
      if (start.newLine >= 1 && start.oldLine >= 1) gap.start = start
    }
    const next = lines.slice(index).find((candidate) => candidate.newLine !== undefined)
    if (next?.newLine !== undefined) gap.beside = { newLine: next.newLine, text: next.text }
    return gap
  })
}

/** The lines after the last hunk. With fewer unchanged lines at its end than Git shows, the hunk ends with the file. */
export function gapAfter(lines: ParsedLine[]): DiffGapInfo | undefined {
  const tail = lines.slice(-CONTEXT_LINES)
  const last = tail.at(-1)
  if (tail.length < CONTEXT_LINES || last?.oldLine === undefined || last.newLine === undefined || last.endsFile) return undefined
  if (tail.some((line) => line.kind !== 'context' || line.whitespaceOnly)) return undefined
  return {
    beside: { newLine: last.newLine, text: last.text },
    count: Infinity,
    newPath: last.newPath,
    oldPath: last.oldPath,
    start: { newLine: last.newLine + 1, oldLine: last.oldLine + 1 },
    toEnd: true,
  }
}

export interface GapPart {
  gap: DiffGapInfo
  /** The commented lines in it, which keep it open. */
  commented: number[]
}

/** Splits a gap at its commented lines (new side): each is shown with the lines around it, as on GitLab. */
export function gapParts(gap: DiffGapInfo, commented: number[]): GapPart[] {
  const { start } = gap
  const inside = start ? commented.filter((line) => line >= start.newLine && line < start.newLine + gap.count).sort((left, right) => left - right) : []
  if (!start || !inside.length) return [{ commented: [], gap }]
  const end = start.newLine + gap.count
  const opened: Array<{ commented: number[]; from: number; to: number }> = []
  for (const line of inside) {
    const from = Math.max(start.newLine, line - CONTEXT_LINES)
    const to = Math.min(end, line + CONTEXT_LINES + 1)
    const last = opened.at(-1)
    if (last && from <= last.to) {
      last.to = to
      last.commented.push(line)
    } else opened.push({ commented: [line], from, to })
  }
  const parts: GapPart[] = []
  const cut = (from: number, to: number, commented: number[]) => {
    if (to > from) parts.push({ commented, gap: { ...gap, count: to - from, start: { newLine: from, oldLine: start.oldLine + from - start.newLine } } })
  }
  let at = start.newLine
  for (const { commented, from, to } of opened) {
    cut(at, from, [])
    cut(from, to, commented)
    at = to
  }
  cut(at, end, [])
  return parts
}

/** Up to `shown` hidden lines of a gap read from the file and how many it has, or null when the file does not match the diff. */
export function gapLines(content: string, gap: DiffGapInfo, shown: number): { count: number; lines: ParsedLine[] } | null {
  if (!gap.start) return null
  const file = splitFileLines(content)
  const { newLine, oldLine } = gap.start
  const left = Math.max(0, file.length - newLine + 1)
  if (left < gap.count && !gap.toEnd) return null
  if (gap.beside && file[gap.beside.newLine - 1] !== gap.beside.text) return null
  const count = Math.min(gap.count, left)
  const lines = file.slice(newLine - 1, newLine - 1 + Math.min(shown, count)).map((text, index): ParsedLine => ({
    commentable: false,
    kind: 'context',
    newLine: newLine + index,
    newPath: gap.newPath,
    oldLine: oldLine + index,
    oldPath: gap.oldPath,
    prefix: ' ',
    text,
  }))
  return { count, lines }
}
