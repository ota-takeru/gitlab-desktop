import { isTauri } from '@tauri-apps/api/core'
import { setWindowZoom } from '../../lib/appWindow'
import { createPreference } from './store'

const LEVELS = [50, 67, 75, 80, 90, 100, 110, 125, 150, 175, 200]
/** Wheel distance of one step, in pixels at 100%. A wheel notch is about 100; a touchpad pinch sends many small ones. */
const STEP = 50

export const zoomPreference = createPreference('zoom', raw => LEVELS.find(level => level === Number(raw)), 100, { scope: 'device' })

/**
 * Ctrl + the wheel zooms the whole window, and Ctrl+0 returns it to 100%. The choice is kept on this device.
 * Not an entry of src/app/commands, because it also works while typing and inside dialogs. A browser has its own zoom.
 */
export function installZoom(): () => void {
  if (!isTauri()) return () => undefined
  const apply = () => void setWindowZoom(zoomPreference.get() / 100).catch(() => undefined)
  let distance = 0
  const onWheel = (event: WheelEvent) => {
    if (!event.ctrlKey) return
    // The wheel zooms and nothing else: no list or row under the pointer scrolls or takes it for a scroll.
    event.preventDefault()
    event.stopImmediatePropagation()
    const current = zoomPreference.get()
    // The webview divides the distance by the zoom.
    const delta = event.deltaY * current / 100
    distance = Math.sign(delta) === Math.sign(distance) ? distance + delta : delta
    if (Math.abs(distance) < STEP) return
    const next = LEVELS[LEVELS.indexOf(current) - Math.sign(distance)]
    distance = 0
    if (next !== undefined) zoomPreference.set(next)
  }
  const onKeyDown = (event: KeyboardEvent) => {
    if (!event.ctrlKey || event.altKey || event.shiftKey || event.metaKey || event.isComposing || event.key !== '0') return
    event.preventDefault()
    zoomPreference.set(100)
  }
  const unsubscribe = zoomPreference.subscribe(apply)
  window.addEventListener('wheel', onWheel, { capture: true, passive: false })
  window.addEventListener('keydown', onKeyDown)
  if (zoomPreference.get() !== 100) apply()
  return () => {
    unsubscribe()
    window.removeEventListener('wheel', onWheel, true)
    window.removeEventListener('keydown', onKeyDown)
  }
}
