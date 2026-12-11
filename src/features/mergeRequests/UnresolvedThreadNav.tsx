import KeyboardArrowDownRoundedIcon from '../../ui/icons/KeyboardArrowDownRounded'
import KeyboardArrowUpRoundedIcon from '../../ui/icons/KeyboardArrowUpRounded'
import { IconButton } from '../../ui/IconButton'
import Typography from '@mui/material/Typography'

import { useT } from '../../i18n/useT'
import { Row } from '../../components/Row'

/** The arrows stay as small as the caption beside them, in a 24px target. */
/** Compact previous/next unresolved thread control, usable at any width (also with P / N). */
export function UnresolvedThreadStepper({ count, onStep }: { count: number; onStep: (direction: 1 | -1) => void }) {
  const t = useT()
  return (
    <Row aria-label={t('review.unresolved.navigate')} role="group" sx={{ flexShrink: 0 }}>
      <Typography color="textSecondary" noWrap sx={{ pr: 0.25 }} variant="caption">{t('review.unresolved.stepperCount', { count })}</Typography>
      <IconButton label={t('review.unresolved.previous')} aria-keyshortcuts="P" onClick={() => onStep(-1)} compact tooltip={t('review.unresolved.previousTooltip')}><KeyboardArrowUpRoundedIcon fontSize="inherit" /></IconButton>
      <IconButton label={t('review.unresolved.next')} aria-keyshortcuts="N" onClick={() => onStep(1)} compact tooltip={t('review.unresolved.nextTooltip')}><KeyboardArrowDownRoundedIcon fontSize="inherit" /></IconButton>
    </Row>
  )
}
