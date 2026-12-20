import { cssVars } from '../ui/cssVars'
import { queryParams } from '../app/router/navigation'
import { useEffect, useState } from 'react'

import { auditGrid, describeGridIssue, type GridIssue } from '../lib/gridAudit'
import styles from './GridOverlay.module.css'

declare global {
  interface Window {
    /** Development builds: the grid audit, for the console and the Playwright grid check. */
    __gridAudit?: () => string[]
    /** The same issues with their elements, for inspecting one in the console. */
    __gridIssues?: () => GridIssue[]
  }
}

/**
 * Development aid: Ctrl+Alt+G (or `?grid` in the URL) lays the 4px grid over the window, with every
 * fourth line stronger, and outlines each box the grid audit finds off the grid (the list is in the console).
 */
export function GridOverlay() {
  const [visible, setVisible] = useState(() => queryParams().has('grid'))
  const [marks, setMarks] = useState<{ key: number; rect: DOMRect; label: string }[]>([])
  useEffect(() => {
    window.__gridAudit = () => auditGrid().map(describeGridIssue)
    window.__gridIssues = () => auditGrid()
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey && event.altKey && event.code === 'KeyG') setVisible((current) => !current)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      delete window.__gridAudit
      delete window.__gridIssues
    }
  }, [])
  useEffect(() => {
    if (!visible) return
    // Measured after the page settles and again on scroll, without watching every render.
    let frame = 0
    const measure = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        const issues = auditGrid()
        setMarks(issues.map((issue, key) => ({ key, label: describeGridIssue(issue), rect: issue.element.getBoundingClientRect() })))
        if (issues.length) console.info(issues.map(describeGridIssue).join('\n'))
      })
    }
    const timer = window.setInterval(measure, 2000)
    measure()
    window.addEventListener('scroll', measure, true)
    return () => {
      cancelAnimationFrame(frame)
      window.clearInterval(timer)
      window.removeEventListener('scroll', measure, true)
      setMarks([])
    }
  }, [visible])
  if (!visible) return null
  return (
    <div aria-hidden className={styles.overlay} data-grid-exempt>
      <div className={styles.lines} />
      {marks.map(({ key, label, rect }) => <div className={styles.mark} key={key} style={cssVars({ '--mark-height': `${rect.height}px`, '--mark-left': `${rect.left}px`, '--mark-top': `${rect.top}px`, '--mark-width': `${rect.width}px` })} title={label} />)}
    </div>
  )
}
