import { useEffect, useEffectEvent } from 'react'
import { flushSync } from 'react-dom'
import { keepInPlace } from '../../ui/scrollController'
import type { Scope } from './useCommands'

/** On an element whose clicks act on the window, not on the page, and so close nothing in it. */
export const windowControls = { 'data-window-controls': '' }

/** The clicks of the window's own buttons, and of a handle that a column is resized by. */
const NEVER = '[data-window-controls], [role="separator"]'

/** How far the pointer may slip during a click, in px. */
const SLIP = 4

/**
 * Runs `onClick` for a click in the app outside `scope`. The click still does what it was made for. These are not such
 * a click: one in a dialog, menu or notice, which are drawn outside `area`, one on the window's own buttons, text
 * dragged over to copy it, a press that began inside, such as text selected in a field past its end, a press that ends
 * an IME conversion, and the second click of a double click. `except` selects more elements whose clicks do not count.
 */
export function useOutsideClick(scope: Scope, area: Scope, onClick: () => void, enabled: boolean, except?: string) {
  const run = useEffectEvent(onClick)
  useEffect(() => {
    if (!enabled || !scope) return
    const outside = (target: EventTarget | null) => target instanceof Element && scope.current !== null && !scope.current.contains(target)
      && (!area?.current || area.current.contains(target)) && !target.closest(except ? `${NEVER}, ${except}` : NEVER)
    let composing = false
    const compositionStart = () => { composing = true }
    const compositionEnd = () => { composing = false }
    let press: { x: number; y: number } | null = null
    const down = (event: PointerEvent) => { press = !composing && outside(event.target) ? { x: event.clientX, y: event.clientY } : null }
    // Closing on the press would move the page under the pointer, and the click could miss what was pressed.
    const click = (event: MouseEvent) => {
      const start = press
      press = null
      // The first click of a double click has closed the edit, or has opened it.
      if (!start || event.detail > 1 || !outside(event.target)) return
      const dragged = Math.hypot(event.clientX - start.x, event.clientY - start.y) > SLIP
      if (dragged && globalThis.getSelection()?.isCollapsed === false) return
      // Closed at once, so that what was clicked stays under the pointer for its own handlers and for a second click.
      keepInPlace(event.target as Element, () => flushSync(run))
    }
    // Before the click's own handlers, which may take this screen away.
    window.addEventListener('pointerdown', down, true)
    window.addEventListener('click', click, true)
    window.addEventListener('compositionstart', compositionStart, true)
    window.addEventListener('compositionend', compositionEnd, true)
    return () => {
      window.removeEventListener('pointerdown', down, true)
      window.removeEventListener('click', click, true)
      window.removeEventListener('compositionstart', compositionStart, true)
      window.removeEventListener('compositionend', compositionEnd, true)
    }
  }, [area, enabled, except, scope])
}
