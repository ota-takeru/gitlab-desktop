import MuiPopover from '@mui/material/Popover'
import Popper, { type PopperProps } from '@mui/material/Popper'
import { createContext, type ReactNode, type Ref, useContext, useEffect, useRef } from 'react'

import { type Align, type Anchor, anchorElement, origins, type Side, sideMargin } from './overlayPlace'

/*
 * A popup that holds content of its own, placed against an anchor (docs/base-ui-target-api.md, Popover). For now
 * it is MUI's Popover inside, or MUI's Popper for a popup that takes no focus (D4 of docs/base-ui-migration.md):
 * s2-overlays-calls changes the call sites, s2-overlays-internals the inside.
 */

interface PopoverState {
  open: boolean
  setOpen: (open: boolean) => void
}

const PopoverContext = createContext<PopoverState>({ open: false, setOpen: () => undefined })

export interface PopoverProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  children: ReactNode
}

export function Popover({ open, onOpenChange, children }: PopoverProps) {
  return <PopoverContext.Provider value={{ open, setOpen: onOpenChange }}>{children}</PopoverContext.Provider>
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

type PopperInstance = PopperProps['popperRef'] extends Ref<infer Instance> | undefined ? Instance : never

export function PopoverPopup({ anchor, side = 'bottom', align = 'start', sideOffset, initialFocus, finalFocus, label, className, children }: PopoverPopupProps) {
  const { open, setOpen } = useContext(PopoverContext)
  const popperRef = useRef<PopperInstance | null>(null)
  // A box such as the caret moves with the content, so the popup is placed again whenever it renders.
  useEffect(() => { popperRef.current?.update() })
  const anchorEl = anchorElement(anchor)
  const role = label === undefined ? undefined : 'dialog'
  if (initialFocus === false) {
    const placement = align === 'center' ? side : `${side}-${align}` as const
    // Popper takes a virtual element as it is; only Popover needs it dressed as an element.
    return (
      <Popper anchorEl={anchor && !('current' in anchor) && !(anchor instanceof Element) ? anchor : anchorEl} aria-label={label} className={className} modifiers={sideOffset ? [{ name: 'offset', options: { offset: [0, sideOffset] } }] : undefined} open={open} placement={placement} popperRef={popperRef} role={role} sx={{ zIndex: 'modal' }}>
        {children}
      </Popper>
    )
  }
  return (
    <MuiPopover
      anchorEl={anchorEl}
      disableRestoreFocus={finalFocus === false}
      onClose={() => setOpen(false)}
      open={open && anchorEl !== null}
      slotProps={{ paper: { 'aria-label': label, className, role, sx: sideOffset ? sideMargin(side, sideOffset) : undefined } }}
      {...origins(side, align)}
    >
      {children}
    </MuiPopover>
  )
}
