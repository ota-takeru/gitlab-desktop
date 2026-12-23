import type { translate } from '../../i18n/i18n'
import type { Diff, Discussion, Draft, Position } from '../../types/gitlab'
import { diffGaps, gapAfter } from './diffGaps'
import type { ThreadView } from './DiffThreads'
import type { DiffLineCounts, ParsedLine } from './diffParser'

/** Places line comments of a diff file by line, for the threads shown under diff lines. */

export function pendingDraftsByLine(drafts: Draft[] | undefined, diff: Diff | undefined, headSha: string | undefined): Map<string, Draft[]> {
  const byLine = new Map<string, Draft[]>()
  if (!drafts || !diff || !headSha) return byLine
  for (const draft of drafts) {
    const position = draft.position
    if (!position || position.positionType !== 'text' || position.headSha !== headSha || (position.newPath !== diff.newPath && position.oldPath !== diff.oldPath)) continue
    const key = lineKey(position)
    if (key) byLine.set(key, [...byLine.get(key) ?? [], draft])
  }
  return byLine
}

/** Lines are matched like positions: by the new line number, or the old one for removed lines. */
export function lineKey(line: Pick<ParsedLine, 'newLine' | 'oldLine'>): string | null {
  if (line.newLine != null) return `n:${line.newLine}`
  return line.oldLine != null ? `o:${line.oldLine}` : null
}

/**
 * The commented lines: `12`, or `12〜15` for a multi-line comment. A line that
 * exists only before the change is marked `−`, where a range mixes the sides.
 */
export function positionLines(position: Pick<Position, 'newLine' | 'oldLine' | 'lineRange'>, t: typeof translate): string {
  const end = position.newLine ?? position.oldLine
  if (end == null) return 'file'
  const range = position.lineRange
  const start = range?.start.newLine ?? range?.start.oldLine
  if (!range || start == null || (start === end && (range.start.newLine == null) === (position.newLine == null))) return String(end)
  const mixed = (range.start.newLine == null) !== (position.newLine == null)
  const label = (line: number, oldOnly: boolean) => mixed && oldOnly ? `−${line}` : String(line)
  return t('review.lineRange', { start: label(start, range.start.newLine == null), end: label(end, position.newLine == null) })
}

/** Where a line comment is, such as `src/a.ts:12〜15`. */
export function positionLabel(position: Pick<Position, 'newPath' | 'newLine' | 'oldLine' | 'lineRange'>, t: typeof translate): string {
  return `${position.newPath}:${positionLines(position, t)}`
}

/** Threads of the file placed by line, those on the whole file, and how many belong to another version of it. */
export function threadsByLine(discussions: Discussion[] | undefined, diff: Diff | undefined, headSha: string | undefined): { byLine: Map<string, Discussion[]>; onFile: Discussion[]; outdated: number } {
  const byLine = new Map<string, Discussion[]>()
  const onFile: Discussion[] = []
  let outdated = 0
  if (!discussions || !diff) return { byLine, onFile, outdated }
  for (const discussion of discussions) {
    const position = discussion.notes.find((note) => !note.system && note.position)?.position
    if (!position || (position.newPath !== diff.newPath && position.oldPath !== diff.oldPath)) continue
    const key = position.positionType === 'text' ? lineKey(position) : null
    if (position.positionType === 'text' && !key) continue
    if (!headSha || position.headSha !== headSha) { outdated += 1; continue }
    if (key) byLine.set(key, [...byLine.get(key) ?? [], discussion])
    else onFile.push(discussion)
  }
  return { byLine, onFile, outdated }
}

/** Threads whose line is neither among the shown lines nor in the lines hidden around them. */
export function threadsOffLines(byLine: Map<string, Discussion[]>, lines: ParsedLine[]): Discussion[] {
  if (!byLine.size) return []
  const left = new Map(byLine)
  for (const line of lines) for (const key of shownKeys(line)) left.delete(key)
  if (!left.size) return []
  for (const gap of [...diffGaps(lines, 0), gapAfter(lines)]) {
    if (!gap?.start || !gap.count) continue
    for (const key of left.keys()) if (key.startsWith('n:') && Number(key.slice(2)) >= gap.start.newLine && Number(key.slice(2)) < gap.start.newLine + gap.count) left.delete(key)
  }
  return [...left.values()].flat()
}

/** The thread a comment's position was taken from. */
export function threadAt(discussions: Discussion[] | undefined, position: Position): Discussion | undefined {
  const same = (other: Position | null | undefined) => other && other.positionType === position.positionType && other.headSha === position.headSha
    && other.newPath === position.newPath && other.oldPath === position.oldPath && lineKey(other) === lineKey(position)
  return discussions?.find((discussion) => discussion.notes.some((note) => !note.system && same(note.position)))
}

/** New-side numbers of the lines that hold threads or drafts. */
export function commentedLines(view: ThreadView): number[] {
  return [...view.threads.keys(), ...view.drafts?.keys() ?? []].flatMap((key) => key.startsWith('n:') ? Number(key.slice(2)) : [])
}

export interface FileThreadCount { total: number; unresolved: number }

/** Thread counts compared by value: they are counted again for every file whenever the threads or files change. */
export function sameThreadCount(left: FileThreadCount | undefined, right: FileThreadCount | undefined): boolean {
  return left === right || (Boolean(left) && Boolean(right) && left!.total === right!.total && left!.unresolved === right!.unresolved)
}

/** Comment threads on each changed file, current or on an older version, and how many still need resolving. */
export function threadCountsByFile(discussions: Discussion[] | undefined, diffs: Diff[]): Map<string, FileThreadCount> {
  const counts = new Map<string, FileThreadCount>()
  if (!discussions?.length) return counts
  const byPath = new Map<string, string>()
  for (const diff of diffs) {
    const path = diff.newPath || diff.oldPath
    if (diff.oldPath) byPath.set(`o:${diff.oldPath}`, path)
    if (diff.newPath) byPath.set(`n:${diff.newPath}`, path)
  }
  for (const discussion of discussions) {
    const position = discussion.notes.find((note) => !note.system && note.position)?.position
    const path = position ? byPath.get(`n:${position.newPath}`) ?? byPath.get(`o:${position.oldPath}`) : undefined
    if (!path) continue
    const current = counts.get(path) ?? { total: 0, unresolved: 0 }
    const unresolved = discussion.notes.some((note) => note.resolvable && !note.resolved)
    counts.set(path, { total: current.total + 1, unresolved: current.unresolved + (unresolved ? 1 : 0) })
  }
  return counts
}

/** The row's name carries its review state, which the marks show only visually. */
export function fileRowLabel(path: string, conflicted: boolean | undefined, threads: FileThreadCount | undefined, reviewed: boolean, lines: DiffLineCounts | null | undefined, t: typeof translate): string {
  return [path, conflicted ? t('review.fileTree.kind.conflicted') : null, lines ? t('review.diff.lineCounts', { added: lines.added, removed: lines.removed }) : null, threads?.total ? threadLabel(threads, t) : null, reviewed ? t('review.fileTree.reviewed') : null].filter(Boolean).join(t('common.list.separator'))
}

/** What a file row's marks mean, for its tooltip. */
export function fileRowNotes(conflicted: boolean | undefined, threads: FileThreadCount | undefined, reviewed: boolean, t: typeof translate): string[] {
  return [conflicted ? t('review.fileTree.kind.conflicted') : null, threads?.total ? threadLabel(threads, t) : null, reviewed ? t('review.fileTree.reviewed') : null].filter((note) => note !== null)
}

export function threadLabel({ total, unresolved }: FileThreadCount, t: typeof translate): string {
  return unresolved ? t('review.fileTree.threadsUnresolved', { total, unresolved }) : t('review.fileTree.threads', { total })
}

/** A line of the diff, or one known only by its number. */
export type ThreadLine = Pick<ParsedLine, 'newLine' | 'oldLine' | 'whitespaceOnly'> & Partial<Pick<ParsedLine, 'newPath' | 'oldPath'>>

function shownKeys(line: ThreadLine): string[] {
  const key = lineKey(line)
  // A line shown as unchanged because only its whitespace changed keeps the comments on its removed version too.
  return key && line.whitespaceOnly && line.oldLine != null ? [key, `o:${line.oldLine}`] : key ? [key] : []
}

export function lineThreadKeys(line?: ThreadLine, view?: ThreadView): string[] {
  return line && view ? shownKeys(line) : []
}

export function lineComposer(line?: ThreadLine, view?: ThreadView): React.ReactNode {
  const key = line && view ? lineKey(line) : null
  return key && line && view?.composer?.key === key && (view.composer.position.newPath === line.newPath || view.composer.position.oldPath === line.oldPath) ? view.composer.node : null
}

/** Whether LineThreads shows anything under the line. */
export function lineHasThreads(line: ParsedLine | undefined, view: ThreadView | undefined): boolean {
  return lineThreadKeys(line, view).some((at) => Boolean(view?.threads.get(at)?.length || view?.drafts?.get(at)?.length)) || Boolean(lineComposer(line, view))
}
