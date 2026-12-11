import CallMergeRoundedIcon from '../ui/icons/CallMergeRounded'
import CallSplitRoundedIcon from '../ui/icons/CallSplitRounded'
import DoNotDisturbAltRoundedIcon from '../ui/icons/DoNotDisturbAltRounded'
import HelpOutlineRoundedIcon from '../ui/icons/HelpOutlineRounded'
import { Tooltip } from '../ui/Tooltip'

import { useLocale } from '../i18n/useT'
import { formatMergeRequestState } from '../lib/format'
import styles from './MergeRequestStateIcon.module.css'

/**
 * The MR state's icon, also used inside the state pill of headers. Open is the split icon turned over, as in GitLab.
 * The class a Chip gives its icon is passed on, so the glyph takes the chip's icon size and inset.
 */
export function MergeRequestStateGlyph({ state, className }: { state: string; className?: string }) {
  const opened = state === 'opened' || state === 'open'
  if (opened) return <CallSplitRoundedIcon className={className ? `${className} ${styles.turned}` : styles.turned} fontSize="inherit" />
  if (state === 'merged') return <CallMergeRoundedIcon className={className} fontSize="inherit" />
  if (state === 'closed') return <DoNotDisturbAltRoundedIcon className={className} fontSize="inherit" />
  return <HelpOutlineRoundedIcon className={className} fontSize="inherit" />
}

/** Compact MR state marker for list rows. The state name is the accessible label and tooltip. */
export function MergeRequestStateIcon({ state }: { state: string }) {
  // The label is read from the current language; subscribing re-renders it when that changes.
  useLocale()
  const label = formatMergeRequestState(state)
  const opened = state === 'opened' || state === 'open'
  const tone = opened ? styles.opened : state === 'merged' ? styles.merged : styles.other
  return (
    <Tooltip content={label}>
      <span aria-label={label} className={`${styles.marker} ${tone}`} role="img"><MergeRequestStateGlyph state={state} /></span>
    </Tooltip>
  )
}
