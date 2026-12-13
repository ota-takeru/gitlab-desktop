import { createContext, useContext, useEffect, useLayoutEffect, useRef, type RefObject } from 'react'
import { useScreenActive } from '../../components/screenActive'

/** Uses the key and returns true, or returns false to leave it to the layers below. */
export type KeyHandler = (event: KeyboardEvent) => boolean

export interface KeyLayerEntry { depth: number; order: number; handle: RefObject<KeyHandler> }

/** The layer around a component (see KeyMap): its height, and where a layer inside it is added. */
export interface KeyLayers { depth: number; add: (entry: Omit<KeyLayerEntry, 'order'>) => () => void }

export const KeyLayersContext = createContext<KeyLayers | null>(null)

/** Latest handler, read when a key arrives, so a layer is not added again on every render. */
export function useLatestKeyHandler(onKey: KeyHandler) {
  const handle = useRef(onKey)
  useLayoutEffect(() => { handle.current = onKey })
  return handle
}

export function useLayerEntry(parent: KeyLayers | null, depth: number, onKey: KeyHandler) {
  const handle = useLatestKeyHandler(onKey)
  // KeepAlive can keep two screens mounted during a change, including the one underneath.
  const active = useScreenActive()
  const add = active ? parent?.add : undefined
  useEffect(() => add?.({ depth, handle }), [add, depth, handle])
}

/** A layer with no layers inside it, for a component whose keys come before those around it (see KeyMap). */
export function useKeyLayer(onKey: KeyHandler) {
  const parent = useContext(KeyLayersContext)
  useLayerEntry(parent, (parent?.depth ?? 0) + 1, onKey)
}

/** A plain key: no Ctrl, Cmd, Alt or Shift. */
export function isPlainKey(event: KeyboardEvent): boolean {
  return !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey
}
