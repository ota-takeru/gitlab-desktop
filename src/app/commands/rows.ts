import { createContext, useContext, useLayoutEffect, useMemo, useRef, type RefObject } from 'react'
import { rovingIndex } from './useRovingList'

export type Row = { button: HTMLButtonElement; item: HTMLLIElement; id?: string; isSelected: () => boolean; open: () => void }
type List = () => Row[]
type Register = (list: List) => () => void
export type ListNavigation = {
  step: (direction: 1 | -1) => boolean
  open: (direction: 1 | -1) => boolean
  focusRow: (id: string) => boolean
}

export function move(rows: Row[], key: string, open = false) {
  const index = rows.findIndex(row => open ? row.isSelected() : row.item.contains(document.activeElement))
  const next = rovingIndex(rows.length, index, key)
  if (next < 0) return false
  if (open) {
    if (index !== next) rows[next].open()
  } else focusRow(rows[next])
  return true
}

function focusRow(row: Row | undefined) {
  row?.button.focus()
  row?.button.scrollIntoView?.({ block: 'nearest' })
  return !!row
}

export const ListOwner = createContext(true)
export const Lists = createContext<Register | null>(null)
export const ListRowsProvider = Lists.Provider
export const Rows = createContext<Set<Row> | null>(null)

export function useWorkspaceLists() {
  return useMemo(() => {
    const lists = new Set<List>()
    const items = () => Array.from(lists).flatMap(list => list())
    const register: Register = list => {
      lists.add(list)
      return () => { lists.delete(list) }
    }
    const navigation: ListNavigation = {
      step: direction => move(items(), direction > 0 ? 'j' : 'k'),
      open: direction => move(items(), direction > 0 ? 'j' : 'k', true),
      focusRow: id => focusRow(items().find(row => row.id === id)),
    }
    return { navigation, register }
  }, [])
}

export function useRovingRow(item: RefObject<HTMLLIElement | null>, button: RefObject<HTMLButtonElement | null>, open: () => void, disabled = false, selected = false, id?: string) {
  const rows = useContext(Rows)
  const latest = useRef({ open, selected })
  useLayoutEffect(() => { latest.current = { open, selected } })
  useLayoutEffect(() => {
    if (!rows || !item.current || !button.current || disabled) return
    const row = {
      item: item.current, button: button.current, id,
      isSelected: () => latest.current.selected,
      open: () => latest.current.open(),
    }
    rows.add(row)
    return () => { rows.delete(row) }
  }, [button, disabled, id, item, rows])
}
