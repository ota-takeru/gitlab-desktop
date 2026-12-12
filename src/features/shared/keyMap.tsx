import { useContext, useEffect, useMemo, useRef, type ReactNode, type RefObject } from 'react'
import { isEditableTarget } from '../../lib/eventTargets'
import { KeyLayersContext, useLatestKeyHandler, useLayerEntry, type KeyHandler, type KeyLayerEntry, type KeyLayers } from './keyLayers'

/**
 * The keys that work wherever the focus is in the workspace, as layers: ClientApp's keys at the bottom, and each
 * screen, tab or panel that adds keys a layer above the one around it. A key goes to the top layer first, and down
 * only while no layer has used it, so an MR's maximized diff takes Esc before the app's Esc returns to the list.
 *
 * What has the focus comes before every layer: its own onKeyDown runs first, and a key it used (preventDefault, as
 * Base UI's popups do when Esc closes them) reaches no layer. Keys typed in a popup (menus, dialogs, popovers are
 * drawn outside the workspace) belong to it and reach no layer either, so nothing moves under an open dialog.
 */

/** The bottom layer, with the one keydown listener; `scope` is the workspace, outside which keys belong to popups. */
export function KeyMap({ children, onKey, scope }: { children: ReactNode; onKey: KeyHandler; scope: RefObject<HTMLElement | null> }) {
  const handle = useLatestKeyHandler(onKey)
  const entries = useRef<KeyLayerEntry[]>([])
  const lastOrder = useRef(0)
  const layers = useMemo<KeyLayers>(() => ({
    depth: 0,
    add: (added) => {
      lastOrder.current += 1
      const entry = { ...added, order: lastOrder.current }
      entries.current = [...entries.current, entry]
      return () => { entries.current = entries.current.filter((other) => other !== entry) }
    },
  }), [])
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing) return
      const target = event.target
      if (target instanceof Node && target !== document.body && !scope.current?.contains(target)) return
      // Text input keeps its own keys; Esc there is left to each layer, as a field may not use it.
      if (event.key !== 'Escape' && isEditableTarget(target)) return
      // Higher first; of two layers at one height, the one added last.
      const ordered = [...entries.current].sort((a, b) => b.depth - a.depth || b.order - a.order)
      for (const entry of ordered) {
        if (entry.handle.current(event)) { event.preventDefault(); return }
      }
      if (handle.current(event)) event.preventDefault()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [handle, scope])
  return <KeyLayersContext value={layers}>{children}</KeyLayersContext>
}

/** A layer whose keys come before those of the layers around it and after those of the layers inside it. */
export function KeyLayer({ children, onKey }: { children: ReactNode; onKey: KeyHandler }) {
  const parent = useContext(KeyLayersContext)
  const depth = (parent?.depth ?? 0) + 1
  useLayerEntry(parent, depth, onKey)
  const add = parent?.add
  const value = useMemo(() => add ? { add, depth } : null, [add, depth])
  return <KeyLayersContext value={value}>{children}</KeyLayersContext>
}
