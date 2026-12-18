import rowStyles from './Row.module.css'
import { Tabs as BaseTabs } from '@base-ui/react/tabs'
import { useLayoutEffect, useRef, type ComponentPropsWithRef, type ReactElement, type ReactNode } from 'react'

import styles from './Tabs.module.css'

/*
 * Tabs that switch between parallel views (docs/base-ui-target-api.md, Tabs): Base UI's Tabs with the look
 * MUI's Tabs and Tab had under the app's theme. The root carries --edge-inset, so Bar
 * pulls the first tab's label to the edge line, as it does a text button's.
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

export function Tabs<V extends TabValue>({ value, onValueChange, label, overflow, fill, activateOnFocus, glyphs, className, children, ...props }: TabsProps<V>) {
  const list = useRef<HTMLDivElement>(null)
  // Scrolling tabs bring the selected one into view, when it is chosen from elsewhere too (as MUI's did).
  useLayoutEffect(() => {
    const element = list.current
    const tab = overflow === 'scroll' ? element?.querySelector<HTMLElement>('[aria-selected="true"]') : null
    if (!element || !tab) return
    const start = tab.offsetLeft
    const end = start + tab.offsetWidth
    if (start < element.scrollLeft) element.scrollLeft = start
    else if (end > element.scrollLeft + element.clientWidth) element.scrollLeft = end - element.clientWidth
  }, [overflow, value])
  return (
    <BaseTabs.Root
      className={[styles.root, rowStyles.edgeControl, glyphs ? styles.glyphs : '', fill ? styles.fill : '', className ?? ''].filter(Boolean).join(' ')}
      onValueChange={(next: V) => onValueChange?.(next)}
      value={value}
      {...props}
    >
      <BaseTabs.List activateOnFocus={activateOnFocus} aria-label={label} className={overflow === 'scroll' ? `${styles.list} ${styles.scroll}` : styles.list} ref={list}>
        {children}
        <BaseTabs.Indicator className={styles.indicator} />
      </BaseTabs.List>
    </BaseTabs.Root>
  )
}

type NativeTabProps = Omit<ComponentPropsWithRef<'button'>, 'children' | 'color' | 'style' | 'type' | 'value'>

export interface TabProps extends NativeTabProps {
  value: TabValue
  /** What the tab shows; a tab with only an icon names itself with `aria-label`. */
  label?: ReactNode
  /** Always before the label. */
  icon?: ReactElement
}

export function Tab({ label, icon, className, ...props }: TabProps) {
  const labelled = icon !== undefined && label !== undefined && label !== null
  return (
    <BaseTabs.Tab className={[styles.tab, labelled ? styles.labelled : '', className ?? ''].filter(Boolean).join(' ')} {...props}>
      {icon}
      {label}
    </BaseTabs.Tab>
  )
}
