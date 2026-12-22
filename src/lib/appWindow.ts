import { isTauri } from '@tauri-apps/api/core'
import { getCurrentWebview } from '@tauri-apps/api/webview'
import { getCurrentWindow } from '@tauri-apps/api/window'

/*
 * The window's own buttons, which the app draws in place of the system title bar (decorations are off in
 * tauri.conf.json). Closing goes through the close request, so the close protection (windowSafety) still asks about
 * unsent text.
 */

export function minimizeWindow(): Promise<void> {
  return getCurrentWindow().minimize()
}

export function toggleMaximizeWindow(): Promise<void> {
  return getCurrentWindow().toggleMaximize()
}

export function closeWindow(): Promise<void> {
  return getCurrentWindow().close()
}

/** Scales everything the window shows; 1 is 100%. */
export function setWindowZoom(factor: number): Promise<void> {
  return getCurrentWebview().setZoom(factor)
}

/** Calls back with whether the window is maximized, now and on every resize; returns the unsubscribe. */
export function watchMaximized(onChange: (maximized: boolean) => void): () => void {
  if (!isTauri()) return () => undefined
  const window = getCurrentWindow()
  let active = true
  const report = () => void window.isMaximized().then((maximized) => { if (active) onChange(maximized) })
  report()
  const unlisten = window.onResized(report)
  return () => {
    active = false
    void unlisten.then((stop) => stop())
  }
}
