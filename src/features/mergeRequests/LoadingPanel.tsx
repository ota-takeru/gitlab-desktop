import { useEffect } from 'react'

import { Row } from '../../components/Row'
import { useScreenReadiness } from '../../components/screenReadinessContext'
import { hairline, panelFrame } from '../../ui/lines'
import styles from './LoadingPanel.module.css'

const bar = (width: string, height = 12) => <div className={styles.bar} style={{ height, width }} />

/**
 * The shape of threads or diffs while they are read from GitLab, shown at once: a screen
 * waits for saved data before it shows (see ScreenReadinessGate), so this only stands in
 * for a network read, and the content replaces it in the same place. `readingSaved` makes the
 * screen around it wait, for reads kept outside that screen.
 */
export function LoadingSkeleton({ label, readingSaved = false, variant }: { label: string; readingSaved?: boolean; variant: 'discussion' | 'changes' }) {
  const holdScreen = useScreenReadiness()
  useEffect(() => {
    if (readingSaved && holdScreen) return holdScreen()
  }, [holdScreen, readingSaved])
  return <div aria-label={label} className={styles.skeleton} role="status">
    {variant === 'discussion' ? <div className={styles.stack}>{['55%', '80%', '40%'].map((width) => <div className={`${panelFrame()} ${styles.card}`} key={width}>
      <Row spacing={1}><div className={styles.avatar} />{bar('25%')}</Row>
      {bar('90%')}
      {bar(width)}
    </div>)}</div> : <div className={styles.stack}>{[['70%', '45%', '85%', '60%', '30%', '75%'], ['50%', '80%', '35%']].map((lines) => <div className={`${panelFrame()} ${styles.diffCard}`} key={lines.length}>
      <div className={`${hairline('bottom')} ${styles.diffHeader}`}>{bar('35%')}</div>
      <div className={styles.diffLines}>{lines.map((width, index) => <div key={index}>{bar(width, 10)}</div>)}</div>
    </div>)}</div>}
  </div>
}
