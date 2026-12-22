import { useDeferredValue, useMemo } from 'react'
import type { Diff } from '../../types/gitlab'
import { ignoreWhitespace, parseDiff, splitFileLines, type ParsedLine } from './diffParser'
import { annotateFullFile } from './fullFileAnnotations'

/** A line the search found: a row of a file's diff, or a line of the whole file (`old` for one shown there as removed). */
export interface FindMatch {
  path: string
  side: 'diff' | 'old' | 'new'
  /** The row's index in the file's diff, or the line number on that side. */
  line: number
  /** Where it is in the file, to compare with the line at the top of the view: the row's index, or a line number of the new file. */
  at: number
}

const NO_MATCHES: FindMatch[] = []

export const sameMatch = (a: FindMatch, b: FindMatch) => a.path === b.path && a.side === b.side && a.line === b.line

/** The whole file as it is shown: its lines, with the removed ones above the line they came before. */
export function fileMatches(path: string, content: string, diffLines: readonly ParsedLine[], query: string): FindMatch[] {
  const lines = splitFileLines(content)
  const marks = diffLines.length ? annotateFullFile(diffLines, content) : null
  const matches: FindMatch[] = []
  for (let line = 1; line <= lines.length + 1; line += 1) {
    for (const removed of marks?.consistent ? marks.removedByAnchor.get(line) ?? [] : []) {
      removed.text.split('\n').forEach((text, index) => {
        if (text.toLocaleLowerCase().includes(query)) matches.push({ path, side: 'old', line: removed.oldStart + index, at: line })
      })
    }
    if (line <= lines.length && lines[line - 1].toLocaleLowerCase().includes(query)) matches.push({ path, side: 'new', line, at: line })
  }
  return matches
}

/**
 * The match to show next. `from` is the match shown last; without one, the search starts at the place on screen, so that
 * the reader goes on from what they are looking at rather than from the first file.
 */
export function nextMatch(matches: readonly FindMatch[], direction: -1 | 1, from: FindMatch | null, place: { path: string | null; at: number }, paths: readonly string[]): FindMatch | null {
  if (!matches.length) return null
  const last = from ? matches.findIndex((match) => sameMatch(match, from)) : -1
  if (last >= 0) return matches[(last + direction + matches.length) % matches.length]
  const order = new Map(paths.map((path, index) => [path, index]))
  const file = place.path === null ? 0 : order.get(place.path) ?? 0
  const after = matches.findIndex((match) => {
    const index = order.get(match.path) ?? 0
    return index > file || (index === file && match.at >= place.at)
  })
  if (direction > 0) return matches[Math.max(after, 0)]
  return matches.at((after < 0 ? matches.length : after) - 1)!
}

interface FindSource {
  text: string
  diffs: readonly Diff[]
  whitespaceIgnored: boolean
  /** The lines of the file on screen when they are not in `diffs`: GitLab left its diff out, and it was compared here. */
  compared: { index: number; lines: readonly ParsedLine[] } | null
  /** Set while the whole file is shown: the search then stays in it. */
  file: { path: string; content: string | null | undefined; diffLines: readonly ParsedLine[] } | null
}

/** The lines that hold the text, in the order they are shown. `query` follows typing a step behind, so the field keeps up. */
export function useFindMatches({ text, diffs, whitespaceIgnored, compared, file }: FindSource): { query: string; matches: FindMatch[] } {
  const query = useDeferredValue(text)
  const words = query.trim().toLocaleLowerCase()
  // The diffs are parsed and lowercased only while they are searched, and once per list rather than on every keystroke.
  const inDiffs = Boolean(words) && file === null
  const diffLines = useMemo(() => inDiffs
    ? diffs.map((diff) => {
      const { lines } = parseDiff(diff.diff, diff.oldPath, diff.newPath)
      return (whitespaceIgnored ? ignoreWhitespace(lines).lines : lines).map((line) => line.text.toLocaleLowerCase())
    })
    : [], [diffs, inDiffs, whitespaceIgnored])
  const comparedIndex = compared?.index ?? -1
  const comparedLines = compared?.lines
  const inDiff = useMemo(() => {
    if (!diffLines.length) return NO_MATCHES
    const matches: FindMatch[] = []
    diffLines.forEach((texts, fileIndex) => {
      const path = diffs[fileIndex].newPath || diffs[fileIndex].oldPath
      const shown = fileIndex === comparedIndex && comparedLines ? comparedLines.map((line) => line.text.toLocaleLowerCase()) : texts
      shown.forEach((line, index) => {
        if (line.includes(words)) matches.push({ path, side: 'diff', line: index, at: index })
      })
    })
    return matches
  }, [comparedIndex, comparedLines, diffLines, diffs, words])
  const path = file?.path
  const content = file?.content
  const changed = file?.diffLines
  const inFile = useMemo(() => words && path !== undefined && typeof content === 'string' ? fileMatches(path, content, changed ?? [], words) : NO_MATCHES, [changed, content, path, words])
  return { query, matches: file ? inFile : inDiff }
}

/** The code chosen on screen, to search for: text within one line. */
export function selectedCode(within: HTMLElement | null): string {
  const selection = window.getSelection()
  if (!within || !selection || !within.contains(selection.anchorNode)) return ''
  const text = selection.toString().trim()
  return text.includes('\n') ? '' : text
}
