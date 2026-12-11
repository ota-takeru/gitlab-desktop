import CheckCircleRoundedIcon from '../ui/icons/CheckCircleRounded'
import RadioButtonUncheckedRoundedIcon from '../ui/icons/RadioButtonUncheckedRounded'
import { Button } from '../ui/Button'
import place from '../ui/place.module.css'
import Tooltip from '@mui/material/Tooltip'

import { useT } from '../i18n/useT'

/**
 * A thread's resolution state and the control that changes it, in one button:
 * 「未解決」 resolves the thread, 「解決済み」 reopens it. The accessible name is
 * the visible state followed by the action the button takes.
 */
export function ResolveToggle({ dense = false, disabled = false, onToggle, pending = false, resolved }: { dense?: boolean; disabled?: boolean; onToggle: (resolve: boolean) => void; pending?: boolean; resolved: boolean }) {
  const t = useT()
  const action = resolved ? t('common.resolve.unresolve') : t('common.resolve.resolve')
  const state = pending ? t('common.resolve.updating') : resolved ? t('common.resolve.resolved') : t('common.resolve.unresolved')
  return <Tooltip describeChild title={resolved ? t('common.resolve.unresolve') : t('common.resolve.markResolved')}>
    <span>
      <Button
        aria-busy={pending || undefined}
        aria-label={t('common.resolve.label', { state, action })}
        className={place.noShrink}
        compact={dense}
        disabled={disabled || pending}
        icon={resolved ? <CheckCircleRoundedIcon /> : <RadioButtonUncheckedRoundedIcon />}
        kind="secondary"
        onClick={() => onToggle(!resolved)}
        tone={resolved ? 'success' : 'muted'}
      >{state}</Button>
    </span>
  </Tooltip>
}

