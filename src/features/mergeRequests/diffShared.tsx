import type { Theme } from '@mui/material/styles'
import { Fragment } from 'react'

import type { SyntaxToken } from '../../lib/syntaxHighlight'
import type { Position } from '../../types/gitlab'
import type { DiffLineCounts, ParsedLine } from './diffParser'
import styles from './diffShared.module.css'

export const FILE_PAGE_SIZE = 1000

/**
 * Added and removed lines; `label` says them in words where nothing around the marks does.
 * The numbers are drawn from `data-count`, so a file row, whose name says them in words, is not given stray digits.
 */
export function LineCounts({ added, className, label, removed, style }: DiffLineCounts & { className?: string; label?: string; style?: React.CSSProperties }) {
  return <span aria-hidden={label ? undefined : true} aria-label={label} className={className ? `${styles.counts} ${className}` : styles.counts} role={label ? 'img' : undefined} style={style}><span className={styles.added} data-count={`+${added}`} /> <span className={styles.removed} data-count={`−${removed}`} /></span>
}

/** Colours for highlight.js token classes, as sx, for DiscussionCode until it moves to the `syntax` class of diffShared.module.css. */
export function syntaxStyles(theme: Theme) {
  const syntax = theme.palette.syntax
  if (!syntax) return {}
  return {
    '& .hljs-keyword, & .hljs-doctag, & .hljs-template-tag, & .hljs-selector-tag': { color: syntax.keyword },
    '& .hljs-string, & .hljs-regexp, & .hljs-char': { color: syntax.string },
    '& .hljs-comment, & .hljs-quote': { color: syntax.comment, fontStyle: 'italic' },
    '& .hljs-number, & .hljs-literal, & .hljs-symbol, & .hljs-bullet, & .hljs-meta, & .hljs-link': { color: syntax.number },
    '& .hljs-title, & .hljs-section': { color: syntax.title },
    '& .hljs-type, & .hljs-built_in': { color: syntax.type },
    '& .hljs-attr, & .hljs-attribute, & .hljs-property, & .hljs-selector-attr, & .hljs-selector-class, & .hljs-selector-id': { color: syntax.attribute },
    '& .hljs-name, & .hljs-tag, & .hljs-selector-pseudo': { color: syntax.tag },
    '& .hljs-variable, & .hljs-template-variable': { color: syntax.variable },
  }
}

/**
 * The first whole-file line or rendered Markdown block on screen below `top`, with where it is.
 * One starting on screen is preferred to a block that starts above it, such as a list around it.
 */
export function firstVisibleFileLine(root: HTMLElement, top: number): { line: number; top: number } | null {
  const bottom = globalThis.innerHeight || 1000
  let partly: { line: number; top: number } | null = null
  for (const node of Array.from(root.querySelectorAll<HTMLElement>('[data-file-line], [data-source-start]'))) {
    const rect = node.getBoundingClientRect()
    const line = Number(node.dataset.fileLine ?? node.dataset.sourceStart)
    if (rect.bottom <= top + 2 || rect.top >= bottom - 2 || !Number.isSafeInteger(line) || line <= 0) continue
    // A row scrolled out of its table is not on screen, wherever its box lies.
    const table = node.closest('[data-table-scroll]')?.getBoundingClientRect()
    if (table && (rect.bottom <= table.top + 2 || rect.top >= table.bottom - 2)) continue
    if (rect.top >= top - 2) return { line, top: rect.top }
    partly ??= { line, top: rect.top }
  }
  return partly
}

export function scrollNearestBy(node: HTMLElement, delta: number) {
  // A row in a table that scrolls by itself comes up under the table's header first; the page then moves by what is left.
  const table = node.closest<HTMLElement>('[data-table-scroll]')
  if (table) {
    const before = node.getBoundingClientRect().top
    table.scrollTop += before - table.getBoundingClientRect().top - (table.querySelector('thead')?.getBoundingClientRect().height ?? 0)
    delta += node.getBoundingClientRect().top - before
  }
  if (!delta) return
  for (let parent = (table ?? node).parentElement; parent; parent = parent.parentElement) {
    const overflow = getComputedStyle(parent).overflowY
    if ((overflow === 'auto' || overflow === 'scroll') && parent.scrollHeight > parent.clientHeight) { parent.scrollTop += delta; return }
  }
  const page = document.scrollingElement ?? document.documentElement
  page.scrollTop += delta
}

export function matchesPosition(line: ParsedLine, position: Position | undefined): boolean {
  if (!position) return false
  const pathMatches = position.newPath === line.newPath || position.oldPath === line.oldPath
  if (!pathMatches) return false
  if (position.newLine !== undefined) return line.newLine === position.newLine
  if (position.oldLine !== undefined) return line.oldLine === position.oldLine
  return false
}

export function positionLineId(position: Pick<Position, 'newPath' | 'oldPath' | 'newLine' | 'oldLine'> | ParsedLine): string {
  return JSON.stringify([position.newPath, position.oldPath, position.oldLine ?? null, position.newLine ?? null])
}

/** Renders highlighted tokens, marking case-insensitive matches of `query` across token boundaries. */
export function renderCode(tokens: SyntaxToken[], query: string): React.ReactNode {
  const text = tokens.map((token) => token.text).join('')
  const matches: Array<[number, number]> = []
  if (query) {
    const normalizedText = text.toLocaleLowerCase()
    const normalizedQuery = query.toLocaleLowerCase()
    let match = normalizedText.indexOf(normalizedQuery)
    while (match >= 0) {
      matches.push([match, match + query.length])
      match = normalizedText.indexOf(normalizedQuery, match + query.length)
    }
  }
  if (matches.length === 0 && tokens.every((token) => !token.className)) return text
  let offset = 0
  return tokens.map((token, tokenIndex) => {
    const end = offset + token.text.length
    const parts: React.ReactNode[] = []
    let cursor = offset
    for (const [matchStart, matchEnd] of matches) {
      if (matchEnd <= cursor || matchStart >= end) continue
      if (matchStart > cursor) parts.push(text.slice(cursor, matchStart))
      const markEnd = Math.min(matchEnd, end)
      parts.push(<mark key={cursor}>{text.slice(Math.max(matchStart, cursor), markEnd)}</mark>)
      cursor = markEnd
    }
    if (cursor < end) parts.push(text.slice(cursor, end))
    offset = end
    return token.className ? <span className={token.className} key={tokenIndex}>{parts}</span> : <Fragment key={tokenIndex}>{parts}</Fragment>
  })
}
