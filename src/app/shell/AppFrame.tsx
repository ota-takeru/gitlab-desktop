import { queryFlag } from '../router/navigation'
import { useLayoutEffect, useState, type ReactNode, type Ref } from 'react'
import { useScreenActive } from '../stack/context'
import { WindowTitleBar } from '../../components/WindowTitleBar'
import { isTauri } from '../../lib/runtime'
import { MaximizeContext, useMaximize } from './useMaximize'
import { TopBar } from './Screen'
import styles from './AppFrame.module.css'

export function MaximizeProvider({ children }: { children: ReactNode }) {
  const [maximized, setMaximized] = useState(false)
  return <MaximizeContext value={{ maximized, setMaximized }}>{children}</MaximizeContext>
}

// A kept diff has its own lifetime. Only the active one controls the window grid.
export function DiffScreen({ children }: { children: ReactNode }) {
  const active = useScreenActive()
  const { setMaximized: showInFrame } = useMaximize()
  const [maximized, setMaximized] = useState(false)
  useLayoutEffect(() => {
    if (!active || !maximized) return
    showInFrame(true)
    return () => showInFrame(false)
  }, [active, maximized, showInFrame])
  return <MaximizeContext value={{ maximized, setMaximized }}>{children}</MaximizeContext>
}

type FrameProps = {
  ref?: Ref<HTMLDivElement>
  /** The buttons over the window's top left corner, given whether the sidebar is there to fold. */
  controls?: (sidebarShown: boolean) => ReactNode
  /** The sidebar takes only its narrow width from the page, so the buttons reach over the page's top row. */
  folded?: boolean
  sidebar: ReactNode
  band?: ReactNode
  status: ReactNode
  children: ReactNode
}

export function AppFrame(props: FrameProps) {
  return <MaximizeProvider><FrameGrid {...props} /></MaximizeProvider>
}

function FrameGrid({ controls, folded, sidebar, band, status, children, ref }: FrameProps) {
  const { maximized } = useMaximize()
  const desktop = isTauri() && !(import.meta.env.DEV && queryFlag('fixture'))
  return <div ref={ref} className={styles.frame} data-maximized={maximized || undefined} data-desktop={desktop || undefined} data-folded={folded || undefined}>
    {controls?.(!maximized)}
    <div className={styles.sidebar} hidden={maximized}>{sidebar}</div>
    {desktop && <WindowTitleBar />}
    {band && <TopBar className={styles.band}>{band}</TopBar>}
    <div className={styles.page}>
      {maximized && !band && <TopBar />}
      {children}
    </div>
    <div className={styles.status}>{status}</div>
  </div>
}
