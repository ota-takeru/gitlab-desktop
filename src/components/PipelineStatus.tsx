import CheckCircleOutlineRoundedIcon from '../ui/icons/CheckCircleOutlineRounded'
import DoNotDisturbAltRoundedIcon from '../ui/icons/DoNotDisturbAltRounded'
import HelpOutlineRoundedIcon from '../ui/icons/HelpOutlineRounded'
import HighlightOffRoundedIcon from '../ui/icons/HighlightOffRounded'
import PauseCircleOutlineRoundedIcon from '../ui/icons/PauseCircleOutlineRounded'
import ScheduleRoundedIcon from '../ui/icons/ScheduleRounded'
import SyncRoundedIcon from '../ui/icons/SyncRounded'
import type { ReactElement } from 'react'

import type { MessageKey } from '../i18n/i18n'
import { useT } from '../i18n/useT'
import { StateIcon } from './StateIcon'
import { Meta } from '../ui/Text'
import { Row } from '../ui/Row'
import styles from './PipelineStatus.module.css'

type Tone = 'success' | 'danger' | 'info' | 'warning' | 'neutral'

const statuses: Record<string, { label: MessageKey; tone: Tone; icon: ReactElement }> = {
  success: { label: 'common.pipeline.success', tone: 'success', icon: <CheckCircleOutlineRoundedIcon /> },
  failed: { label: 'common.pipeline.failed', tone: 'danger', icon: <HighlightOffRoundedIcon /> },
  running: { label: 'common.pipeline.running', tone: 'info', icon: <SyncRoundedIcon /> },
  pending: { label: 'common.pipeline.pending', tone: 'info', icon: <ScheduleRoundedIcon /> },
  created: { label: 'common.pipeline.pending', tone: 'info', icon: <ScheduleRoundedIcon /> },
  preparing: { label: 'common.pipeline.preparing', tone: 'info', icon: <ScheduleRoundedIcon /> },
  waiting_for_resource: { label: 'common.pipeline.waitingForResource', tone: 'info', icon: <ScheduleRoundedIcon /> },
  scheduled: { label: 'common.pipeline.scheduled', tone: 'info', icon: <ScheduleRoundedIcon /> },
  waiting_for_callback: { label: 'common.pipeline.waitingForCallback', tone: 'info', icon: <ScheduleRoundedIcon /> },
  canceling: { label: 'common.pipeline.canceling', tone: 'warning', icon: <DoNotDisturbAltRoundedIcon /> },
  manual: { label: 'common.pipeline.manual', tone: 'warning', icon: <PauseCircleOutlineRoundedIcon /> },
  canceled: { label: 'common.pipeline.canceled', tone: 'warning', icon: <DoNotDisturbAltRoundedIcon /> },
  skipped: { label: 'common.pipeline.skipped', tone: 'neutral', icon: <DoNotDisturbAltRoundedIcon /> },
}

/**
 * Pipeline or job state as icon plus text, so the state never depends on color alone.
 * `prefix` names what the state belongs to; a job list leaves it empty.
 * `iconOnly` drops the text for dense rows: the icon's shape and colour carry the state,
 * and the name stays in the tooltip and the accessible name.
 */
export function PipelineStatus({ iconOnly = false, prefix = 'CI', status }: { iconOnly?: boolean; prefix?: string; status: string | null }) {
  const t = useT()
  const known = status ? statuses[status] : undefined
  const state = known ? t(known.label) : status || t('common.pipeline.unknown')
  const label = prefix ? t('common.pipeline.withPrefix', { prefix, state }) : state
  const icon = known?.icon ?? <HelpOutlineRoundedIcon />
  const tone = known?.tone ?? 'neutral'
  if (iconOnly) return <StateIcon icon={icon} label={label} spinning={status === 'running'} tone={tone} />
  return (
    <Row aria-label={label} className={`${styles.status} ${styles[tone]}`} as="span" role="img" gap={4}>
      {icon}
      <Meta aria-hidden tone="inherit">{label}</Meta>
    </Row>
  )
}
