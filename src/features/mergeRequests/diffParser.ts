export type ParsedLineKind = 'add' | 'remove' | 'context'

export type DiffParseStatus = 'valid' | 'invalid' | 'truncated'

export interface ParsedLine {
  kind: ParsedLineKind
  newLine?: number
  oldLine?: number
  newPath: string
  oldPath: string
  prefix: '+' | '-' | ' '
  text: string
  /** False when the hunk did not contain enough trusted metadata for a comment. */
  commentable: boolean
  /** Index of the line's hunk in `ParsedDiff.hunks`; multi-line comments stay within one. */
  hunk?: number
  /** The hunk's counters at the line on both sides, as GitLab's line codes count them. */
  oldPosition?: number
  newPosition?: number
  /** A removed and an added line that differ only in whitespace, shown as one unchanged line. */
  whitespaceOnly?: boolean
}

/** A hunk as its `@@ -oldStart,oldCount +newStart,newCount @@` header gives it. */
export interface DiffHunk {
  oldStart: number
  oldCount: number
  newStart: number
  newCount: number
  /** The text after the closing `@@`: the enclosing function or heading, as Git found it. */
  section?: string
}

export interface ParsedDiff {
  lines: ParsedLine[]
  status: DiffParseStatus
  /** A short, non-sensitive explanation suitable for a local UI message. */
  issue?: 'invalid-hunk' | 'truncated-hunk' | 'invalid-line'
  hunks?: DiffHunk[]
}

interface HunkState {
  oldLine: number
  newLine: number
  oldRemaining: number
  newRemaining: number
  lineStart: number
  valid: boolean
  section?: string
}

const HUNK_HEADER = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@(.*)$/u
const NO_NEWLINE_METADATA = /^\\ No newline at end of file$/u

function parseSafeInteger(value: string): number | undefined {
  const parsed = Number(value)
  return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : undefined
}

function parseHunkHeader(raw: string): HunkState | undefined {
  const match = HUNK_HEADER.exec(raw)
  if (!match) return undefined
  const oldLine = parseSafeInteger(match[1])
  const oldCount = parseSafeInteger(match[2] ?? '1')
  const newLine = parseSafeInteger(match[3])
  const newCount = parseSafeInteger(match[4] ?? '1')
  if (oldLine === undefined || oldCount === undefined || newLine === undefined || newCount === undefined) return undefined
  if ((oldCount > 0 && oldLine === 0) || (newCount > 0 && newLine === 0)
    || !Number.isSafeInteger(oldLine + oldCount) || !Number.isSafeInteger(newLine + newCount)) return undefined
  return { oldLine, newLine, oldRemaining: oldCount, newRemaining: newCount, lineStart: 0, valid: true, section: match[5].trim() || undefined }
}

/** What is made of the records of a diff while it is read. */
interface DiffReader {
  hunk: (hunk: HunkState) => void
  line: (prefix: ParsedLine['prefix'], text: string, hunk: HunkState) => void
  /** The hunk's header does not agree with its lines, so none of them can be trusted. */
  reject: (hunk: HunkState) => void
}

/**
 * Reads the unified diff text returned by GitLab, record by record.
 *
 * File headers are only meaningful outside a hunk. Inside a hunk the first
 * character is the record prefix, so lines such as `+++ generated.ts` remain
 * ordinary additions. Counts from every hunk are checked against its lines.
 */
function readDiff(diff: string, reader?: DiffReader): Pick<ParsedDiff, 'status' | 'issue'> {
  let hunk: HunkState | undefined
  let status: DiffParseStatus = 'valid'
  let issue: ParsedDiff['issue']

  const finishHunk = (): void => {
    if (!hunk) return
    if (hunk.oldRemaining !== 0 || hunk.newRemaining !== 0) {
      hunk.valid = false
      if (status !== 'invalid') {
        status = 'truncated'
        issue = 'truncated-hunk'
      }
    }
    if (!hunk.valid) reader?.reject(hunk)
    hunk = undefined
  }

  for (let start = 0; start < diff.length;) {
    const newline = diff.indexOf('\n', start)
    const end = newline < 0 ? diff.length : newline
    const raw = diff.slice(start, end > start && diff[end - 1] === '\r' ? end - 1 : end)
    start = end + 1
    const marked = raw.startsWith('@@')
    const header = marked ? parseHunkHeader(raw) : undefined
    if (header) {
      finishHunk()
      hunk = header
      reader?.hunk(header)
      continue
    }

    if (marked) {
      finishHunk()
      status = 'invalid'
      issue = 'invalid-hunk'
      continue
    }

    if (!hunk) {
      // `---`/`+++`, `diff`, and `index` lines are file headers. They do not
      // create rows until a valid hunk header is encountered.
      continue
    }

    // Git emits this metadata without a line prefix. It describes the
    // previous record and must never consume either side's line count.
    if (NO_NEWLINE_METADATA.test(raw)) continue

    if (raw.startsWith('diff --git ')) {
      finishHunk()
      continue
    }

    const prefix = raw[0]
    if (prefix !== ' ' && prefix !== '+' && prefix !== '-') {
      hunk.valid = false
      status = 'invalid'
      issue = 'invalid-line'
      reader?.reject(hunk)
      // Ignore the rest until the next hunk header. This avoids assigning
      // invented positions to a malformed or prematurely terminated hunk.
      hunk = undefined
      continue
    }

    // Once a side's count reaches zero, another record of it is extra data and
    // must not silently become a commentable line.
    const consumesOld = prefix !== '+'
    const consumesNew = prefix !== '-'
    if ((consumesOld && hunk.oldRemaining === 0) || (consumesNew && hunk.newRemaining === 0)) {
      hunk.valid = false
      status = 'invalid'
      issue = 'invalid-hunk'
      reader?.reject(hunk)
      hunk = undefined
      continue
    }

    reader?.line(prefix, raw.slice(1), hunk)
    if (consumesOld) {
      hunk.oldRemaining -= 1
      hunk.oldLine += 1
    }
    if (consumesNew) {
      hunk.newRemaining -= 1
      hunk.newLine += 1
    }
  }

  finishHunk()
  return { status, issue }
}

/** Whether a diff was read to its end without a fault, as `parseDiff` finds it, without building its rows. */
export function isDiffValid(diff: string): boolean {
  return readDiff(diff).status === 'valid'
}

/** Parse the unified diff text returned by GitLab into rows. Only the lines of a hunk whose counts hold can be commented on. */
export function parseDiff(diff: string, oldPath: string, newPath: string): ParsedDiff {
  const lines: ParsedLine[] = []
  const hunks: DiffHunk[] = []
  const { status, issue } = readDiff(diff, {
    hunk: (hunk) => {
      hunk.lineStart = lines.length
      hunks.push({ newCount: hunk.newRemaining, newStart: hunk.newLine, oldCount: hunk.oldRemaining, oldStart: hunk.oldLine, ...(hunk.section ? { section: hunk.section } : {}) })
    },
    line: (prefix, text, hunk) => {
      const kind: ParsedLineKind = prefix === '+' ? 'add' : prefix === '-' ? 'remove' : 'context'
      lines.push({
        kind,
        newLine: kind === 'remove' ? undefined : hunk.newLine,
        oldLine: kind === 'add' ? undefined : hunk.oldLine,
        newPath,
        oldPath,
        prefix,
        text,
        commentable: true,
        hunk: hunks.length - 1,
        oldPosition: hunk.oldLine,
        newPosition: hunk.newLine,
      })
    },
    reject: (hunk) => {
      for (let index = hunk.lineStart; index < lines.length; index += 1) lines[index].commentable = false
    },
  })
  return { lines, status, issue, hunks }
}

/** Above this many removed × added lines in one block, lines are paired in order instead of by best match. */
const MAX_WHITESPACE_MATCH_CELLS = 250_000

/**
 * Approximates `git diff -w` on GitLab's diff, which has no whitespace option:
 * within each block of removed and added lines, pairs whose text is equal
 * once all whitespace is removed become one unchanged line (with both line
 * numbers and the new text). Other lines keep their order and kind.
 */
export function ignoreWhitespace(lines: ParsedLine[]): { lines: ParsedLine[]; changed: boolean } {
  const result: ParsedLine[] = []
  let changed = false
  let index = 0
  while (index < lines.length) {
    if (lines[index].kind === 'context') { result.push(lines[index]); index += 1; continue }
    const removed: ParsedLine[] = []
    const added: ParsedLine[] = []
    while (index < lines.length && lines[index].kind !== 'context') {
      (lines[index].kind === 'remove' ? removed : added).push(lines[index])
      index += 1
    }
    const pairs = matchWhitespacePairs(removed, added)
    let removedAt = 0
    let addedAt = 0
    for (const [removedIndex, addedIndex] of [...pairs, [removed.length, added.length] as const]) {
      while (removedAt < removedIndex) { result.push(removed[removedAt]); removedAt += 1; changed = true }
      while (addedAt < addedIndex) { result.push(added[addedAt]); addedAt += 1; changed = true }
      if (removedIndex === removed.length) break
      const before = removed[removedIndex]
      const after = added[addedIndex]
      result.push({ ...after, kind: 'context', oldLine: before.oldLine, prefix: ' ', whitespaceOnly: true })
      removedAt += 1
      addedAt += 1
    }
  }
  return { changed, lines: result }
}

function withoutWhitespace(text: string): string {
  return text.replace(/\s+/gu, '')
}

/** Removed/added index pairs that are equal without whitespace, in order (a longest common subsequence). */
function matchWhitespacePairs(removed: ParsedLine[], added: ParsedLine[]): Array<readonly [number, number]> {
  if (!removed.length || !added.length) return []
  const left = removed.map((line) => withoutWhitespace(line.text))
  const right = added.map((line) => withoutWhitespace(line.text))
  if (left.length * right.length > MAX_WHITESPACE_MATCH_CELLS) {
    const pairs: Array<readonly [number, number]> = []
    for (let at = 0; at < Math.min(left.length, right.length); at += 1) if (left[at] === right[at]) pairs.push([at, at])
    return pairs
  }
  const width = right.length + 1
  const lengths = new Uint32Array((left.length + 1) * width)
  for (let row = left.length - 1; row >= 0; row -= 1) {
    for (let column = right.length - 1; column >= 0; column -= 1) {
      lengths[row * width + column] = left[row] === right[column]
        ? lengths[(row + 1) * width + column + 1] + 1
        : Math.max(lengths[(row + 1) * width + column], lengths[row * width + column + 1])
    }
  }
  const pairs: Array<readonly [number, number]> = []
  let row = 0
  let column = 0
  while (row < left.length && column < right.length) {
    if (left[row] === right[column]) { pairs.push([row, column]); row += 1; column += 1 }
    else if (lengths[(row + 1) * width + column] >= lengths[row * width + column + 1]) row += 1
    else column += 1
  }
  return pairs
}

/** Split a text file into logical lines without inventing a row after EOF. */
export function splitFileLines(content: string): string[] {
  const lines = content.split(/\r?\n/u)
  if (lines.at(-1) === '') lines.pop()
  return lines
}

export interface DiffLineCounts {
  added: number
  removed: number
}

/** Line counts compared by value: they are counted again for every file whenever the list changes. */
export function sameLineCounts(left: DiffLineCounts | null | undefined, right: DiffLineCounts | null | undefined): boolean {
  return left === right || (Boolean(left) && Boolean(right) && left!.added === right!.added && left!.removed === right!.removed)
}

/**
 * Added and removed lines of a diff, without building its rows: every file of a
 * merge request is counted when it opens. Only lines inside a hunk are records,
 * so the `---`/`+++` file headers before the first hunk do not count.
 */
export function countDiffLines(diff: string): DiffLineCounts {
  const counts = { added: 0, removed: 0 }
  let inHunk = false
  for (let start = 0; start < diff.length;) {
    const newline = diff.indexOf('\n', start)
    const first = diff[start]
    if (first === '@' && diff.startsWith('@@', start)) inHunk = true
    else if (first === 'd' && diff.startsWith('diff --git ', start)) inHunk = false
    else if (inHunk && first === '+') counts.added += 1
    else if (inHunk && first === '-') counts.removed += 1
    if (newline < 0) break
    start = newline + 1
  }
  return counts
}
