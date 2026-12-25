import { useEffect, useEffectEvent } from 'react'
import type { Scope } from './useCommands'

/** On an element whose clicks act on the window, not on the page, and so close nothing in it. */
export const windowControls = { 'data-window-controls': '' }

/** How far the pointer may slip during a click, in px. */
const SLIP = 4

/**
 * Runs `onClick` for a click in the app outside `scope`. The click still does what it was made for. These are not such
 * a click: one in a dialog, menu or notice, which are drawn outside `area`, one on the window's own buttons, text
 * dragged over to copy it, and a press that began inside, such as text selected in a field past its end.
 */
export function useOutsideClick(scope: Scope, area: Scope, onClick: () => void, enabled: boolean) {
  const run = useEffectEvent(onClick)
  useEffect(() => {
    if (!enabled || !scope) return
    const outside = (target: EventTarget | null) => target instanceof Element && scope.current !== null && !scope.current.contains(target)
      && (!area?.current || area.current.contains(target)) && !target.closest('[data-window-controls]')
    let press: { x: number; y: number } | null = null
    const down = (event: PointerEvent) => { press = outside(event.target) ? { x: event.clientX, y: event.clientY } : null }
    // Closing on the press would move the page under the pointer, and the click could miss what was pressed.
    const click = (event: MouseEvent) => {
      const start = press
      press = null
      if (!start || !outside(event.target)) return
      const dragged = Math.hypot(event.clientX - start.x, event.clientY - start.y) > SLIP
      if (dragged && globalThis.getSelection()?.isCollapsed === false) return
      run()
    }
    // Before the click's own handlers, which may take this screen away.
    window.addEventListener('pointerdown', down, true)
    window.addEventListener('click', click, true)
    return () => {
      window.removeEventListener('pointerdown', down, true)
      window.removeEventListener('click', click, true)
    }
  }, [area, enabled, scope])
}
