import { isComposing } from '../lib/eventTargets'
import { Popover as BasePopover } from '@base-ui/react/popover'
import { createContext, type ReactElement, type ReactNode, type Ref, useContext, useRef } from 'react'

import { useT } from '../i18n/useT'
import { type Align, type Anchor, popupFocus, type Side, useOpener } from './overlayPlace'
import styles from './Popover.module.css'

/*
 * A popup that holds content of its own, opened by its trigger (docs/base-ui-target-api.md, Popover): Base UI's
 * Popover. It is either a dialog-like popup, which takes the focus and keeps it until it closes, or, with
 * `modal={false}`, a box placed against an anchor that takes no focus and leaves the page usable.
 */

interface PopoverState {
  modal: boolean
  returnFocus: boolean
  opener: () => HTMLElement | true
}

const PopoverContext = createContext<PopoverState>({ modal: true, opener: () => true, returnFocus: true })

export interface PopoverProps {
  /** Without it the popover opens and closes by its trigger. */
  open?: boolean
  onOpenChange?: (open: boolean) => void
  /**
   * `true` by default: the popup takes the focus and keeps it inside, the rest of the page waits, and Escape or a
   * press outside closes it. `false` leaves the focus where it is and the page usable, as for the candidates listed
   * under the caret while typing; only the caller closes the popup then, through `open`.
   */
  modal?: boolean
  /** `false` leaves the focus where the content put it when the popup closes, instead of on the trigger. */
  returnFocus?: boolean
  children: ReactNode
}

export function Popover({ open, onOpenChange, modal = true, returnFocus = true, children }: PopoverProps) {
  const opener = useOpener(open ?? false)
  return (
    <PopoverContext value={{ modal, opener, returnFocus }}>
      <BasePopover.Root
        modal={modal}
        // A popup that takes no focus, such as the candidates under the caret, is closed by its caller alone.
        onOpenChange={(next, details) => {
          if (details.event instanceof KeyboardEvent && isComposing(details.event)) { details.cancel(); return }
          if (modal || details.reason === 'escape-key') onOpenChange?.(next)
        }}
        open={open}
      >
        {children}
      </BasePopover.Root>
    </PopoverContext>
  )
}

/**
 * Renders its child as the popover's trigger: the popup is placed against it, the child tells that it opens a dialog
 * and whether it is open, and the focus comes back to it. The child must take a ref and onClick, and render a button.
 */
export function PopoverTrigger({ ref, children }: { ref?: Ref<HTMLButtonElement>; children: ReactElement }) {
  return <BasePopover.Trigger ref={ref} render={children} />
}

export interface PopoverPopupProps {
  /**
   * What the popup is placed against when it is not the trigger: a box such as the caret's, or an element the
   * popover is opened for without a trigger of its own.
   */
  anchor?: Anchor | null
  side?: Side
  align?: Align
  /** The distance from the anchor in px, along `side`. */
  sideOffset?: number
  /** The dialog's name. Omit it for nonmodal popups such as a list of suggestions. */
  label?: string
  /** For layout only: the popup's size, inner spacing and how it lays out its content. */
  className?: string
  children: ReactNode
}

export function PopoverPopup({ anchor, side = 'bottom', align = 'start', sideOffset = 0, label, className, children }: PopoverPopupProps) {
  const t = useT()
  const { modal, opener, returnFocus } = useContext(PopoverContext)
  const popupRef = useRef<HTMLDivElement>(null)
  // Base UI gives the focus back to the trigger. A popover opened for an element, without a trigger, gives it back to
  // the element that had it when the popover opened: Base UI would take a field inside the popup that took the focus
  // on mounting. A box such as the caret's only places the popup, which a trigger may still have opened.
  const openedFor = anchor instanceof Element || (anchor != null && 'current' in anchor)
  const finalFocus = !modal || !returnFocus ? false : openedFor ? opener : true
  return (
    <BasePopover.Portal>
      <BasePopover.Positioner
        align={align}
        anchor={anchor ?? undefined}
        className={styles.positioner}
        // MUI's Popover kept 16 px from the window's edges.
        collisionPadding={16}
        side={side}
        sideOffset={sideOffset}
      >
        <BasePopover.Popup
          aria-label={label}
          // A popup that takes no focus is a bare box, as MUI's Popper was: its content draws its own surface.
          className={[modal && styles.popup, className].filter(Boolean).join(' ') || undefined}
          finalFocus={finalFocus}
          initialFocus={modal ? () => popupFocus(popupRef.current) : false}
          ref={popupRef}
          role={modal ? 'dialog' : undefined}
        >
          {children}
          {/*
            Base UI keeps the focus inside a modal popover only when it has a close part, which also lets a touch
            screen reader leave the popup. It is out of sight and out of the Tab order: on a keyboard, Escape closes.
          */}
          {modal ? <BasePopover.Close aria-label={t('common.ui.close')} className={styles.close} tabIndex={-1} /> : null}
        </BasePopover.Popup>
      </BasePopover.Positioner>
    </BasePopover.Portal>
  )
}
