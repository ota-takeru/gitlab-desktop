import { lazy, Suspense, useState } from 'react'

import { usePreference } from '../../app/preferences/store'
import { recordTimings } from '../../app/timing/timingPreference'
import { useConfirm } from '../../components/feedbackContext'
import { useActionResult } from '../../components/useActionResult'
import { useT } from '../../i18n/useT'
import { canRecordTimings, clearTimings } from '../../lib/timings/recorder'
import { Button } from '../../ui/Button'
import { Checkbox } from '../../ui/Checkbox'
import { Row } from '../../ui/Row'
import { Hint, StatusText } from '../../ui/Text'
import styles from './TimingSettings.module.css'

const TimingDialog = lazy(() => import('./TimingDialog').then(({ TimingDialog }) => ({ default: TimingDialog })))

/** Whether operations are timed on this device, and what was recorded. */
export function TimingSettings() {
  const t = useT()
  const [enabled, setEnabled] = usePreference(recordTimings)
  const [shown, setShown] = useState(false)
  const { busy, result: status, run } = useActionResult<string>()
  const confirm = useConfirm()
  const supported = canRecordTimings()
  const clear = async () => {
    if (!await confirm({ confirmLabel: t('settings.timings.clear.confirm'), destructive: true, message: t('settings.timings.clear.message'), title: t('settings.timings.clear.title') })) return
    return run({ id: 'clearTimings', run: () => clearTimings().then(() => t('settings.timings.clear.done'), () => t('settings.timings.clear.failed')) })
  }
  return <div className={styles.settings}>
    <div>
      <Checkbox checked={enabled && supported} disabled={!supported} onCheckedChange={setEnabled}>{t('settings.timings.record')}</Checkbox>
      <Hint as="span" className={styles.hint}>{supported ? t('settings.timings.hint') : t('settings.timings.unsupported')}</Hint>
    </div>
    <Row className={styles.actions} gap={8}>
      <Button disabled={!supported} onClick={() => setShown(true)} variant="outline">{t('settings.timings.show')}</Button>
      <Button disabled={busy || !supported} onClick={() => void clear()} tone="danger" variant="outline">{t('settings.timings.clear.button')}</Button>
    </Row>
    {status ? <StatusText as="span" role="status" size="sm">{status}</StatusText> : null}
    {shown ? <Suspense fallback={null}><TimingDialog onClose={() => setShown(false)} /></Suspense> : null}
  </div>
}
