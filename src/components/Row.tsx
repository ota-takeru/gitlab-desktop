import { createElement, forwardRef, type ForwardedRef, type HTMLAttributes } from 'react'

import { edgeRow } from '../ui/rows'
import styles from './Row.module.css'

type RowProps = HTMLAttributes<HTMLElement> & {
  /** 'center' (the default) for one-line items, 'top' beside content that wraps (with firstLine around the mark), 'stretch' for cells that fill the row. */
  align?: 'center' | 'top' | 'stretch'
  /** The element the row is: a div unless it is a form, a list item, a landmark or inline. */
  as?: 'div' | 'form' | 'li' | 'nav' | 'section' | 'span'
  /** The space between items, in px. */
  gap?: 2 | 4 | 8 | 12 | 16
}

const alignClass = { center: undefined, stretch: styles.stretch, top: styles.top } as const

function renderRow({ align = 'center', as = 'div', className, gap, ...props }: RowProps, ref: ForwardedRef<HTMLElement>, edge: boolean) {
  const classes = [styles.row, alignClass[align], gap ? styles[`gap${gap}`] : undefined, edge ? edgeRow : undefined, className].filter(Boolean).join(' ')
  return createElement(as, { ...props, className: classes, ref })
}

/** A row of items, aligned by the shared rule (components/rows): centred unless told otherwise. */
export const Row = forwardRef<HTMLElement, RowProps>(function Row(props, ref) {
  return renderRow(props, ref, false)
})

/** A row at the edge of a pane, card or bar (a header, a toolbar): its first and last frameless controls meet the edge line (ui/rows edgeRow). */
export const Bar = forwardRef<HTMLElement, RowProps>(function Bar(props, ref) {
  return renderRow(props, ref, true)
})
