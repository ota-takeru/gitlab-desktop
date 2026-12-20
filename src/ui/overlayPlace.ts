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

// A dialog can open from a menu item in the same commit that removes the menu.
// Resolve the item to the trigger before React commits the dialog's autofocus.
const menuOpeners = new WeakMap<HTMLElement, RefObject<HTMLElement | null>>()

export function registerMenuOpener(popup: HTMLElement | null, opener: RefObject<HTMLElement | null>) {
  if (!popup) return
  menuOpeners.set(popup, opener)
  return () => { menuOpeners.delete(popup) }
}

function activeOpener() {
  const active = document.activeElement
  if (!(active instanceof HTMLElement)) return null
  for (let node: HTMLElement | null = active; node; node = node.parentElement) {
    const menu = menuOpeners.get(node)
    if (menu) return menu.current
  }
  return active === document.body ? null : active
}

export function useOpener(open: boolean, fallback?: RefObject<HTMLElement | null>) {
  const [opener, setOpener] = useState(() => open ? activeOpener() : null)
  const [wasOpen, setWasOpen] = useState(open)
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) setOpener(activeOpener())
  }
  return () => opener?.isConnected ? opener : fallback?.current ?? true
}
