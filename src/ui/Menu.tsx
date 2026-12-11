import MuiMenu from '@mui/material/Menu'
import MuiMenuItem from '@mui/material/MenuItem'
import MenuList from '@mui/material/MenuList'
import Paper from '@mui/material/Paper'
import Popper from '@mui/material/Popper'
import Typography from '@mui/material/Typography'
import {
  Children, cloneElement, createContext, type FocusEvent, isValidElement, type MouseEvent, type ReactElement, type ReactNode, type RefObject,
  useContext, useEffect, useId, useRef, useState,
} from 'react'

import { panelFrame } from './lines'
import { type Align, type Anchor, anchorElement, origins, type Side, sideMargin } from './overlayPlace'

/*
 * A menu of actions, opened by its trigger or by its caller (docs/base-ui-target-api.md, Menu). For now it is
 * MUI's Menu inside, or MUI's Popper with a MenuList for a menu that is not modal (D4 of
 * docs/base-ui-migration.md): s2-overlays-calls changes the call sites, s2-overlays-internals the inside.
 */

interface MenuState {
  open: boolean
  setOpen: (open: boolean) => void
  complete: (open: boolean) => void
  modal: boolean
  popupId: string
  trigger: HTMLElement | null
  setTrigger: (element: HTMLElement | null) => void
}

const MenuContext = createContext<MenuState | null>(null)

function useMenu(part: string) {
  const menu = useContext(MenuContext)
  if (!menu) throw new Error(`${part} must be inside a Menu`)
  return menu
}

export interface MenuProps {
  /** Without it the menu opens and closes by its trigger. */
  open?: boolean
  onOpenChange?: (open: boolean) => void
  /** Called once the popup has finished opening or closing. */
  onOpenChangeComplete?: (open: boolean) => void
  /**
   * `false` leaves the rest of the page usable while the menu is open, for a menu opened from a text field that
   * keeps the focus. The menu then closes when the focus leaves it and the anchor.
   */
  modal?: boolean
  children: ReactNode
}

export function Menu({ open, onOpenChange, onOpenChangeComplete, modal = true, children }: MenuProps) {
  const [ownOpen, setOwnOpen] = useState(false)
  const [trigger, setTrigger] = useState<HTMLElement | null>(null)
  const popupId = useId()
  const setOpen = (next: boolean) => {
    if (open === undefined) setOwnOpen(next)
    onOpenChange?.(next)
  }
  const complete = (next: boolean) => onOpenChangeComplete?.(next)
  return <MenuContext.Provider value={{ complete, modal, open: open ?? ownOpen, popupId, setOpen, setTrigger, trigger }}>{children}</MenuContext.Provider>
}

/** Renders its child as the menu's trigger. The child must take a ref and onClick; a ref of its own is replaced. */
export function MenuTrigger({ children }: { children: ReactElement<{ onClick?: (event: MouseEvent<HTMLElement>) => void }> }) {
  const { open, popupId, setOpen, setTrigger } = useMenu('MenuTrigger')
  return cloneElement(children, {
    'aria-controls': open ? popupId : undefined,
    'aria-expanded': open ? 'true' : undefined,
    'aria-haspopup': 'menu',
    onClick: (event: MouseEvent<HTMLElement>) => {
      children.props.onClick?.(event)
      setOpen(!open)
    },
    ref: setTrigger,
  } as object)
}

export interface MenuPopupProps {
  /** What the popup is placed against, when it is not the trigger. */
  anchor?: Anchor | null
  /** Without it the popup covers its trigger, as MUI's Menu does; s2-overlays-internals gives it Base UI's default. */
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
  /** The popup's id, for a caller that points at it with aria-controls itself. */
  id?: string
  /** Moves the focus to the first item on open. A menu opened by its trigger does so already. */
  initialFocus?: boolean
  /** Where the focus goes when Escape closes the menu, when it has no trigger to return to. */
  finalFocus?: RefObject<HTMLElement | null>
  /** For layout only: the popup's width. */
  className?: string
  children: ReactNode
}

export function MenuPopup({ anchor, side, align = 'start', sideOffset, maxHeight, width, label, id, initialFocus, finalFocus, className, children }: MenuPopupProps) {
  const { complete, modal, open, popupId: ownId, setOpen, trigger } = useMenu('MenuPopup')
  const popupId = id ?? ownId
  const anchorEl = anchor === undefined ? trigger : anchorElement(anchor)
  const anchorWidth = useAnchorWidth(width === 'anchor' && open && anchorEl instanceof HTMLElement ? anchorEl : null)
  const popupRef = useRef<HTMLDivElement>(null)
  if (!modal) {
    const placement = side === undefined ? 'bottom-start' : align === 'center' ? side : `${side}-${align}` as const
    // The menu closes when the focus leaves both the menu and its anchor.
    const closeOnBlur = (event: FocusEvent) => {
      const next = event.relatedTarget as Node | null
      if (next && (popupRef.current?.contains(next) || (anchorEl instanceof Element && anchorEl.contains(next)))) return
      setOpen(false)
    }
    // A group label is a heading above the list, not one of its items.
    const items = Children.toArray(children)
    const labels = items.filter((child) => isValidElement(child) && child.type === MenuGroupLabel)
    return (
      <Popper anchorEl={anchorEl} open={open && anchorEl !== null} placement={placement} sx={{ maxWidth: 'calc(100vw - 16px)', width: anchorWidth, zIndex: 'modal' }}>
        <Paper className={[panelFrame(), className].filter(Boolean).join(' ')} ref={popupRef} sx={{ boxShadow: 8, maxHeight, mt: 0.5, py: 0.5 }}>
          {labels}
          <MenuList
            aria-label={label}
            autoFocusItem={initialFocus}
            dense
            id={popupId}
            onBlur={closeOnBlur}
            onKeyDown={(event) => {
              if (event.key !== 'Escape') return
              setOpen(false)
              finalFocus?.current?.focus()
            }}
          >
            {items.filter((child) => !labels.includes(child))}
          </MenuList>
        </Paper>
      </Popper>
    )
  }
  return (
    <MuiMenu
      anchorEl={anchorEl}
      autoFocus={initialFocus}
      id={popupId}
      onClose={() => setOpen(false)}
      open={open && anchorEl !== null}
      slotProps={{
        list: { 'aria-label': label },
        paper: { className, sx: { maxHeight, width: anchorWidth, ...(sideOffset ? sideMargin(side ?? 'bottom', sideOffset) : null) } },
        transition: { onEntered: () => complete(true), onExited: () => complete(false) },
      }}
      {...(side === undefined ? null : origins(side, align))}
    >
      {children}
    </MuiMenu>
  )
}

function useAnchorWidth(anchor: HTMLElement | null) {
  const [, setResized] = useState(0)
  useEffect(() => {
    // The popup stays as wide as the anchor when the anchor is resized while the popup is open.
    if (!anchor || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => setResized((count) => count + 1))
    observer.observe(anchor)
    return () => observer.disconnect()
  }, [anchor])
  return anchor?.clientWidth
}

export interface MenuItemProps {
  onClick?: (event: MouseEvent<HTMLLIElement>) => void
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

const dangerSx = { color: 'error.main' }

export function MenuItem({ onClick, disabled, closeOnClick = true, selected, danger, lang, children }: MenuItemProps) {
  const { setOpen } = useMenu('MenuItem')
  return (
    <MuiMenuItem
      disabled={disabled}
      lang={lang}
      onClick={(event) => {
        onClick?.(event)
        if (closeOnClick) setOpen(false)
      }}
      selected={selected}
      sx={danger ? dangerSx : undefined}
    >
      {children}
    </MuiMenuItem>
  )
}

/** The small heading of a group of items. */
export function MenuGroupLabel({ children }: { children: ReactNode }) {
  return <Typography color="textSecondary" sx={{ display: 'block', px: 1.5 }} variant="overline">{children}</Typography>
}
