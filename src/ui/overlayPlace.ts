import type { PopoverOrigin } from '@mui/material/Popover'
import type { RefObject } from 'react'

/*
 * Where a popup sits against its anchor, in Base UI's terms, for the overlays that have MUI inside for now
 * (D4 of docs/base-ui-migration.md). s2-overlays-internals passes `side` and `align` to Base UI instead.
 */

export type Side = 'top' | 'bottom' | 'left' | 'right'
export type Align = 'start' | 'center' | 'end'

/** A point or box to place a popup against, such as the caret in a text: Base UI's VirtualElement. */
export interface VirtualElement {
  getBoundingClientRect: () => DOMRect
  contextElement?: Element
}

export type Anchor = RefObject<Element | null> | VirtualElement

const ACROSS = { center: 'center', end: 'right', start: 'left' } as const
const ALONG = { center: 'center', end: 'bottom', start: 'top' } as const

/** MUI's anchorOrigin and transformOrigin for a popup on `side` of its anchor, aligned to `align`. */
export function origins(side: Side, align: Align): { anchorOrigin: PopoverOrigin; transformOrigin: PopoverOrigin } {
  if (side === 'top' || side === 'bottom') {
    const horizontal = ACROSS[align]
    return {
      anchorOrigin: { horizontal, vertical: side },
      transformOrigin: { horizontal, vertical: side === 'bottom' ? 'top' : 'bottom' },
    }
  }
  const vertical = ALONG[align]
  return {
    anchorOrigin: { horizontal: side, vertical },
    transformOrigin: { horizontal: side === 'right' ? 'left' : 'right', vertical },
  }
}

/** The margin that puts the popup `offset` px away from its anchor, on `side`. */
export function sideMargin(side: Side, offset: number) {
  return { bottom: { mt: `${offset}px` }, left: { mr: `${offset}px` }, right: { ml: `${offset}px` }, top: { mb: `${offset}px` } }[side]
}

type MuiVirtualElement = VirtualElement & { nodeType: 1 }
// One wrapper for each virtual element, so that MUI sees the same anchor on every render.
const wrappers = new WeakMap<VirtualElement, MuiVirtualElement>()

/** The anchor as MUI's anchorEl takes it: an element, or an object that measures a box. */
export function anchorElement(anchor: Anchor | null | undefined): Element | MuiVirtualElement | null {
  if (!anchor) return null
  if ('current' in anchor) return anchor.current
  if (anchor instanceof Element) return anchor
  let wrapper = wrappers.get(anchor)
  if (!wrapper) {
    // MUI checks nodeType to tell a virtual element from a missing one.
    wrapper = { get contextElement() { return anchor.contextElement }, getBoundingClientRect: () => anchor.getBoundingClientRect(), nodeType: 1 }
    wrappers.set(anchor, wrapper)
  }
  return wrapper
}
