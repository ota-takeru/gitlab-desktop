import rowStyles from './Row.module.css'
import { Tabs as BaseTabs } from '@base-ui/react/tabs'
import { useLayoutEffect, useRef, type ComponentPropsWithRef, type ReactElement, type ReactNode, type Ref } from 'react'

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
  children: ReactNode
}

export function EmojiTabs<V extends TabValue>({ children, label, value, onValueChange, onIndicatorSettled }: Pick<TabsProps<V>, 'children' | 'label' | 'value' | 'onValueChange'> & { onIndicatorSettled?: (value: V) => void }) {
  const indicator = useRef<HTMLSpanElement>(null)
  const settled = useRef(onIndicatorSettled)
  useLayoutEffect(() => { settled.current = onIndicatorSettled }, [onIndicatorSettled])
  useLayoutEffect(() => {
    if (value === null) return
    let cancelled = false
    const wait = () => {
      const animations = indicator.current?.getAnimations?.().filter(animation => animation.playState === 'running' || animation.pending) ?? []
      if (!animations.length) { if (!cancelled) settled.current?.(value); return }
      // A cancelled transition may have been replaced while the selected tab stayed the same.
      void Promise.allSettled(animations.map(animation => animation.finished)).then(results => {
        if (cancelled) return
        if (results.some(result => result.status === 'rejected')) wait()
        else settled.current?.(value)
      })
    }
    wait()
    return () => { cancelled = true }
  }, [value])
  return <TabsRoot indicatorRef={indicator} className={styles.glyphs} label={label} value={value} onValueChange={onValueChange}>{children}</TabsRoot>
}

export function Tabs<V extends TabValue>(props: TabsProps<V>) {
  return <TabsRoot {...props} />
}

function TabsRoot<V extends TabValue>({ value, onValueChange, label, overflow, className, children, indicatorRef, ...props }: TabsProps<V> & { indicatorRef?: Ref<HTMLSpanElement> }) {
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
      className={[styles.root, rowStyles.edgeControl, className ?? ''].filter(Boolean).join(' ')}
      onValueChange={(next: V) => onValueChange?.(next)}
      value={value}
      {...props}
    >
      <BaseTabs.List aria-label={label} className={overflow === 'scroll' ? `${styles.list} ${styles.scroll}` : styles.list} ref={list}>
        {children}
        <BaseTabs.Indicator className={styles.indicator} ref={indicatorRef} />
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
