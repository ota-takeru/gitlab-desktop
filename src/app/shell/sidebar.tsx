import { SIDEBAR_COLLAPSED_WIDTH } from './useSidebar'
import { Surface } from '../../ui/Surface'
import styles from './workspace.module.css'
import { useEffect, useState, type MouseEvent as ReactMouseEvent, type ReactNode } from 'react'
import { columnStyle } from '../../ui/columnStyle'

/**
 * The navigation's place in the layout. Collapsed, it shows in full over the page while
 * the pointer rests on it (the peek). The peek is kept here, so unfolding renders only the
 * navigation and not the screens beside it. A click anywhere in the peek keeps it expanded.
 */
export function PeekingNavigation({ children, collapsed, onPin, overlays, resizeHandle, resizing, slotWidth, width }: {
  children: (navigation: { collapsed: boolean; foldForNotifications: (open: boolean) => void; stopPeek: () => void }) => ReactNode
  collapsed: boolean
  /** Keeps the navigation expanded. */
  onPin: () => void
  /** An expanded navigation that lies over the page, in a narrow window. */
  overlays: boolean
  resizeHandle: ReactNode
  resizing: boolean
  /** The width the navigation takes from the page. */
  slotWidth: number
  width: number
}) {
  const [peeking, setPeeking] = useState(false)
  // Resting on the navigation, except on the notification button: that unfolds it after a moment.
  const [resting, setResting] = useState(false)
  // Opening the notifications folds a peeked navigation, and it stays folded while they are open,
  // so the panel sits against the narrow edge. The panel is a portal whose pointer events still
  // reach the navigation's handlers, so they are not followed while it is open.
  const [notificationsOpen, setNotificationsOpen] = useState(false)
  useEffect(() => {
    if (!collapsed || !resting || notificationsOpen || peeking) return
    const timer = globalThis.setTimeout(() => setPeeking(true), 300)
    return () => globalThis.clearTimeout(timer)
  }, [collapsed, notificationsOpen, peeking, resting])
  // Followed per element rather than on entering, so moving onto or off the notification button counts.
  const follow = (event: ReactMouseEvent<HTMLElement>) => {
    // Expanded, resting does nothing, and following it would render the navigation on every move onto it.
    if (notificationsOpen || !collapsed) return
    setResting(!(event.target instanceof Element && event.target.closest('[data-no-peek]')))
  }
  const leave = () => {
    setResting(false)
    if (!notificationsOpen) setPeeking(false)
  }
  const stopPeek = () => {
    setResting(false)
    setPeeking(false)
  }
  const foldForNotifications = (open: boolean) => {
    setNotificationsOpen(open)
    stopPeek()
  }
  // After the clicked control has done its own work. Not for the notification button, which folds the peek for its
  // panel, nor for clicks in a menu or panel opened from the navigation (portals whose events still reach here).
  const pin = (event: ReactMouseEvent<HTMLElement>) => {
    if (!peeking || notificationsOpen || !(event.target instanceof Node) || !event.currentTarget.contains(event.target)) return
    if (event.target instanceof Element && event.target.closest('[data-no-peek]')) return
    stopPeek()
    onPin()
  }
  const navCollapsed = collapsed && !peeking
  const lies = peeking || overlays
  return (
    <div className={[styles.navSlot, slotWidth < width && styles.folded, lies && styles.lying, resizing && styles.resizing].filter(Boolean).join(' ')} onClick={pin} onMouseLeave={leave} onMouseOver={follow} style={columnStyle(slotWidth)}>
      <Surface renderAs="aside" divider="right" positioned className={styles.navPanel} style={columnStyle(navCollapsed ? SIDEBAR_COLLAPSED_WIDTH : width)}>
        {children({ collapsed: navCollapsed, foldForNotifications, stopPeek })}
      </Surface>
      {resizeHandle}
    </div>
  )
}
