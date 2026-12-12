import { Menu as BaseMenu } from '@base-ui/react/menu'
import { createContext, type CSSProperties, type ReactElement, type ReactNode, type RefObject, useContext, useRef } from 'react'

import { frame } from './lines'
import styles from './Menu.module.css'
import { type Align, type Anchor, type Side } from './overlayPlace'

/*
 * A menu of actions, opened by its trigger (docs/base-ui-target-api.md, Menu): Base UI's Menu. It takes the focus,
 * and gives it back to its trigger as it closes, unless a chosen item moved it on, such as to a dialog it opened.
 */

interface MenuState {
  /** Why the menu last closed, in Base UI's terms, such as 'escape-key' or 'item-press'. */
  closeReason: RefObject<string | undefined>
  /** What had the focus when the menu opened, such as its trigger. */
  opener: RefObject<HTMLElement | null>
}

const MenuContext = createContext<MenuState>({ closeReason: { current: undefined }, opener: { current: null } })

export interface MenuProps {
  /** Without it the menu opens and closes by its trigger. */
  open?: boolean
  onOpenChange?: (open: boolean) => void
  /** Called once the popup has finished opening or closing. */
  onOpenChangeComplete?: (open: boolean) => void
  children: ReactNode
}

export function Menu({ open, onOpenChange, onOpenChangeComplete, children }: MenuProps) {
  const closeReason = useRef<string | undefined>(undefined)
  const opener = useRef<HTMLElement | null>(null)
  return (
    <MenuContext value={{ closeReason, opener }}>
      <BaseMenu.Root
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

/**
 * Where the focus goes as the menu closes: back to what had it when the menu opened, as Base UI does. After a chosen
 * item, only if nothing took the focus by the next frame. Base UI reads where the focus is as the popup unmounts; with
 * no exit animation that is before a dialog the item opened has focused its field, so Base UI would take the focus
 * from that field.
 */
function useFinalFocus() {
  const { closeReason, opener } = useContext(MenuContext)
  return (): boolean => {
    if (closeReason.current !== 'item-press') return true
    const back = opener.current
    requestAnimationFrame(() => {
      if (back?.isConnected && (document.activeElement === null || document.activeElement === document.body)) back.focus()
    })
    return false
  }
}

/** Renders its child as the menu's trigger. The child must take a ref and onClick, and render a button. */
export function MenuTrigger({ children }: { children: ReactElement }) {
  return <BaseMenu.Trigger render={children} />
}

export interface MenuPopupProps {
  /**
   * What the popup is placed against when the menu has no trigger of its own: an element it is opened for, such as
   * the tag of a condition. The focus then goes back to what had it when the menu opened.
   */
  anchor?: Anchor | null
  /** Below the anchor by default. */
  side?: Side
  align?: Align
  /** The distance from the anchor in px, along `side`. */
  sideOffset?: number
  /** In px. */
  maxHeight?: number
  /** The menu's name, when it has no trigger to name it. */
  label?: string
  /** For layout only: the popup's width. */
  className?: string
  children: ReactNode
}

export function MenuPopup({ anchor, side = 'bottom', align = 'start', sideOffset = 0, maxHeight, label, className, children }: MenuPopupProps) {
  const finalFocus = useFinalFocus()
  return (
    <BaseMenu.Portal>
      <BaseMenu.Positioner
        align={align}
        anchor={anchor ?? undefined}
        className={styles.positioner}
        // MUI's Menu kept 16 px from the window's edges.
        collisionPadding={16}
        side={side}
        sideOffset={sideOffset}
      >
        <BaseMenu.Popup
          aria-label={label}
          className={[styles.popup, frame(), className].filter(Boolean).join(' ')}
          // Tells the app's own Escape handlers that a modal popup is open and closes first.
          data-modal-overlay=""
          finalFocus={finalFocus}
          style={maxHeight === undefined ? undefined : { '--menu-max-height': `${maxHeight}px` } as CSSProperties}
        >
          {children}
        </BaseMenu.Popup>
      </BaseMenu.Positioner>
    </BaseMenu.Portal>
  )
}

export interface MenuItemProps {
  onClick?: () => void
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
