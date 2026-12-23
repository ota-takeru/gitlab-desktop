import { startTransition, useLayoutEffect, useState, type ComponentProps } from 'react'

import type { ParsedLine } from './diffParser'
import styles from './CodeGrid.module.css'

const layouts = {
  unified: styles.diffRow,
  split: styles.splitRow,
  file: styles.fileLine,
  excerpt: styles.excerpt,
  source: styles.source,
}

export function CodeGrid({ layout, className, ...props }: ComponentProps<'div'> & { layout: keyof typeof layouts }) {
  return <div {...props} className={className ? `${layouts[layout]} ${className}` : layouts[layout]} data-diff-row={layout === 'unified' || layout === 'split' ? layout : undefined} />
}

// Subgrid cannot size a column from lines absent from the DOM.
export function gridWidths(rows: { left?: ParsedLine; right?: ParsedLine }[], split: boolean, wrap: boolean, blame: boolean): Record<`--${string}`, string> | undefined {
  if (wrap) return undefined
  const left = longestLine(rows.map(row => row.left))
  return split ? {
    '--left-width': `${left + 3}ch`,
    '--right-width': `${longestLine(rows.map(row => row.right)) + 3}ch`,
  } : {
    '--row-width': `max(100%, calc(${left + 2}ch + var(--size-column-line-pair) + 66px${blame ? ' + var(--size-column-blame)' : ''}))`,
  }
}

/** Room for the name of a line ending after the code, with the space before it. */
const ENDING_COLUMNS = { crlf: 6, none: 32 }

function longestLine(lines: Array<ParsedLine | undefined>): number {
  let longest = 0
  for (const line of lines) if (line) longest = Math.max(longest, textColumns(line.text, 2) + (line.ending ? ENDING_COLUMNS[line.ending] : 0))
  return longest
}

function textColumns(text: string, wideColumns: number): number {
  let width = 0
  for (const char of text) width += char === '\t' ? 8 : WIDE_CHARACTER.test(char) ? wideColumns : 1
  return width
}

/** East Asian wide characters, which take about 1.7 columns of the monospace code font. */
const WIDE_CHARACTER = /[\u1100-\u115F\u2E80-\uA4CF\uAC00-\uD7A3\uF900-\uFAFF\uFE30-\uFE4F\uFF00-\uFF60\uFFE0-\uFFE6]/u

/** Lines `text` wraps into in a code cell `columns` characters wide, after `lead` columns before it; one while the width is unknown. */
export function wrappedLines(text: string, columns: number, lead = 0): number {
  if (columns <= 0) return 1
  return Math.max(1, Math.ceil((lead + textColumns(text, 1.7)) / columns))
}

/** Columns measured last per layout, so a newly opened file estimates its rows from the start. */
const measuredColumns = new Map<string, number>()

/**
 * How many characters fit on a line of the code cells matching `selector` inside `ref`, measured once rows are
 * laid out and again when the view is resized; 0 until known.
 */
/** The width of one character of each code font measured, by its font properties. */
const characterWidths = new Map<string, number>()

export function useCodeColumns(ref: React.RefObject<HTMLDivElement | null>, selector: string, layoutKey: string): number {
  const [columns, setColumns] = useState(() => measuredColumns.get(layoutKey) ?? 0)
  useLayoutEffect(() => {
    const root = ref.current
    if (!root) return
    const measure = () => {
      const cell = root.querySelector<HTMLElement>(selector)
      if (!cell) return
      // The probe takes the code font from the view around it. Adding it lays the rows out again, so it is
      // measured once per font, not each time the view shows again or changes size.
      const font = getComputedStyle(root)
      const fontKey = `${font.fontStyle} ${font.fontWeight} ${font.fontSize} ${font.fontFamily} ${font.letterSpacing}`
      let characterWidth = characterWidths.get(fontKey)
      if (characterWidth === undefined) {
        const probe = document.createElement('span')
        probe.style.cssText = 'position:absolute;visibility:hidden;white-space:pre'
        probe.textContent = '0'.repeat(100)
        root.appendChild(probe)
        characterWidth = probe.getBoundingClientRect().width / 100
        probe.remove()
        if (characterWidth > 0) characterWidths.set(fontKey, characterWidth)
      }
      const style = getComputedStyle(cell)
      const width = cell.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)
      if (!(characterWidth > 0) || !(width > 0)) return
      const next = Math.max(1, Math.floor(width / characterWidth))
      measuredColumns.set(layoutKey, next)
      startTransition(() => setColumns(next))
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(root)
    return () => observer.disconnect()
  }, [layoutKey, ref, selector])
  return columns
}
