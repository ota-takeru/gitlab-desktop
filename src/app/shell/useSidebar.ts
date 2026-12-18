import { createPreference, usePreference } from '../preferences/store'
import { widthThresholds } from '../../tokens'
import { useState } from 'react'
import { useMediaQuery } from '../../ui/useMediaQuery'

const SIDEBAR_COLLAPSED_BROWSING_KEY = 'gitlab-desktop:sidebar-collapsed'
const SIDEBAR_WIDTH_KEY = 'gitlab-desktop:sidebar-width'
export const SIDEBAR_WIDTH = { default: 208, max: 420, min: 180 }
export const SIDEBAR_COLLAPSED_WIDTH = 52
function clampSidebarWidth(value: number): number {
  return Math.round(Math.min(SIDEBAR_WIDTH.max, Math.max(SIDEBAR_WIDTH.min, value)))
}

const width = createPreference('sidebar-width', raw => Number.isFinite(Number(raw)) && Number(raw) > 0 ? clampSidebarWidth(Number(raw)) : undefined, SIDEBAR_WIDTH.default, { scope: 'device', legacy: SIDEBAR_WIDTH_KEY })
const collapsed = createPreference('sidebar-collapsed', raw => raw === 'true', false, { scope: 'device', legacy: SIDEBAR_COLLAPSED_BROWSING_KEY })

export function useSidebar() {
  const [sidebarCollapsedBrowsing, setSidebarCollapsedBrowsing] = usePreference(collapsed)
  const [sidebarWidth, setSidebarWidth] = usePreference(width)
  const isNarrowNav = useMediaQuery(`(max-width:${widthThresholds.navCollapse}px)`)
  const [narrowSidebarExpanded, setNarrowSidebarExpanded] = useState(false)
  // An open MR keeps the navigation as it is: the MR already has the whole width beside it.
  const sidebarIsCollapsed = isNarrowNav ? !narrowSidebarExpanded : sidebarCollapsedBrowsing
  const [resizing, setResizing] = useState(false)
  const toggleSidebar = () => {
    if (isNarrowNav) {
      setNarrowSidebarExpanded((current) => !current)
      return
    }
    const next = !sidebarIsCollapsed
    setSidebarCollapsedBrowsing(next)
  }
  const expandSidebar = () => {
    if (isNarrowNav) {
      setNarrowSidebarExpanded(true)
      return
    }
    setSidebarCollapsedBrowsing(false)
  }
  return { sidebarIsCollapsed, isNarrowNav, sidebarWidth, setSidebarWidth, resizing, setResizing, toggleSidebar, expandSidebar }
}
