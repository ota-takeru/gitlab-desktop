import { createPreference } from '../app/preferences/store'
import { useSyncExternalStore } from 'react'

export type ColorMode = 'light' | 'dark'
/** 'system' follows the OS appearance, also when it changes while the app is open. */
export type ColorPreference = ColorMode | 'system'

const lightQuery = '(prefers-color-scheme: light)'

export const colorPreference = createPreference<ColorPreference>('color-mode', value => value === 'light' || value === 'dark' ? value : 'system', 'system', { scope: 'device' })
export const readColorPreference = colorPreference.get
export const saveColorPreference = colorPreference.set

/** Without a media query API the app stays dark, as before. */
export function systemColorMode(): ColorMode {
  return globalThis.matchMedia?.(lightQuery).matches ? 'light' : 'dark'
}

export function resolveColorMode(preference: ColorPreference): ColorMode {
  return preference === 'system' ? systemColorMode() : preference
}

function subscribeToSystemColorMode(onChange: () => void): () => void {
  const query = globalThis.matchMedia?.(lightQuery)
  if (!query) return () => undefined
  query.addEventListener?.('change', onChange)
  return () => query.removeEventListener?.('change', onChange)
}

/** The OS appearance, updated live when the user switches it. */
export function useSystemColorMode(): ColorMode {
  return useSyncExternalStore(subscribeToSystemColorMode, systemColorMode, systemColorMode)
}
