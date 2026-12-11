import { Menu as BaseMenu } from '@base-ui/react/menu'
import {
  createContext, type CSSProperties, type MouseEvent, type ReactElement, type ReactNode, type RefObject, useContext, useEffect, useRef,
} from 'react'

import { frame, panelFrame } from './lines'
import styles from './Menu.module.css'
import { type Align, type Anchor, type Side } from './overlayPlace'

/*
 * A menu of actions, opened by its trigger or by its caller (docs/base-ui-target-api.md, Menu): Base UI's Menu.
 */

interface MenuState {
  modal: boolean
  /** Why the menu last closed, in Base UI's terms, such as 'escape-key' or 'item-press'. */
  closeReason: RefObject<string | undefined>
  /** What had the focus when the menu opened, such as its trigger. */
  opener: RefObject<HTMLElement | null>
}

const MenuContext = createContext<MenuState>({ closeReason: { current: undefined }, modal: true, opener: { current: null } })

export interface MenuProps {
  /** Without it the menu opens and closes by its trigger. */
  open?: boolean
  onOpenChange?: (open: boolean) => void
  /** Called once the popup has finished opening or closing. */
  onOpenChangeComplete?: (open: boolean) => void
  /**
   * `false` leaves the rest of the page usable while the menu is open, for a menu opened from a text field that
   * keeps the focus. The menu then closes when the focus leaves it, or on a press outside it.
   */
  modal?: boolean
  children: ReactNode
}

export function Menu({ open, onOpenChange, onOpenChangeComplete, modal = true, children }: MenuProps) {
  const closeReason = useRef<string | undefined>(undefined)
  const opener = useRef<HTMLElement | null>(null)
  return (
    <MenuContext value={{ closeReason, modal, opener }}>
      <BaseMenu.Root
        modal={modal}
        onOpenChange={(next, details) => {
          if (!next) closeReason.current = details.reason
          else opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
          onOpenChange?.(next)
        }}
        onOpenChangeComplete={onOpenChangeComplete}
        open={open}
      >
        {children}
      </BaseMenu.Root>
    </MenuContext>
  )
}

/** Renders its child as the menu's trigger. The child must take a ref and onClick, and render a button. */
export function MenuTrigger({ children }: { children: ReactElement }) {
  return <BaseMenu.Trigger render={children} />
}

export interface MenuPopupProps {
  /** What the popup is placed against, when it is not the trigger. */
  anchor?: Anchor | null
  /** Below the anchor by default. */
  side?: Side
  align?: Align
  /** The distance from the anchor in px, along `side`. */
  sideOffset?: number
  /** In px. */
  maxHeight?: number
  /** As wide as the anchor, following it when it is resized. */
  width?: 'anchor'
  /** The menu's name, when it has no trigger to name it. */
  label?: string
  /** The menu's id, for a caller that points at it with aria-controls itself. */
  id?: string
  /** Moves the focus to the first item on open. A menu opened by its trigger does so on the keyboard already. */
  initialFocus?: boolean
  /** Where the focus goes when Escape closes the menu, when it has no trigger to return to. */
  finalFocus?: RefObject<HTMLElement | null>
  /** A small heading above the items, outside the list. Only for a menu with `modal={false}`. */
  heading?: ReactNode
  /** For layout only: the popup's width. */
  className?: string
  children: ReactNode
}

export function MenuPopup({ anchor, side = 'bottom', align = 'start', sideOffset, maxHeight, width, label, id, initialFocus, finalFocus, heading, className, children }: MenuPopupProps) {
  const { closeReason, modal, opener } = useContext(MenuContext)
  const popupRef = useRef<HTMLDivElement>(null)
  // A menu that leaves the page usable sits 4 px off its anchor, as the list under a field did.
  const offset = sideOffset ?? (modal ? 0 : 4)
  const names = [styles.popup, modal ? `${styles.modal} ${frame()}` : `${styles.passive} ${panelFrame()}`, width === 'anchor' && styles.anchorWidth, className]
  // Base UI's Menu takes the focus on open. A menu opened from a field leaves it in the field, unless the keyboard
  // opened it, which moves the focus to the first item. The prop is Base UI's own, though not in its types.
  const firstItem = () => popupRef.current?.querySelector<HTMLElement>('[role="menuitem"]:not([data-disabled])')
  const focus = modal ? null : { initialFocus: initialFocus ? () => firstItem() ?? true : false }
  // The keyboard may ask for the items while the menu is already open from a click, which left the focus in the field.
  useEffect(() => { if (!modal && initialFocus) firstItem()?.focus() }, [initialFocus, modal])
  // A menu that leaves the page usable is a list on a panel, with room for a heading above the list.
  const items = modal ? children : <BaseMenu.List aria-label={label} className={styles.list} {...(id ? { id } : null)}>{children}</BaseMenu.List>
  return (
    <BaseMenu.Portal>
      <BaseMenu.Positioner
        align={align}
        anchor={anchor ?? undefined}
        className={styles.positioner}
        // MUI's Menu kept 16 px from the window's edges.
        collisionPadding={16}
        side={side}
        sideOffset={offset}
      >
        <BaseMenu.Popup
          className={names.filter(Boolean).join(' ')}
          // Tells the app's own Escape handlers that a modal popup is open and closes first.
          data-modal-overlay={modal ? '' : undefined}
          finalFocus={() => {
            // A menu opened from a field gives the focus back only on Escape.
            if (finalFocus) return closeReason.current === 'escape-key' ? finalFocus.current : false
            if (closeReason.current !== 'item-press') return true
            // A chosen item may open something that takes the focus once the menu is gone, such as a dialog with a
            // field; the menu has gone at once when there is no animation. The opener takes the focus back only if
            // nothing else took it.
            const back = opener.current
            requestAnimationFrame(() => {
              if (back?.isConnected && (document.activeElement === null || document.activeElement === document.body)) back.focus()
            })
            return false
          }}
          ref={popupRef}
          style={maxHeight === undefined ? undefined : { '--menu-max-height': `${maxHeight}px` } as CSSProperties}
          // A prop given as undefined would replace Base UI's own id, so the name and id are left out unless given.
          {...(modal ? { 'aria-label': label, ...(id ? { id } : null) } : null)}
          {...focus}
        >
          {heading ? <div className={styles.heading}>{heading}</div> : null}
          {items}
        </BaseMenu.Popup>
      </BaseMenu.Positioner>
    </BaseMenu.Portal>
  )
}

export interface MenuItemProps {
  onClick?: (event: MouseEvent<HTMLElement>) => void
  disabled?: boolean
  /** `false` keeps the menu open after the item is chosen. */
  closeOnClick?: boolean
  /** Marks the item that is the current choice. */
  selected?: boolean
  /** An item that destroys or closes something, in the error colour. */
  danger?: boolean
  lang?: string
  children: ReactNode
}

export function MenuItem({ onClick, disabled, closeOnClick = true, selected, danger, lang, children }: MenuItemProps) {
  return (
    <BaseMenu.Item
      className={danger ? `${styles.item} ${styles.danger}` : styles.item}
      closeOnClick={closeOnClick}
      data-selected={selected ? '' : undefined}
      disabled={disabled}
      lang={lang}
      onClick={onClick}
    >
      {children}
    </BaseMenu.Item>
  )
}
