import { createContext, useContext, type RefObject } from 'react'

export const ScrollContext = createContext<RefObject<HTMLDivElement | null> | null>(null)

/** Read current in an event handler or effect after the area has mounted. */
export function useScrollElement() {
  return useContext(ScrollContext)
}
