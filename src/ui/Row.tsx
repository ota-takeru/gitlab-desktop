import { createElement, forwardRef, type HTMLAttributes, type ReactNode } from 'react'

import styles from './Row.module.css'

type RowProps = HTMLAttributes<HTMLElement> & {
  /** 'center' (the default) for one-line items, 'top' beside content that wraps (with Media around the mark), 'stretch' for cells that fill the row. */
  align?: 'center' | 'top' | 'stretch'
  /** The element the row is: a div unless it is a form, a list item, a landmark or inline. */
  as?: 'div' | 'form' | 'li' | 'nav' | 'section' | 'span'
  /** The space between items, in px. */
  gap?: 2 | 4 | 8 | 12 | 16
}

const alignClass = { center: undefined, stretch: styles.stretch, top: styles.top } as const

/** A row of items, aligned by the shared rule: centred unless told otherwise. */
export const Row = forwardRef<HTMLElement, RowProps>(function Row({ align = 'center', as = 'div', className, gap, ...props }, ref) {
  const classes = [styles.row, alignClass[align], gap && styles[`gap${gap}`], className].filter(Boolean).join(' ')
  return createElement(as, { ...props, className: classes, ref })
})

/** The outer controls align with the edge of the bar. */
export const Bar = forwardRef<HTMLElement, RowProps & { start?: ReactNode; end?: ReactNode }>(function Bar({ start, end, children, className, ...props }, ref) {
  const both = (start === undefined) === (end === undefined)
  const edges = both ? `${styles.start} ${styles.end}` : start === undefined ? styles.end : styles.start
  return <Row {...props} ref={ref} className={[edges, className].filter(Boolean).join(' ')}>
    {start}{children}{start !== undefined && end !== undefined ? <span className={styles.trailing}>{end}</span> : end}
  </Row>
})

/** Centre a mark on the first line of adjacent text or a control row. */
export const Media = forwardRef<HTMLElement, RowProps & { line: 'body' | 'itemTitle' | 'lead' | 'meta' | 'sectionHeading' | 6 }>(function Media({ line, className, ...props }, ref) {
  return <Row {...props} ref={ref} className={[styles.media, line === 6 ? styles.controlLine : styles[line], className].filter(Boolean).join(' ')} />
})
