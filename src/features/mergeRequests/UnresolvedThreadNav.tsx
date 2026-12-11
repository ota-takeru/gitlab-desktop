import KeyboardArrowDownRoundedIcon from '../../ui/icons/KeyboardArrowDownRounded'
import KeyboardArrowUpRoundedIcon from '../../ui/icons/KeyboardArrowUpRounded'
import { IconButton } from '../../ui/IconButton'

import { useT } from '../../i18n/useT'
import { Row } from '../../components/Row'
import text from './text.module.css'
import styles from './UnresolvedThreadNav.module.css'

/** The arrows stay as small as the caption beside them, in a 24px target. */
/** Compact previous/next unresolved thread control, usable at any width (also with P / N). */
export function UnresolvedThreadStepper({ count, onStep }: { count: number; onStep: (direction: 1 | -1) => void }) {
  const t = useT()
  return (
    <Row aria-label={t('review.unresolved.navigate')} className={styles.stepper} role="group">
      <span className={`${text.caption} ${text.muted} ${text.truncate} ${styles.count}`}>{t('review.unresolved.stepperCount', { count })}</span>
      <IconButton label={t('review.unresolved.previous')} aria-keyshortcuts="P" onClick={() => onStep(-1)} compact tooltip={t('review.unresolved.previousTooltip')}><KeyboardArrowUpRoundedIcon fontSize="inherit" /></IconButton>
      <IconButton label={t('review.unresolved.next')} aria-keyshortcuts="N" onClick={() => onStep(1)} compact tooltip={t('review.unresolved.nextTooltip')}><KeyboardArrowDownRoundedIcon fontSize="inherit" /></IconButton>
    </Row>
  )
}
