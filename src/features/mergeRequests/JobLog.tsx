import { ReadView } from '../../components/ReadView'
import LaunchRoundedIcon from '../../ui/icons/LaunchRounded'
import RefreshRoundedIcon from '../../ui/icons/RefreshRounded'
import { Alert } from '../../ui/Alert'
import { Button } from '../../ui/Button'
import { IconButton } from '../../ui/IconButton'
import { Tooltip } from '../../ui/Tooltip'
import { useMemo, useState } from 'react'

import { PipelineStatus } from '../../components/PipelineStatus'
import { useT } from '../../i18n/useT'
import type { JobTraceQuery, PipelineJob, TraceColor, TraceSpan } from '../../types/gitlab'
import { useQueryRefreshAllowed } from '../shared/QueryRefreshPolicy'
import { useGitLabQuery } from '../shared/useGitLabQuery'
import { isActiveStatus, PIPELINE_REFRESH_MS } from './pipelineState'
import { Row } from '../../ui/Row'
import { Surface } from '../../ui/Surface'
import styles from './JobLog.module.css'
import { Body, GroupLabel, Hint, Meta, StatusText } from '../../ui/Text'
import { textClass } from '../../ui/textClass'

/** Lines drawn at once; a longer log is read page by page from its end. */
export const LOG_PAGE_LINES = 500

/** Log colours as the tokens' colours (JobLog.module.css), so both themes keep them readable. */
const traceColors: Record<TraceColor, string> = {
  blue: styles.blue,
  cyan: styles.cyan,
  gray: styles.gray,
  green: styles.green,
  magenta: styles.magenta,
  red: styles.red,
  yellow: styles.yellow,
}

/** Log lines with the colours and bold kept from the job's output; also shown in the UI catalog. */
export function JobLogLines({ label, lines }: { label: string; lines: TraceSpan[][] }) {
  return (
    <Surface renderAs="pre" outline="inset" aria-label={label} className={`${textClass('meta', { mono: true })} ${styles.lines}`} tabIndex={0}>
      {lines.map((spans, index) => (
        <span className={styles.line} key={index}>
          {spans.map((span, at) => span.fg || span.bold
            ? <span className={[span.fg && traceColors[span.fg], span.bold && textClass(undefined, { weight: 'bold' })].filter(Boolean).join(' ')} key={at}>{span.text}</span>
            : span.text)}
        </span>
      ))}
    </Surface>
  )
}

/**
 * The end of one job's log. It is read again every 15 seconds while the job
 * runs and this view is shown, and is never saved on the device.
 */
export function JobLog({ job, onOpenUrl, projectId, sessionId }: { job: PipelineJob; onOpenUrl: (url: string) => void; projectId: string; sessionId: string | null }) {
  const t = useT()
  const autoRefresh = useQueryRefreshAllowed()
  const active = isActiveStatus(job.status)
  const query = useMemo<JobTraceQuery>(() => ({ jobId: job.id, kind: 'jobTrace', projectId }), [job.id, projectId])
  const result = useGitLabQuery<JobTraceQuery>(sessionId, query, { refreshIntervalMs: active ? PIPELINE_REFRESH_MS : false })
  // null follows the end, so the newest lines stay in view as a running log grows; an older page keeps the same lines while lines are added.
  // It counts lines of the whole log: when its start is left out, `omittedLines` places the kept lines in it.
  const [pinnedEnd, setPinnedEnd] = useState<number | null>(null)
  const lines = result.data?.lines ?? []
  const offset = result.data?.omittedLines ?? 0
  const latest = pinnedEnd === null || pinnedEnd - offset >= lines.length
  // A page whose lines were all since left out of the kept end gives way to the earliest kept lines.
  const end = latest ? lines.length : pinnedEnd - offset > 0 ? pinnedEnd - offset : Math.min(lines.length, LOG_PAGE_LINES)
  const start = Math.max(0, end - LOG_PAGE_LINES)
  const shown = lines.slice(start, end)
  const openButton = job.webUrl ? <Button tone="neutral" onClick={() => onOpenUrl(job.webUrl)}>{t('mergeRequest.common.openInGitLab')}</Button> : undefined
  return (
    <section aria-label={t('mergeRequest.jobLog.label', { name: job.name })} className={styles.log}>
      <Row className={styles.header} gap={8}>
        <GroupLabel as="h3">{t('mergeRequest.jobLog.heading')}</GroupLabel>
        <Body className={styles.name} mono truncate>{job.name}</Body>
        <PipelineStatus prefix="" status={job.status} />
        <div className={styles.spacer} />
        {result.refreshing ? <StatusText as="span" role="status" size="sm">{t('mergeRequest.common.refreshing')}</StatusText> : null}
        <Tooltip content={t('mergeRequest.jobLog.refresh')}><span><IconButton label={t('mergeRequest.jobLog.refresh')} disabled={result.loading || result.refreshing} onClick={result.refresh}><RefreshRoundedIcon /></IconButton></span></Tooltip>
        {job.webUrl ? <IconButton label={t('mergeRequest.jobLog.openJob')} onClick={() => onOpenUrl(job.webUrl)} tooltip><LaunchRoundedIcon /></IconButton> : null}
      </Row>
      {active ? <Hint as="span">{autoRefresh ? t('mergeRequest.jobLog.autoRefreshOn') : t('mergeRequest.jobLog.autoRefreshOff')}</Hint> : null}
      <ReadView state={result}
        failed={error => <Alert action={openButton} tone="danger">{t('mergeRequest.jobLog.loadFailed', { error: error.message })}</Alert>}
        warning={error => <Alert tone="warning">{t('mergeRequest.jobLog.refreshFailed', { error: error.message })}</Alert>}
        loading={<StatusText role="status">{t('mergeRequest.jobLog.loading')}</StatusText>}>
        {() => <>
          {result.data?.headOmitted ? <Alert action={openButton} tone="info">{t('mergeRequest.jobLog.headOmitted')}</Alert> : null}
          {result.data && lines.length === 0 ? <StatusText>{active ? t('mergeRequest.jobLog.emptyActive') : t('mergeRequest.jobLog.empty')}</StatusText> : null}
          {lines.length > LOG_PAGE_LINES ? (
            <Row aria-label={t('mergeRequest.jobLog.pages')} className={styles.pages} gap={8}>
              <Meta className={styles.range}>{t('mergeRequest.jobLog.range', { end: String(offset + end), start: String(offset + start + 1), total: String(offset + lines.length) })}</Meta>
              <Button aria-label={t('mergeRequest.jobLog.previousLines', { count: LOG_PAGE_LINES })} disabled={start === 0} onClick={() => setPinnedEnd(offset + start)}>{t('mergeRequest.jobLog.previous')}</Button>
              <Button aria-label={t('mergeRequest.jobLog.nextLines', { count: LOG_PAGE_LINES })} disabled={latest} onClick={() => setPinnedEnd(end + LOG_PAGE_LINES >= lines.length ? null : offset + end + LOG_PAGE_LINES)}>{t('mergeRequest.jobLog.next')}</Button>
              <Button disabled={latest} onClick={() => setPinnedEnd(null)}>{t('mergeRequest.jobLog.last')}</Button>
            </Row>
          ) : null}
          {shown.length ? <JobLogLines label={t('mergeRequest.jobLog.body', { name: job.name })} lines={shown} /> : null}
        </>}
      </ReadView>
    </section>
  )
}
