import { createContext } from 'react'

import type { LineRange } from './lineHistory'

export type Side = 'old' | 'new'

/** The lines whose origin is shown. */
export interface OriginMark { side: Side; range: LineRange }

/** The line to show the origin of. */
export interface OriginPick {
  side: Side
  line: number
  /** Lines named together by what was pressed, followed as they are. */
  range?: LineRange
  /** Gets the keyboard back when the origin closes. */
  opener: HTMLElement
  byKeyboard: boolean
}

/** The sides whose lines have a history to read: a change can come without the version before it. */
export type OriginSides = 'both' | 'new'

/** Set around code whose lines can show their origin, with the lines that show it now. */
export const LineOriginContext = createContext<{ marked: OriginMark | null; sides: OriginSides } | null>(null)

export const canShowOrigin = (sides: OriginSides | undefined, side: Side) => sides === 'both' || sides === side

/**
 * Names the line whose origin an element shows: a button when it is pressed, and a row or a cell when its line number
 * is, or B with the keyboard in it. `LineOriginLayout` listens for them all, so a row needs no handler of its own: a
 * page holds many rows.
 */
export function originTarget(side: Side, line: number, end = line) {
  return { 'data-origin': side, 'data-origin-end': end === line ? undefined : end, 'data-origin-line': line }
}

/** What shows the origin of a line when pressed: its number, or a button that names the line itself. */
export const ORIGIN_PRESS = '[data-diff-number]:not(:empty), [data-line-number], button[data-origin]'

/** The line an element with `originTarget` names. */
export function readOriginTarget(element: HTMLElement): Pick<OriginPick, 'side' | 'line' | 'range'> {
  const { origin, originEnd, originLine } = element.dataset
  const line = Number(originLine)
  return { line, range: originEnd ? { end: Number(originEnd), start: line } : undefined, side: origin as Side }
}
