import { Popover as BasePopover } from '@base-ui/react/popover'
import { createContext, type ReactNode, useContext, useLayoutEffect, useRef, useState } from 'react'

import { type Align, type Anchor, popupFocus, type Side, useOpener } from './overlayPlace'
import styles from './Popover.module.css'

/*
 * A popup that holds content of its own, placed against an anchor (docs/base-ui-target-api.md, Popover): Base UI's
 * Popover.
 */

interface PopoverState {
  /** Tells the Popover that its popup takes no focus, so the page stays usable and only the caller closes it. */
  setPassive: (passive: boolean) => void
  opener: () => HTMLElement | true
}

const PopoverContext = createContext<PopoverState>({ opener: () => true, setPassive: () => undefined })

export interface PopoverProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  children: ReactNode
}

export function Popover({ open, onOpenChange, children }: PopoverProps) {
  const [passive, setPassive] = useState(false)
  const opener = useOpener(open)
  return (
    <PopoverContext value={{ opener, setPassive }}>
      <BasePopover.Root
        modal={!passive}
        // A popup that takes no focus, such as the candidates under the caret, is closed by its caller alone.
        onOpenChange={(next) => { if (!passive) onOpenChange(next) }}
        open={open}
      >
        {children}
      </BasePopover.Root>
    </PopoverContext>
  )
}

export interface PopoverPopupProps {
  /** What the popup is placed against: an element, its ref, or a box such as the caret's. */
  anchor: Anchor | null
  side?: Side
  align?: Align
  /** The distance from the anchor in px, along `side`. */
  sideOffset?: number
  /**
   * `false` leaves the focus where it is, and the rest of the page usable, as for candidates listed under the
   * caret while typing. Otherwise the popup takes the focus, and Escape or a press outside closes it.
   */
  initialFocus?: false
  /** `false` leaves the focus where the content put it when the popup closes, instead of on the anchor. */
  finalFocus?: false
  /** The popup's name. With it the popup is a dialog. */
  label?: string
  /** For layout only: the popup's size, inner spacing and how it lays out its content. */
  className?: string
  children: ReactNode
}

export function PopoverPopup({ anchor, side = 'bottom', align = 'start', sideOffset = 0, initialFocus, finalFocus, label, className, children }: PopoverPopupProps) {
  const { opener, setPassive } = useContext(PopoverContext)
  const passive = initialFocus === false
  useLayoutEffect(() => setPassive(passive), [passive, setPassive])
  const popupRef = useRef<HTMLDivElement>(null)
  return (
    <BasePopover.Portal>
      <BasePopover.Positioner
        align={align}
        anchor={anchor}
        className={styles.positioner}
        // MUI's Popover kept 16 px from the window's edges.
        collisionPadding={16}
        side={side}
        sideOffset={sideOffset}
      >
        <BasePopover.Popup
          aria-label={label}
          // A popup that takes no focus is a bare box, as MUI's Popper was: its content draws its own surface.
          className={[!passive && styles.popup, className].filter(Boolean).join(' ') || undefined}
          // Tells the app's own Escape handlers that a modal popup is open and closes first.
          data-modal-overlay={passive ? undefined : ''}
          finalFocus={passive ? false : finalFocus ?? opener}
          initialFocus={passive ? false : () => popupFocus(popupRef.current)}
          ref={popupRef}
          // Without a name the popup is a plain box, not a dialog.
          role={label === undefined ? undefined : 'dialog'}
        >
          {children}
          {/* Base UI keeps the focus inside a modal popover only when it has a close part. The Escape key closes it. */}
          {passive ? null : <BasePopover.Close hidden nativeButton={false} render={<span />} />}
        </BasePopover.Popup>
      </BasePopover.Positioner>
    </BasePopover.Portal>
  )
}
