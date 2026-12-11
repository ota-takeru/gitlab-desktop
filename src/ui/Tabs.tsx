import MuiTab from '@mui/material/Tab'
import MuiTabs from '@mui/material/Tabs'
import type { ComponentPropsWithRef, ReactElement, ReactNode } from 'react'

/*
 * Tabs that switch between parallel views (docs/base-ui-target-api.md, Tabs). For now they are MUI's Tabs and
 * Tab inside (D4 of docs/base-ui-migration.md): s2-navigation-calls changes the call sites,
 * s2-navigation-internals the inside.
 */

type TabValue = string | number

type NativeTabsProps = Omit<ComponentPropsWithRef<'div'>, 'aria-label' | 'children' | 'color' | 'defaultValue' | 'onChange' | 'style'>

export interface TabsProps<V extends TabValue> extends NativeTabsProps {
  /** The selected tab's value; null selects none. */
  value: V | null
  onValueChange?: (value: V) => void
  /** The tab list's name, its `aria-label`. */
  label: string
  /** Scrolls the tabs sideways when they do not fit, with no scroll buttons. */
  overflow?: 'scroll'
  /** The tabs share the whole width. */
  fill?: boolean
  /** Moving the focus with the arrow keys also selects the tab. */
  activateOnFocus?: boolean
  /** Tabs that each show one glyph (an emoji or an icon): 36 px tall, no side padding, an emoji 18 px; an icon keeps its own size. */
  glyphs?: boolean
  children: ReactNode
}

// The indicator moves on a layer of its own, so its frames do not repaint the glyphs in the tabs.
const glyphsSx = { minHeight: 36, '& .MuiTab-root': { fontSize: 18, minHeight: 36, minWidth: 0, px: 0 }, '& .MuiTabs-indicator': { willChange: 'transform' } }

export function Tabs<V extends TabValue>({ value, onValueChange, label, overflow, fill, activateOnFocus, glyphs, children, ...props }: TabsProps<V>) {
  return (
    <MuiTabs
      aria-label={label}
      onChange={(_, next: V) => onValueChange?.(next)}
      scrollButtons={overflow === 'scroll' ? false : undefined}
      selectionFollowsFocus={activateOnFocus}
      sx={glyphs ? glyphsSx : undefined}
      value={value ?? false}
      variant={overflow === 'scroll' ? 'scrollable' : fill ? 'fullWidth' : 'standard'}
      {...props}
    >
      {children}
    </MuiTabs>
  )
}

type NativeTabProps = Omit<ComponentPropsWithRef<'div'>, 'children' | 'color' | 'style' | 'type' | 'value'>

export interface TabProps extends NativeTabProps {
  value: TabValue
  /** What the tab shows; a tab with only an icon names itself with `aria-label`. */
  label?: ReactNode
  /** Always before the label. */
  icon?: ReactElement
}

export function Tab({ label, icon, ...props }: TabProps) {
  // MUI's Tabs gives each child the props of its selection, which reach MUI's Tab through the rest.
  return <MuiTab icon={icon} iconPosition="start" label={label} {...props} />
}
