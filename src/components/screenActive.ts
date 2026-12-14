import { createContext, useContext, type RefObject } from 'react'

/** Provided by KeepAlive for each screen; a test may provide it around content of its own. */
export const ScreenActiveContext = createContext(true)

/** Key handlers check the screen at dispatch, without rendering the whole MR when it fades out. */
export const ScreenActiveRefContext = createContext<RefObject<boolean> | null>(null)

/**
 * Whether the screen of the nearest KeepAlive is the one on view. A screen left for another stays under it,
 * still drawn, while the new one fades in; this is false for it then.
 */
export function useScreenActive(): boolean {
  return useContext(ScreenActiveContext)
}
