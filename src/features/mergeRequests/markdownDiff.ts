import type { LineRange, MarkdownReview } from '../../lib/markdownReview'
import { splitFileLines, type ParsedLine } from './diffParser'

/** One side of a change as the preview shows it. The numbers are those of its changed lines; the text also has the rest
 * of a paragraph only a part of which changed. */
export interface MarkdownChangeSide extends LineRange {
  text: string
}
/** One change; unchanged text around it is intentionally omitted. The rendering layer receives Markdown text, never a
 * second full-file body. */
export interface MarkdownChange {
  id: string
  old: MarkdownChangeSide | null
  new: MarkdownChangeSide | null
  /** The line of the new file it starts at, also when it only takes lines away. */
  newLine: number
}

/** Where the lines around an edit are read from: the whole diff and, when it has been read, the new file. */
export interface MarkdownDiffSource {
  diffLines: readonly ParsedLine[]
  content?: string | null
}

/** The changes of a Markdown file for the preview, which shows only them. `editedStretches` divides them, as it does
 * for the whole file (`markdownReview`), and both show a changed paragraph whole and in both versions. Rendering each
 * change separately preserves headings, lists and inline formatting while keeping unrelated document text out of the
 * review. An edit inside a table, a fenced code block or a nested list keeps the table header, the fence or the list's
 * indentation it needs to render as that structure. */
export function markdownDiffChanges(lines: readonly ParsedLine[], source?: MarkdownDiffSource): MarkdownChange[] {
  const sides = sideLines(source?.diffLines ?? lines, source?.content)
  return editedStretches(lines, sides).flatMap((stretch, index): MarkdownChange[] => {
    // What nothing shows is left to the source diff.
    if (isBlank(stretch)) return []
    const around = paragraphAround(stretch, sides)
    const makeSide = (side: 'old' | 'new'): MarkdownChangeSide | null => {
      const texts = stretch[side].map((line) => line.text)
      const start = side === 'old' ? stretch.oldLine : stretch.newLine
      const range = lineRange(stretch[side], side)
      const first = range?.firstLine ?? start
      const next = range ? range.lastLine + 1 : start
      const part = [...sides[side].slice(first - 1 - around.before, first - 1), ...texts, ...sides[side].slice(next - 1, next - 1 + around.after)] as string[]
      if (!part.length) return null
      return { ...(range ?? { firstLine: first - around.before, lastLine: next - 1 + around.after }), text: withStructure(part, linesBefore(sides[side], first - around.before)) }
    }
    const old = makeSide('old')
    const next = makeSide('new')
    return old || next ? [{ id: `${stretch.hunk ?? 'unknown'}:${old?.firstLine ?? ''}:${next?.firstLine ?? ''}:${index}`, new: next, newLine: stretch.newLine, old }] : []
  })
}

/** The changes with the old version they take their removed parts from, for showing them in the whole new file.
 * Null when the file is not the one the diff was made from. */
export function markdownReview(diffLines: readonly ParsedLine[], content: string): MarkdownReview | null {
  const versions = fileVersions(diffLines, content)
  if (!versions) return null
  const changes = editedStretches(diffLines, sideLines(diffLines, content)).map((stretch) => ({
    blank: isBlank(stretch), new: lineRange(stretch.new, 'new'), newLine: stretch.newLine, old: lineRange(stretch.old, 'old'), oldLine: stretch.oldLine,
  }))
  return { changes, oldBody: versions.old }
}

/** Whether an edit may be in a table, a fenced block, a list or a paragraph that the diff does not show from its start,
 * so the whole new file is needed to render it; other diffs render without reading the file. */
export function markdownDiffNeedsFile(lines: readonly ParsedLine[], diffLines: readonly ParsedLine[] = lines): boolean {
  const sides = sideLines(diffLines)
  return editedStretches(lines, sides).some((stretch) => (['old', 'new'] as const).some((side) => {
    if (isBlank(stretch)) return false
    const range = lineRange(stretch[side], side)
    if (!range) return false
    const before = linesBefore(sides[side], range.firstLine)
    const part = stretch[side].map((line) => line.text)
    const after = linesAfter(sides[side], range.lastLine)
    // A diff shows fewer unchanged lines after a change only at the end of the file.
    if (after.length >= DIFF_CONTEXT && linesOfParagraph(part[part.length - 1], after) === after.length) return true
    if (range.firstLine - before.length === 1) return false
    if (before.length ? linesOfParagraph(part[0], [...before].reverse(), true) === before.length : isText(part[0]) && !LIST_ITEM.test(part[0])) return true
    const indent = minIndent(part)
    return (isTableRow(part[0]) && tableHeader(part, before).length === 0)
      || [...before, ...part].some((line) => FENCE.test(line))
      || (indent > 0 && !before.some((line) => line.trim() !== '' && indentOf(line) < indent))
  }))
}

interface EditedStretch { hunk: number | undefined; old: ParsedLine[]; new: ParsedLine[]; oldLine: number; newLine: number }
interface SideLines { old: (string | undefined)[]; new: (string | undefined)[] }

const isBlank = (stretch: EditedStretch) => [...stretch.old, ...stretch.new].every((line) => line.text.trim() === '')

/** Divides the edited lines into changes. Unchanged text ends a change; blank lines alone do not, as nothing to read
 * is between its parts, nor does the text between two edits of one paragraph. Each side has those lines between its
 * own, so that it reads as it was written. */
function editedStretches(lines: readonly ParsedLine[], sides: SideLines): EditedStretch[] {
  const code = fencedLines(sides.new)
  const stretches: EditedStretch[] = []
  let stretch: ParsedLine[] = []
  // Unchanged lines after the stretch, which join it if it goes on after them.
  let between: ParsedLine[] = []
  let currentHunk: number | undefined
  // The next line of each version, for a change that leaves one of them without lines.
  let oldNext = 1
  let newNext = 1
  let start = { newLine: 1, oldLine: 1 }
  const flush = () => {
    const old = withoutOuterContext(stretch.filter((line) => line.kind !== 'add'))
    const next = withoutOuterContext(stretch.filter((line) => line.kind !== 'remove'))
    if (old.length || next.length) stretches.push({ hunk: currentHunk, old, new: next, ...start })
    stretch = []
    between = []
  }
  /** Whether `line` goes on with the paragraph the lines so far end in, in either version. */
  const goesOn = (line: ParsedLine) => {
    if (line.newLine !== undefined && code.has(line.newLine)) return false
    const lastOf = (side: ParsedLine[]) => side[side.length - 1] as ParsedLine | undefined
    const ends = between.length ? [lastOf(between)] : [lastOf(stretch.filter((item) => item.kind !== 'add')), lastOf(stretch.filter((item) => item.kind !== 'remove'))]
    return ends.some((end) => end && continuesParagraph(end.text, line.text))
  }

  for (const line of lines) {
    if (currentHunk !== undefined && line.hunk !== currentHunk) flush()
    currentHunk = line.hunk
    // Between hunks both versions go on by the same number of lines.
    const skipped = Math.max(0, line.newLine !== undefined ? line.newLine - newNext : line.oldLine !== undefined ? line.oldLine - oldNext : 0)
    oldNext += skipped
    newNext += skipped
    const betweenText = between.length > 0 && between[0].text.trim() !== ''
    if (line.kind === 'context') {
      const blank = line.text.trim() === ''
      if (stretch.length && (blank ? !betweenText : (betweenText || !between.length) && goesOn(line))) between.push(line)
      else flush()
    } else {
      if (betweenText && !goesOn(line)) flush()
      if (!stretch.length) start = { newLine: newNext, oldLine: oldNext }
      stretch.push(...between, line)
      between = []
    }
    if (line.kind !== 'add') oldNext += 1
    if (line.kind !== 'remove') newNext += 1
  }
  flush()
  return stretches
}

function withoutOuterContext(lines: ParsedLine[]): ParsedLine[] {
  let first = 0
  let end = lines.length
  while (first < end && lines[first].kind === 'context') first += 1
  while (end > first && lines[end - 1].kind === 'context') end -= 1
  return lines.slice(first, end)
}

function lineRange(part: readonly ParsedLine[], side: 'old' | 'new'): { firstLine: number; lastLine: number } | null {
  if (part.length === 0) return null
  const firstLine = side === 'old' ? part[0].oldLine : part[0].newLine
  const lastLine = side === 'old' ? part[part.length - 1].oldLine : part[part.length - 1].newLine
  return firstLine === undefined || lastLine === undefined ? null : { firstLine, lastLine }
}

/** Each side's known lines by number (index = line - 1). The whole file when the new file matches the diff
 * (the old one is rebuilt from it), otherwise only the lines the diff shows. */
function sideLines(diffLines: readonly ParsedLine[], content?: string | null): SideLines {
  const file = typeof content === 'string' ? splitFileLines(content) : null
  if (file && matchesFile(diffLines, file)) {
    const old: string[] = []
    let next = 1
    for (const line of diffLines) {
      if (line.kind === 'remove') {
        while (line.oldLine !== undefined && old.length + 1 < line.oldLine && next <= file.length) old.push(file[next++ - 1])
        old.push(line.text)
      } else if (line.newLine !== undefined) {
        while (next < line.newLine) old.push(file[next++ - 1])
        if (line.kind === 'context') old.push(line.text)
        next = line.newLine + 1
      }
    }
    while (next <= file.length) old.push(file[next++ - 1])
    return { old, new: file }
  }
  const old: (string | undefined)[] = []
  const shown: (string | undefined)[] = []
  for (const line of diffLines) {
    if (line.kind !== 'add' && line.oldLine !== undefined) old[line.oldLine - 1] = line.text
    if (line.kind !== 'remove' && line.newLine !== undefined) shown[line.newLine - 1] = line.text
  }
  return { old, new: shown }
}

/** Both versions of a file as text, from its diff and its new version, or from the diff alone when it holds the `whole`
 * file, as that of a new or a deleted one does. Null while the new version is not read or does not match the diff. */
export function fileVersions(diffLines: readonly ParsedLine[], content: string | null | undefined, whole = false): { old: string; new: string } | null {
  if (!whole && (typeof content !== 'string' || !matchesFile(diffLines, splitFileLines(content)))) return null
  const { old, new: next } = sideLines(diffLines, content)
  return { new: next.join('\n'), old: old.join('\n') }
}

const matchesFile = (diffLines: readonly ParsedLine[], file: readonly string[]) =>
  diffLines.every((line) => line.kind === 'remove' || (line.newLine !== undefined && file[line.newLine - 1] === line.text))

/** The unchanged lines before and after a change that are in the same paragraph as its edited lines. */
function paragraphAround(stretch: EditedStretch, sides: SideLines): { before: number; after: number } {
  let before = 0
  let after = 0
  for (const side of ['old', 'new'] as const) {
    const range = lineRange(stretch[side], side)
    if (!range) continue
    const part = stretch[side].map((line) => line.text)
    const above = linesBefore(sides[side], range.firstLine)
    const open = fenceAfter(above, null)
    if (!open) before = Math.max(before, linesOfParagraph(part[0], above.reverse(), true))
    if (!fenceAfter(part, open)) after = Math.max(after, linesOfParagraph(part[part.length - 1], linesAfter(sides[side], range.lastLine)))
  }
  return { after, before }
}

/** How many of `lines`, going away from `line`, are in its paragraph. */
function linesOfParagraph(line: string, lines: readonly string[], upwards = false): number {
  let count = 0
  let last = line
  while (count < lines.length && (upwards ? continuesParagraph(lines[count], last) : continuesParagraph(last, lines[count]))) {
    last = lines[count]
    count += 1
  }
  return count
}

/** The known lines right after `line`, up to the first unknown one. */
function linesAfter(side: readonly (string | undefined)[], line: number): string[] {
  let end = line
  while (end < side.length && side[end] !== undefined) end += 1
  return side.slice(line, end) as string[]
}

/** The known lines right before `line`, up to the first unknown one. */
function linesBefore(side: readonly (string | undefined)[], line: number): string[] {
  let start = line - 1
  while (start > 0 && side[start - 1] !== undefined) start -= 1
  return side.slice(start, line - 1) as string[]
}

const FENCE = /^(\s*)(`{3,}|~{3,})(.*)$/u
const TABLE_DELIMITER = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/u
const LIST_ITEM = /^\s*([-*+]|\d{1,9}[.)])(\s|$)/u
const QUOTE = /^ {0,3}> ?/u
/** Starts of blocks that are no paragraph: headings, rules, HTML and the addresses of links. */
const OTHER_BLOCK = /^\s*(?:#{1,6}(?:\s|$)|<|\[[^\]]+\]:|(?:[-*_=]\s*){3,}$)/u
/** The unchanged lines Git and GitLab show around a change. */
const DIFF_CONTEXT = 3
const indentOf = (line: string) => /^\s*/u.exec(line)![0].length
const isTableRow = (line: string) => line.trim() !== '' && line.includes('|')
const minIndent = (lines: readonly string[]) => {
  const written = lines.filter((line) => line.trim() !== '')
  return written.length ? Math.min(...written.map(indentOf)) : 0
}

const isText = (line: string): boolean => {
  const text = line.replace(QUOTE, '')
  return text.trim() !== '' && !OTHER_BLOCK.test(text) && !FENCE.test(text) && !isTableRow(text)
}

/** Whether `line` goes on with the paragraph or the text of the list item that `previous` is a line of. */
function continuesParagraph(previous: string, line: string): boolean {
  if (QUOTE.test(line) !== QUOTE.test(previous)) return false
  if (QUOTE.test(line)) return continuesParagraph(previous.replace(QUOTE, ''), line.replace(QUOTE, ''))
  // Text this far in is a block of code, unless it goes on right after the start of a nested list item.
  if (indentOf(line) >= 4 && !LIST_ITEM.test(previous)) return false
  return isText(line) && isText(previous) && !LIST_ITEM.test(line)
}

/** The lines inside fenced code blocks. */
function fencedLines(side: readonly (string | undefined)[]): Set<number> {
  const inside = new Set<number>()
  let open: OpenFence | null = null
  for (let index = 0; index < side.length; index += 1) {
    const line = side[index]
    // Nothing is known about a fence across lines that are not.
    open = line === undefined ? null : fenceAfter([line], open)
    if (open) inside.add(index + 1)
  }
  return inside
}

/** The header (and delimiter) rows an edit starting inside a table needs from before it. */
function tableHeader(part: readonly string[], before: readonly string[]): string[] {
  if (TABLE_DELIMITER.test(part[0])) return before.length && isTableRow(before[before.length - 1]) ? [before[before.length - 1]] : []
  if (part.length > 1 && TABLE_DELIMITER.test(part[1])) return []
  let index = before.length - 1
  while (index > 0 && isTableRow(before[index]) && !TABLE_DELIMITER.test(before[index])) index -= 1
  return index > 0 && TABLE_DELIMITER.test(before[index]) && isTableRow(before[index - 1]) ? [before[index - 1], before[index]] : []
}

interface OpenFence { line: string; indent: number; marker: string }

/** The fence still open after `lines`, starting from `open`. */
function fenceAfter(lines: readonly string[], open: OpenFence | null): OpenFence | null {
  let current = open
  for (const line of lines) {
    const match = FENCE.exec(line)
    if (!match) continue
    const [, indent, marker, rest] = match
    if (!current) {
      if (marker[0] !== '`' || !rest.includes('`')) current = { indent: indent.length, line, marker }
    } else if (marker[0] === current.marker[0] && marker.length >= current.marker.length && rest.trim() === '') {
      current = null
    }
  }
  return current
}

/** Removes up to `count` leading whitespace characters from each line. */
const dedent = (lines: readonly string[], count: number) => lines.map((line) => line.slice(Math.min(count, indentOf(line))))

/** The edited lines with the lines they need from before them to render as the structure they are in. */
function withStructure(part: readonly string[], before: readonly string[]): string {
  const open = fenceAfter(before, null)
  if (open) {
    // Inside a fenced block: reopen it, and close it if it runs past the edit.
    const lines = [open.line, ...part]
    if (fenceAfter(part, open)) lines.push(`${' '.repeat(open.indent)}${open.marker}`)
    return dedent(lines, open.indent).join('\n')
  }
  const lines = [...part]
  const opened = fenceAfter(part, null)
  if (opened) lines.push(`${' '.repeat(opened.indent)}${opened.marker}`)
  // Table rows render as a table only under their header and delimiter rows.
  if (isTableRow(part[0])) lines.unshift(...tableHeader(part, before))
  // Lines indented under a list item are read at the list's own level, not as an indented code block. Those after
  // them that are written further out are already at theirs.
  const lead = lines.findIndex((line) => line.trim() !== '' && indentOf(line) === 0)
  const nested = lead < 0 ? lines : lines.slice(0, lead)
  const indent = minIndent(nested)
  if (indent > 0) {
    const parent = [...before].reverse().find((line) => line.trim() !== '' && indentOf(line) < indent)
    if (parent && LIST_ITEM.test(parent)) return [...dedent(nested, indent), ...lines.slice(nested.length)].join('\n')
  }
  return lines.join('\n')
}
