import { Menu as BaseMenu } from '@base-ui/react/menu'
import { createContext, type ReactElement, type ReactNode, type RefObject, useContext, useRef } from 'react'

import CheckRoundedIcon from './icons/CheckRounded'
import { frame } from './lines'
import styles from './Menu.module.css'
import optionStyles from './Option.module.css'
import { type Align, type Anchor, registerMenuOpener, type Side } from './overlayPlace'
import { dotPath, ringPath } from './radioPaths'
import { Divider } from './Surface'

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
          else opener.current = details.trigger instanceof HTMLElement ? details.trigger : document.activeElement instanceof HTMLElement ? document.activeElement : null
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
  /** The menu's name, when it has no trigger to name it. */
  label?: string
  /** For layout only, such as the popup's width and maximum height. */
  className?: string
  children: ReactNode
}

export function MenuPopup({ anchor, side = 'bottom', align = 'start', sideOffset = 0, label, className, children }: MenuPopupProps) {
  const finalFocus = useFinalFocus()
  const { opener } = useContext(MenuContext)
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
          ref={element => registerMenuOpener(element, opener)}
          aria-label={label}
          className={[styles.popup, frame(), className].filter(Boolean).join(' ')}
          finalFocus={finalFocus}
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
  /** Marks the item that is the current choice. */
  selected?: boolean
  /** An item that destroys or closes something, in the error colour. */
  tone?: 'danger'
  /** The key that does the same outside the menu, shown at the end of the row. */
  shortcut?: string
  lang?: string
  children: ReactNode
}

export function MenuItem({ onClick, disabled, selected, tone, shortcut, lang, children }: MenuItemProps) {
  return (
    <BaseMenu.Item
      aria-keyshortcuts={shortcut}
      className={optionStyles.menu}
      data-tone={tone}
      data-selected={selected ? '' : undefined}
      disabled={disabled}
      lang={lang}
      onClick={onClick}
    >
      {children}
      {shortcut ? <span aria-hidden className={styles.shortcut}>{shortcut}</span> : null}
    </BaseMenu.Item>
  )
}

export interface MenuCheckboxItemProps {
  checked: boolean
  onCheckedChange: (checked: boolean) => void
  /** Off by default, so that several settings can be changed in one go. On for an item that also moves the reader on. */
  closeOnClick?: boolean
  disabled?: boolean
  children: ReactNode
}

/** A setting that is on or off, with a check mark while it is on. */
export function MenuCheckboxItem({ checked, onCheckedChange, closeOnClick = false, disabled, children }: MenuCheckboxItemProps) {
  return (
    <BaseMenu.CheckboxItem checked={checked} className={optionStyles.menu} closeOnClick={closeOnClick} disabled={disabled} onCheckedChange={next => onCheckedChange(next)}>
      <span aria-hidden className={styles.mark}><CheckRoundedIcon className={styles.on} /></span>
      {children}
    </BaseMenu.CheckboxItem>
  )
}

export interface MenuRadioGroupProps<T extends string> {
  /** The group's visible heading, which also names it. */
  label: string
  value: T
  onValueChange: (value: T) => void
  disabled?: boolean
  children: ReactNode
}

/** Choices of which exactly one is current. Choosing one leaves the menu open. */
export function MenuRadioGroup<T extends string>({ label, value, onValueChange, disabled, children }: MenuRadioGroupProps<T>) {
  return (
    <BaseMenu.RadioGroup disabled={disabled} onValueChange={next => onValueChange(next as T)} value={value}>
      <BaseMenu.GroupLabel className={styles.groupLabel}>{label}</BaseMenu.GroupLabel>
      {children}
    </BaseMenu.RadioGroup>
  )
}

export function MenuRadioItem({ value, children }: { value: string; children: ReactNode }) {
  return (
    <BaseMenu.RadioItem className={optionStyles.menu} closeOnClick={false} value={value}>
      <span aria-hidden className={styles.mark}>
        <svg className={styles.glyph} focusable="false" viewBox="0 0 24 24"><path d={ringPath} /><path className={styles.on} d={dotPath} /></svg>
      </span>
      {children}
    </BaseMenu.RadioItem>
  )
}

/** A line between groups of items. */
export function MenuSeparator() {
  return <Divider className={styles.separator} />
}
