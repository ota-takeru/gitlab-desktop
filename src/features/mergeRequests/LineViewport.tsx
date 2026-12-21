import { useContext, useImperativeHandle } from 'react'
import { DiffViewportContext } from './diffViewPrefs'
import styles from './DiffViewer.module.css'
import { DiffOverviewRuler } from './DiffOverviewRuler'
import { lineHasThreads } from './diffLineThreads'
import { Row } from '../../ui/Row'
import { Scroll } from '../../ui/Scroll'
import { useDiffSession } from './DiffSession'

export function LineViewport({ children, threadPlaces, pageSearchMatches }: {
  children: React.ReactNode
  threadPlaces: Parameters<typeof lineHasThreads>[1]
  pageSearchMatches: Set<number>
}) {
  const { features, displayLines, lineIndices, wrapLines, bodyRef, jumpToLine, currentSearchMatch } = useDiffSession()
  const tabViewport = useContext(DiffViewportContext)
  useImperativeHandle(tabViewport, () => bodyRef.current!, [bodyRef])
  const rulerShown = features.ruler && displayLines.length > 0
  const sideways = !wrapLines && features.wrap
  const rulerLines = rulerShown ? new Set(displayLines.flatMap((line, index) => lineHasThreads(line, threadPlaces) ? [index] : [])) : null
  return (
    <Row align="stretch" className={styles.bodyLine}>
      <Scroll className={sideways ? styles.body : `${styles.body} ${styles.wrapped}`} horizontalBarOnly={rulerShown} data-diff-body ref={bodyRef}>
        {children}
      </Scroll>
      {rulerLines ? <DiffOverviewRuler activeSearchMatch={currentSearchMatch} lines={displayLines} lineIndices={lineIndices} onJump={jumpToLine} scroller={bodyRef} searchMatches={pageSearchMatches} threadLines={rulerLines} /> : null}
    </Row>
  )
}
