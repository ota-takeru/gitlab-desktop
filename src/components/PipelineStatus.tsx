import CheckCircleOutlineRoundedIcon from '../ui/icons/CheckCircleOutlineRounded'
import DoNotDisturbAltRoundedIcon from '../ui/icons/DoNotDisturbAltRounded'
import HelpOutlineRoundedIcon from '../ui/icons/HelpOutlineRounded'
import HighlightOffRoundedIcon from '../ui/icons/HighlightOffRounded'
import PauseCircleOutlineRoundedIcon from '../ui/icons/PauseCircleOutlineRounded'
import ScheduleRoundedIcon from '../ui/icons/ScheduleRounded'
import SyncRoundedIcon from '../ui/icons/SyncRounded'
import Typography from '@mui/material/Typography'
import type { ReactElement } from 'react'

import type { MessageKey } from '../i18n/i18n'
import { useT } from '../i18n/useT'
import { StateIcon } from './StateIcon'
import { Row } from './Row'

type Tone = 'success' | 'error' | 'info' | 'warning' | 'neutral'

const statuses: Record<string, { label: MessageKey; tone: Tone; icon: ReactElement }> = {
  success: { label: 'common.pipeline.success', tone: 'success', icon: <CheckCircleOutlineRoundedIcon fontSize="inherit" /> },
  failed: { label: 'common.pipeline.failed', tone: 'error', icon: <HighlightOffRoundedIcon fontSize="inherit" /> },
  running: { label: 'common.pipeline.running', tone: 'info', icon: <SyncRoundedIcon fontSize="inherit" /> },
  pending: { label: 'common.pipeline.pending', tone: 'info', icon: <ScheduleRoundedIcon fontSize="inherit" /> },
  created: { label: 'common.pipeline.pending', tone: 'info', icon: <ScheduleRoundedIcon fontSize="inherit" /> },
  preparing: { label: 'common.pipeline.preparing', tone: 'info', icon: <ScheduleRoundedIcon fontSize="inherit" /> },
  waiting_for_resource: { label: 'common.pipeline.waitingForResource', tone: 'info', icon: <ScheduleRoundedIcon fontSize="inherit" /> },
  scheduled: { label: 'common.pipeline.scheduled', tone: 'info', icon: <ScheduleRoundedIcon fontSize="inherit" /> },
  waiting_for_callback: { label: 'common.pipeline.waitingForCallback', tone: 'info', icon: <ScheduleRoundedIcon fontSize="inherit" /> },
  canceling: { label: 'common.pipeline.canceling', tone: 'warning', icon: <DoNotDisturbAltRoundedIcon fontSize="inherit" /> },
  manual: { label: 'common.pipeline.manual', tone: 'warning', icon: <PauseCircleOutlineRoundedIcon fontSize="inherit" /> },
  canceled: { label: 'common.pipeline.canceled', tone: 'warning', icon: <DoNotDisturbAltRoundedIcon fontSize="inherit" /> },
  skipped: { label: 'common.pipeline.skipped', tone: 'neutral', icon: <DoNotDisturbAltRoundedIcon fontSize="inherit" /> },
}

/**
 * Pipeline or job state as icon plus text, so the state never depends on color alone.
 * `prefix` names what the state belongs to; a job list leaves it empty.
 * `compact` drops the text for dense rows: the icon's shape and colour carry the state,
 * and the name stays in the tooltip and the accessible name.
 */
export function PipelineStatus({ compact = false, prefix = 'CI', status }: { compact?: boolean; prefix?: string; status: string | null }) {
  const t = useT()
  const known = status ? statuses[status] : undefined
  const state = known ? t(known.label) : status || t('common.pipeline.unknown')
  const label = prefix ? t('common.pipeline.withPrefix', { prefix, state }) : state
  const icon = known?.icon ?? <HelpOutlineRoundedIcon fontSize="inherit" />
  const tone = known?.tone ?? 'neutral'
  if (compact) return <StateIcon icon={icon} label={label} spinning={status === 'running'} tone={tone} />
  return (
    <Row aria-label={label} component="span" role="img" spacing={0.5} sx={{ color: tone === 'neutral' ? 'text.secondary' : `${tone}.main`, display: 'inline-flex', fontSize: 16, whiteSpace: 'nowrap' }}>
      {icon}
      <Typography aria-hidden color="inherit" component="span" variant="caption">{label}</Typography>
    </Row>
  )
}
