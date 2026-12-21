import { createContext, useContext, type RefObject } from 'react'

/** Provided by ScreenStack for each screen; a test may provide it around content of its own. */
export const ScreenActiveContext = createContext(true)

// The incoming screen needs data before it becomes interactive. The outgoing
// screen can already give up its reads while its last frame is still visible.
export const ScreenReadsContext = createContext(true)
export function useScreenReads() { return useContext(ScreenReadsContext) }

/** Key handlers check the screen at dispatch, without rendering the whole MR when it fades out. */
export const ScreenActiveRefContext = createContext<RefObject<boolean> | null>(null)

/**
 * Whether the screen of the nearest ScreenStack is the one on view. A screen left for another stays under it,
 * still drawn, while the new one fades in; this is false for it then.
 */
export function useScreenActive(): boolean {
  return useContext(ScreenActiveContext)
}

/** Holds the screen out of sight until the returned release is called. */
export type HoldScreen = () => () => void

/** Set inside a screen waiting to show (see Preparation); null elsewhere. */
export const ScreenReadinessContext = createContext<HoldScreen | null>(null)
export function useScreenReady() { return useContext(ScreenReadinessContext) }
