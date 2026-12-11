import CheckCircleOutlineRoundedIcon from '../ui/icons/CheckCircleOutlineRounded'
import ErrorOutlineRoundedIcon from '../ui/icons/ErrorOutlineRounded'
import MemoryOutlinedIcon from '../ui/icons/MemoryOutlined'
import ScheduleRoundedIcon from '../ui/icons/ScheduleRounded'
import { Button } from '../ui/Button'
import { useState } from 'react'

import { translate } from '../i18n/i18n'
import { useT } from '../i18n/useT'
import { getRuntimeInfo, isTauri } from '../lib/runtime'
import type { RuntimeHealthState } from '../types/runtime'
import { firstLine } from '../ui/rows'
import { Tag, type TagTone } from '../ui/Tag'
import { Row } from './Row'
import styles from './HealthPanel.module.css'
import { hairline, panelFrame } from '../ui/lines'

function statusCopy(state: RuntimeHealthState, inTauri: boolean) {
  if (state.status === 'pending') {
    return {
      label: translate('common.health.pending.label'),
      tone: 'info' as TagTone,
      message: translate('common.health.pending.message'),
    }
  }
  if (state.status === 'success') {
    return {
      label: translate('common.health.success.label'),
      tone: 'success' as TagTone,
      message: translate('common.health.success.message'),
    }
  }
  if (state.status === 'error') {
    return {
      label: translate('common.health.error.label'),
      tone: 'error' as TagTone,
      message: state.message ?? translate('common.health.error.message'),
    }
  }
  return {
    label: inTauri ? translate('common.health.idle.label') : translate('common.health.browserPreview'),
    tone: inTauri ? ('neutral' as TagTone) : ('warning' as TagTone),
    message: inTauri
      ? translate('common.health.idle.message')
      : translate('common.health.idle.previewMessage'),
  }
}

export function HealthPanel() {
  const t = useT()
  const inTauri = isTauri()
  const [state, setState] = useState<RuntimeHealthState>({ status: 'idle' })
  const copy = statusCopy(state, inTauri)

  const handleCheck = async () => {
    if (!isTauri()) {
      setState({
        status: 'error',
        message: t('common.health.previewCommandUnavailable'),
      })
      return
    }

    setState({ status: 'pending' })
    try {
      const info = await getRuntimeInfo()
      setState({ status: 'success', info })
    } catch (error) {
      const message = error instanceof Error ? error.message : t('common.health.commandFailed')
      setState({ status: 'error', message })
    }
  }

  return (
    <section aria-labelledby="runtime-health-title" className={`${panelFrame()} ${styles.card}`}>
      <div className={styles.content}>
        <div className={styles.stack1}>
          <div
            className={styles.stack2}
          >
            <Row align="top" spacing={1.5}>
              <div className={firstLine('h2')}><MemoryOutlinedIcon className={styles.icon1} /></div>
              <div className={styles.stack3}>
                <h2 className={styles.text1} id="runtime-health-title">
                  {t('common.health.title')}
                </h2>
                <p className={styles.text2}>
                  {t('common.health.description')}
                </p>
              </div>
            </Row>
            <Tag label={inTauri ? t('common.health.tauriDesktop') : t('common.health.browserPreview')} tone={inTauri ? 'info' : 'warning'} />
          </div>

          <hr className={`${hairline('top')} ${styles.divider1}`} />

          <div
            className={styles.stack4}
          >
            <Row aria-atomic="true" aria-live="polite" spacing={1}>
              {state.status === 'success' ? (
                <CheckCircleOutlineRoundedIcon color="success" fontSize="small" />
              ) : state.status === 'error' ? (
                <ErrorOutlineRoundedIcon color="error" fontSize="small" />
              ) : (
                <ScheduleRoundedIcon color={state.status === 'pending' ? 'info' : 'disabled'} fontSize="small" />
              )}
              <div className={styles.stack5}>
                <Row spacing={1}>
                  <p className={styles.text3}>
                    Rust runtime
                  </p>
                  <Tag label={copy.label} tone={copy.tone} />
                </Row>
                <span className={styles.text4}>
                  {copy.message}
                </span>
              </div>
            </Row>
            <Button
              disabled={state.status === 'pending'}
              onClick={() => void handleCheck()}
              icon={state.status === 'pending' ? <ScheduleRoundedIcon /> : <MemoryOutlinedIcon />}
              kind="primary"
            >
              {state.status === 'pending' ? t('common.health.checking') : t('common.health.check')}
            </Button>
          </div>

          {state.info ? (
            <div className={styles.values}>
              <RuntimeValue label={t('common.health.appVersion')} value={state.info.appVersion} />
              <hr className={styles.valueDivider} />
              <RuntimeValue label={t('common.health.os')} value={state.info.os} />
              <hr className={styles.valueDivider} />
              <RuntimeValue label={t('common.health.architecture')} value={state.info.arch} />
            </div>
          ) : null}
        </div>
      </div>
    </section>
  )
}

function RuntimeValue({ label, value }: { label: string; value: string }) {
  return (
    <div className={styles.stack6}>
      <span className={styles.text4}>
        {label}
      </span>
      <p className={styles.text5}>
        {value}
      </p>
    </div>
  )
}
