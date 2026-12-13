import { createContext, useCallback, useContext, useMemo, useRef } from 'react'
import { focusListRow, listRows, moveListRowFocus, rowHolding, steppedRow } from './listRowFocus'
import { useScreenActive } from './screenActive'

/** What the app's J/K and its return from an MR do with the rows of the lists on view in the list pane. */
export interface ListNavigation {
  /** Moves the focus one row on from the row that has it, or to the first or last; false with no rows. */
  step: (direction: 1 | -1) => boolean
  /** Opens the row one on from the selected row, as a click on it does; false with no rows. */
  open: (direction: 1 | -1) => boolean
  /** Gives the focus to the row of this MR; false when no list on view has it. */
  focusRow: (mrId: string) => boolean
}

type RegisterList = (list: HTMLElement) => () => void

const ListRowsContext = createContext<RegisterList | null>(null)

/** Provides `register` to the lists of the list pane. */
export const ListRowsProvider = ListRowsContext.Provider

/**
 * The lists on view, and what J/K do with their rows. A list adds itself through its ref, which a screen KeepAlive
 * hides lets go of until it shows again, so a hidden screen's rows are never stepped through.
 */
export function useListNavigation(): { navigation: ListNavigation; register: RegisterList } {
  const lists = useRef(new Set<HTMLElement>())
  return useMemo(() => {
    const rows = () => listRows(lists.current)
    const register: RegisterList = (list) => {
      lists.current.add(list)
      return () => { lists.current.delete(list) }
    }
    const navigation: ListNavigation = {
      step: (direction) => {
        const shown = rows()
        if (!shown.length) return false
        const current = rowHolding(shown, document.activeElement)
        const next = steppedRow(shown.length, current, direction)
        if (next !== current) focusListRow(shown[next])
        return true
      },
      open: (direction) => {
        const shown = rows()
        if (!shown.length) return false
        const current = shown.findIndex((row) => row.dataset.selected === 'true')
        const next = steppedRow(shown.length, current, direction)
        if (next !== current) shown[next].click()
        return true
      },
      focusRow: (mrId) => {
        const row = rows().find((candidate) => candidate.dataset.mrId === mrId)
        focusListRow(row)
        return Boolean(row)
      },
    }
    return { navigation, register }
  }, [])
}

/**
 * A list of rows: ↑/↓, j/k, Home and End move between them while the focus is in it, and in the list pane the
 * app's J/K and its return from an MR reach them too. Spread on the element that contains the rows.
 */
export function useListRows<T extends HTMLElement>(): { onKeyDown: typeof moveListRowFocus; ref: (list: T | null) => (() => void) | undefined } {
  const register = useContext(ListRowsContext)
  const active = useScreenActive()
  const ref = useCallback((list: T | null) => active && list && register ? register(list) : undefined, [active, register])
  return { onKeyDown: moveListRowFocus, ref }
}
