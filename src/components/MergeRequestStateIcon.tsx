import CallMergeRoundedIcon from '../ui/icons/CallMergeRounded'
import CallSplitRoundedIcon from '../ui/icons/CallSplitRounded'
import DoNotDisturbAltRoundedIcon from '../ui/icons/DoNotDisturbAltRounded'
import HelpOutlineRoundedIcon from '../ui/icons/HelpOutlineRounded'
import { Tooltip } from '../ui/Tooltip'

import { useT } from '../i18n/useT'
import { formatMergeRequestState } from '../lib/format'
import styles from './MergeRequestStateIcon.module.css'

/**
 * The MR state's icon, also used inside the state pill of headers. Open is the split icon turned over, as in GitLab.
 */
export function MergeRequestStateGlyph({ state }: { state: string }) {
  const opened = state === 'opened' || state === 'open'
  if (opened) return <CallSplitRoundedIcon className={styles.turned} />
  if (state === 'merged') return <CallMergeRoundedIcon />
  if (state === 'closed') return <DoNotDisturbAltRoundedIcon />
  return <HelpOutlineRoundedIcon />
}

/** Compact MR state marker for list rows. The state name is the accessible label and tooltip. */
export function MergeRequestStateIcon({ state }: { state: string }) {
  const t = useT()
  const label = formatMergeRequestState(state, t)
  const opened = state === 'opened' || state === 'open'
  const tone = opened ? styles.opened : state === 'merged' ? styles.merged : styles.other
  return (
    <Tooltip content={label}>
      <span aria-label={label} className={`${styles.marker} ${tone}`} role="img"><MergeRequestStateGlyph state={state} /></span>
    </Tooltip>
  )
}
