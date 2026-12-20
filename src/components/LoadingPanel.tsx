import { cssVars } from '../ui/cssVars'
import { StatusText } from '../ui/Text'
import { delayedReveal } from './paneMotion'
import { useEffect } from 'react'

import { Row } from '../ui/Row'
import { useScreenReady } from '../app/stack/context'
import { Surface } from '../ui/Surface'
import styles from './LoadingPanel.module.css'

const bar = (width: string, height = 12) => <div className={styles.bar} style={cssVars({ '--bar-height': `${height}px`, '--bar-width': width })} />

/**
 * The shape of threads or diffs while they are read from GitLab, shown after a short delay: a screen
 * waits for saved data before it shows (see ScreenStack), so this only stands in
 * for a network read, and the content replaces it in the same place. `readingSaved` makes the
 * screen around it wait, for reads kept outside that screen.
 */
export function LoadingSkeleton({ label, readingSaved = false, variant }: { label: string; readingSaved?: boolean; variant: 'discussion' | 'changes' | 'header' | 'rows' }) {
  const holdScreen = useScreenReady()
  useEffect(() => {
    if (readingSaved && holdScreen) return holdScreen()
  }, [holdScreen, readingSaved])
  if (variant === 'header') return <Surface divider="bottom" aria-live="polite" className={[delayedReveal, styles.header].join(' ')} role="status">
    <Row className={styles.heading} gap={8}>
      <StatusText as="span" size="sm">{label}</StatusText>
    </Row>
    <div className={styles.skeletonBars}>
      {bar('60%', 20)}
      {bar('45%')}
      {bar('30%')}
    </div>
  </Surface>
  if (variant === 'rows') return <div aria-label={label} className={[delayedReveal, styles.rows].join(' ')} role="status">
    <div className={styles.stack}>{[0, 1, 2, 3].map(index => <div className={styles.loadingRow} key={index}>{bar('40%')}{bar('90%', 16)}{bar('60%')}</div>)}</div>
  </div>
  return <div aria-label={label} className={[delayedReveal, styles.skeleton].join(' ')} role="status">
    {variant === 'discussion' ? <div className={styles.stack}>{['55%', '80%', '40%'].map((width) => <Surface outline="panel" className={styles.card} key={width}>
      <Row gap={8}><div className={styles.avatar} />{bar('25%')}</Row>
      {bar('90%')}
      {bar(width)}
    </Surface>)}</div> : <div className={styles.stack}>{[['70%', '45%', '85%', '60%', '30%', '75%'], ['50%', '80%', '35%']].map((lines) => <Surface outline="panel" className={styles.diffCard} key={lines.length}>
      <Surface divider="bottom" className={styles.diffHeader}>{bar('35%')}</Surface>
      <div className={styles.diffLines}>{lines.map((width, index) => <div key={index}>{bar(width, 10)}</div>)}</div>
    </Surface>)}</div>}
  </div>
}
