import { cssVars } from '../../ui/cssVars'
import type { HTMLAttributes, ReactNode, Ref, RefObject } from 'react'
import { Scroll } from '../../ui/Scroll'
import { useMaximize } from './useMaximize'
import styles from './Screen.module.css'

type ScreenProps = HTMLAttributes<HTMLDivElement> & {
  as?: 'div' | 'section' | 'main'
  ref?: Ref<HTMLDivElement>
  header?: ReactNode
  footer?: ReactNode
  scroll?: boolean
  scrollRef?: Ref<HTMLDivElement>
  position?: RefObject<number | null>
  minBodyHeight?: number
  hideHeaderOnMaximize?: boolean
}

export function Screen({ as: Root = 'div', header, footer, children, scroll = true, scrollRef, position, minBodyHeight, hideHeaderOnMaximize, className, ...props }: ScreenProps) {
  const { maximized } = useMaximize()
  const hide = maximized && hideHeaderOnMaximize
  return <Root {...props} className={[styles.screen, className].filter(Boolean).join(' ')} data-screen="">
    <div className={styles.header} hidden={hide || header == null}>{header}</div>
    {scroll || minBodyHeight !== undefined
      ? <Scroll ref={scrollRef} className={styles.viewport} position={position}>
          <div className={styles.body} data-sized={minBodyHeight !== undefined || undefined} style={cssVars(minBodyHeight === undefined ? undefined : { '--body-min': `${minBodyHeight}px` })}>{children}</div>
        </Scroll>
      : children}
    {footer}
  </Root>
}

export function TopBar({ className, children, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div {...props} data-tauri-drag-region className={[styles.topBar, className].filter(Boolean).join(' ')}>{children}</div>
}
