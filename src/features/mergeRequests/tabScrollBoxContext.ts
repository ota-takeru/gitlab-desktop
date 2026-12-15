import { createContext, use, useState, type RefObject } from 'react'
import { scrollContainerOf } from '../shared/scrolling'

/** The box the MR tab around it scrolls in (TabScrollBox). */
export const TabScrollBoxContext = createContext<RefObject<HTMLDivElement | null> | null>(null)

/** The box `node` scrolls in: its tab's box in an MR, elsewhere (the UI catalog) the nearest box around it that scrolls. */
export function useScrollBox(node: RefObject<HTMLElement | null>): () => HTMLElement | null {
  const box = use(TabScrollBoxContext)
  // The same function for the component's life, so effects that take it do not run again: the box is a ref, read when called.
  const [scrollBox] = useState(() => () => box?.current ?? scrollContainerOf(node.current))
  return scrollBox
}
