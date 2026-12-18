import { useCallback } from 'react'

/** A model index is used even for an item that has not mounted yet. */
export function rovingIndex(length: number, active: number, key: string, wrap = false) {
  if (!length) return -1
  if (key === 'Home') return 0
  if (key === 'End') return length - 1
  const direction = key === 'ArrowDown' || key === 'j' ? 1 : key === 'ArrowUp' || key === 'k' ? -1 : 0
  if (!direction) return -1
  if (active < 0) return direction > 0 ? 0 : length - 1
  const next = active + direction
  return wrap ? (next + length) % length : Math.max(0, Math.min(next, length - 1))
}

export function useRovingList(items: readonly unknown[], activeId: number) {
  return useCallback((key: string, wrap = false) => rovingIndex(items.length, activeId, key, wrap), [items.length, activeId])
}
