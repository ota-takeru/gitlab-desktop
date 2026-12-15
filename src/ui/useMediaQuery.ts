import { useSyncExternalStore } from 'react'

/**
 * Whether a CSS media query matches, updated when it starts or stops matching. Without a media query API
 * (the tests' DOM) it does not match. It replaces MUI's useMediaQuery, and reads the query on the first
 * render instead of after it.
 */
export function useMediaQuery(query: string): boolean {
  const subscribe = (onChange: () => void) => {
    const list = globalThis.matchMedia?.(query)
    if (!list) return () => undefined
    list.addEventListener?.('change', onChange)
    return () => list.removeEventListener?.('change', onChange)
  }
  const matches = () => globalThis.matchMedia?.(query).matches === true
  return useSyncExternalStore(subscribe, matches, matches)
}
