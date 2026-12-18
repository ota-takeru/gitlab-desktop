import { useLayoutEffect, useRef, type ReactNode } from 'react'
import { TopBar } from '../app/shell/Screen'
import { Surface } from '../ui/Surface'
import { Bar, Row } from '../ui/Row'
import { Hint, ItemTitle, Lead, Meta, PaneTitle, StatusText } from '../ui/Text'
import { textClass } from '../ui/textClass'
import styles from './Pane.module.css'

/**
 * Heading of the list pane: title, short context and icon actions on one line.
 * With `navigation` (a `PaneNavigation`: a name with tabs under it) the name
 * and tabs take the title's place, the tabs sit on the header's divider, and
 * the context and search follow in their own band below it. The title stays
 * as the heading for assistive technology.
 */
export function PaneHeader({ title, subtitle, actions, children, navigation }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode; children?: ReactNode; navigation?: ReactNode }) {
  const titleRef = useFullTextTitle<HTMLHeadingElement>()
  const actionsGroup = actions ? <Row gap={2} className={styles.actions}>{actions}</Row> : null
  if (navigation) return <>
    <Surface divider="bottom" className={styles.navigationHeader} data-tauri-drag-region>
      <TopBar><Bar align="top" gap={8} className={styles.navigation} data-tauri-drag-region>
        <div className={styles.titleBox} data-tauri-drag-region>
          <Lead as="h1" className={styles.visuallyHidden} tone="inherit">{title}</Lead>
          {navigation}
        </div>
        {actionsGroup}
      </Bar></TopBar>
    </Surface>
    {subtitle || children ? <Surface divider="bottom" className={styles.band}>
      {subtitle ? <Meta as="div">{subtitle}</Meta> : null}
      {children ? <div className={subtitle ? styles.belowSubtitle : undefined}>{children}</div> : null}
    </Surface> : null}
  </>
  return (
    <Surface divider="bottom" className={styles.header} data-tauri-drag-region>
      <TopBar><Bar gap={8} className={styles.titleBar} data-tauri-drag-region>
        <div className={styles.titleBox} data-tauri-drag-region>
          <PaneTitle data-tauri-drag-region ref={titleRef} truncate>{title}</PaneTitle>
        </div>
        {actionsGroup}
      </Bar></TopBar>
      {subtitle ? <Meta as="div">{subtitle}</Meta> : null}
      {children ? <div className={styles.content}>{children}</div> : null}
    </Surface>
  )
}

/**
 * The name of what a pane shows (a project, a user) on a 32px line level with the header's actions,
 * and the tabs between its lists under it. The first tab's text starts on the name's edge, and the
 * tab indicator lies on the header's divider.
 */
export function PaneNavigation({ heading, tabs }: { heading: ReactNode; tabs: ReactNode }) {
  return <div className={styles.navigation}>
    <Row gap={12} className={styles.titleBar}>{heading}</Row>
    <Bar className={styles.tabs}>{tabs}</Bar>
  </div>
}

/**
 * A one-line status strip under the pane header (count, freshness, loading).
 * Render it from the first frame with whatever is known: its height is fixed,
 * so loading and freshness changes never move the list below.
 * The strip itself is not a live region: auto refresh changes it every minute.
 * `announcement` is read out only when its text changes, such as a new count.
 */
export function PaneStatus({ announcement, children }: { announcement?: ReactNode; children?: ReactNode }) {
  const statusRef = useFullTextTitle<HTMLDivElement>()
  return <>
    <Surface renderAs={StatusText} divider="bottom" as="div" className={styles.status} ref={statusRef} size="sm" truncate>{children}</Surface>
    {announcement === undefined ? null : <div aria-live="polite" className={styles.visuallyHidden}>{announcement ?? ''}</div>}
  </>
}

/** Shows the whole text of a one-line element that may be cut off with an ellipsis. */
function useFullTextTitle<T extends HTMLElement>() {
  const ref = useRef<T | null>(null)
  useLayoutEffect(() => {
    const element = ref.current
    if (!element) return
    const text = element.textContent ?? ''
    if (text) element.title = text
    else element.removeAttribute('title')
  })
  return ref
}

/** Centered placeholder for an empty pane. */
export function PaneEmpty({ icon, title, description, children }: { icon?: ReactNode; title: string; description?: ReactNode; children?: ReactNode }) {
  return (
    <div className={styles.empty}>
      {icon ? <div className={styles.emptyIcon}>{icon}</div> : null}
      <ItemTitle size="sm" tone="ink">{title}</ItemTitle>
      {description ? <Hint className={styles.description} size="md">{description}</Hint> : null}
      {children}
    </div>
  )
}

/** Keyboard key rendered inline in help text. */
export function Kbd({ children }: { children: ReactNode }) {
  return <Surface renderAs="kbd" outline="inset" lineTone="strong" className={`${textClass('key')} ${styles.kbd}`}>{children}</Surface>
}
