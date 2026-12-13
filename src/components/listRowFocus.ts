import type { KeyboardEvent } from 'react'

import { isEditableTarget } from '../lib/eventTargets'

/** The rows inside these lists, in the order they show. */
export function listRows(lists: Iterable<HTMLElement>): HTMLElement[] {
  return Array.from(lists).flatMap((list) => Array.from(list.querySelectorAll<HTMLElement>('[data-list-row="true"]')))
    .sort((a, b) => a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1)
}

/** The row whose list item holds the element: a row's own actions sit beside it and count as the row. */
export function rowHolding(rows: readonly HTMLElement[], element: Element | null): number {
  return element ? rows.findIndex((row) => (row.closest('li') ?? row).contains(element)) : -1
}

/** The row one step from `current`, held at the ends; from no row, the first going down and the last going up. */
export function steppedRow(count: number, current: number, direction: 1 | -1): number {
  if (current < 0) return direction > 0 ? 0 : count - 1
  return Math.min(count - 1, Math.max(0, current + direction))
}

export function focusListRow(row: HTMLElement | undefined): void {
  row?.focus()
  row?.scrollIntoView?.({ block: 'nearest' })
}

/**
 * Keyboard movement between the rows of a list: ↑/↓ (and j/k) to the
 * neighbouring row, Home/End to the first and last. Put it on the element
 * that contains the rows; typing in a field inside it is left alone.
 */
export function moveListRowFocus(event: KeyboardEvent<HTMLElement>): void {
  if (event.altKey || event.ctrlKey || event.metaKey || isEditableTarget(event.target)) return
  const key = event.key
  if (!['ArrowDown', 'ArrowUp', 'j', 'k', 'Home', 'End'].includes(key)) return
  const rows = listRows([event.currentTarget])
  if (rows.length === 0) return
  event.preventDefault()
  const nextIndex = key === 'Home' ? 0
    : key === 'End' ? rows.length - 1
      : steppedRow(rows.length, rowHolding(rows, document.activeElement), key === 'ArrowDown' || key === 'j' ? 1 : -1)
  focusListRow(rows[nextIndex])
}
