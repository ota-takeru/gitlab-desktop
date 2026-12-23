import KeyboardArrowDownRoundedIcon from '../../ui/icons/KeyboardArrowDownRounded'
import KeyboardArrowUpRoundedIcon from '../../ui/icons/KeyboardArrowUpRounded'
import { IconButton } from '../../ui/IconButton'

import { useT } from '../../i18n/useT'
import { Row } from '../../ui/Row'
import { Meta } from '../../ui/Text'
import styles from './UnresolvedThreadNav.module.css'

/** The arrows stay as small as the caption beside them, in a 24px target. */
/** Compact previous/next unresolved thread control, usable at any width (also with P / N). */
export function UnresolvedThreadStepper({ count, more, onStep }: { count: number; /** The count is a minimum. */ more: boolean; onStep: (direction: 1 | -1) => void }) {
  const t = useT()
  return (
    <Row aria-label={t('review.unresolved.navigate')} className={styles.stepper} role="group">
      <Meta className={styles.count} truncate>{t(more ? 'review.unresolved.stepperCountMore' : 'review.unresolved.stepperCount', { count })}</Meta>
      <IconButton label={t('review.unresolved.previous')} aria-keyshortcuts="P" onClick={() => onStep(-1)} size="sm" tooltip={t('review.unresolved.previousTooltip')}><KeyboardArrowUpRoundedIcon /></IconButton>
      <IconButton label={t('review.unresolved.next')} aria-keyshortcuts="N" onClick={() => onStep(1)} size="sm" tooltip={t('review.unresolved.nextTooltip')}><KeyboardArrowDownRoundedIcon /></IconButton>
    </Row>
  )
}
