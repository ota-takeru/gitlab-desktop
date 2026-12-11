import { type RefObject, useState } from 'react'

/*
 * Where a popup sits against its anchor, in Base UI's terms: the overlays pass these to Base UI's positioners.
 */

export type Side = 'top' | 'bottom' | 'left' | 'right'
export type Align = 'start' | 'center' | 'end'

/** A point or box to place a popup against, such as the caret in a text: Base UI's VirtualElement. */
export interface VirtualElement {
  getBoundingClientRect: () => DOMRect
  contextElement?: Element
}

export type Anchor = RefObject<Element | null> | VirtualElement

/**
 * Focus for a popup that opens: the popup itself, as MUI's Modal focused its paper, unless something inside it
 * already took the focus on mounting, such as a field with autoFocus.
 */
export function popupFocus(popup: HTMLElement | null) {
  if (!popup) return true
  return popup.contains(document.activeElement) ? false : popup
}

/**
 * Where the focus goes back to when a popup closes: the element that had it when the popup opened, as MUI's Modal
 * did. Base UI would take the element focused when its focus manager starts, which is already a field inside the
 * popup when that field has autoFocus.
 */
export function useOpener(open: boolean) {
  const [opener, setOpener] = useState<HTMLElement | null>(null)
  const [wasOpen, setWasOpen] = useState(open)
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) setOpener(document.activeElement instanceof HTMLElement ? document.activeElement : null)
  }
  return () => opener?.isConnected ? opener : true
}
