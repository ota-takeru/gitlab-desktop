import type { ParsedLine } from './diffParser'

export type MarkKind = 'add' | 'remove' | 'thread' | 'search' | 'active'

export interface Mark {
  kind: MarkKind
  start: number
  /** Lines the mark covers; consecutive lines of one kind are one mark. */
  count: number
}

/** Runs of added and removed lines, then the lines with comments and the search matches drawn over them. */
export function rulerMarks(lines: ParsedLine[], threadLines: ReadonlySet<number>, searchMatches: ReadonlySet<number>, activeSearchMatch: number): Mark[] {
  const marks: Mark[] = []
  const push = (kind: MarkKind, index: number) => {
    const last = marks.at(-1)
    if (last && last.kind === kind && last.start + last.count === index) last.count += 1
    else marks.push({ count: 1, kind, start: index })
  }
  lines.forEach((line, index) => { if (line.kind === 'add' || line.kind === 'remove') push(line.kind, index) })
  for (const index of [...threadLines].sort((a, b) => a - b)) push('thread', index)
  for (const index of [...searchMatches].sort((a, b) => a - b)) push('search', index)
  if (activeSearchMatch >= 0) push('active', activeSearchMatch)
  return marks
}
