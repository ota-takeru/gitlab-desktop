import LaunchRoundedIcon from '../../ui/icons/LaunchRounded'
import PlayArrowRoundedIcon from '../../ui/icons/PlayArrowRounded'
import RefreshRoundedIcon from '../../ui/icons/RefreshRounded'
import ReplayRoundedIcon from '../../ui/icons/ReplayRounded'
import DoNotDisturbAltRoundedIcon from '../../ui/icons/DoNotDisturbAltRounded'
import { Alert } from '../../ui/Alert'
import { Button } from '../../ui/Button'
import { Tag } from '../../ui/Tag'
import { IconButton } from '../../ui/IconButton'
import { NavList } from '../../ui/NavList'
import { navItem } from '../../ui/navItem'
import { Pressable } from '../../ui/Pressable'
import styles from './PipelinesTab.module.css'
import text from './text.module.css'
import { Tooltip } from '../../ui/Tooltip'
import { useEffect, useMemo, useState } from 'react'

import { type ConfirmOptions } from '../../components/Feedback'
import { useConfirm } from '../../components/feedbackContext'
import { Pager } from '../../components/Pager'
import { PipelineStatus } from '../../components/PipelineStatus'
import { RelativeTime } from '../../components/RelativeTime'
import { useT } from '../../i18n/useT'
import { formatFetchedAt, shortSha } from '../../lib/format'
import type { JobAction, MrPipelinesQuery, Pipeline, PipelineAction, PipelineJob, PipelineJobsQuery, PipelineQuery } from '../../types/gitlab'
import { useQueryRefreshAllowed } from '../shared/QueryRefreshPolicy'
import { useGitLabQuery } from '../shared/useGitLabQuery'
import { JobLog } from './JobLog'
import { canCancel, canPlayJob, canRetryJob, canRetryPipeline, formatDuration, groupByStage, isActiveStatus, PIPELINE_REFRESH_MS } from './pipelineState'
import { Bar, Row } from '../../components/Row'
import { withCleanup } from '../../lib/withCleanup'

export interface PipelinesTabProps {
  sessionId: string | null
  /** The MR's project and number; job and pipeline writes are recorded against this MR. */
  projectId: string
  iid: string
  /** Writes to this MR are locked (an unknown outcome) or one is being sent. */
  disabled: boolean
  /** Sends one write through the MR's write guard; resolves true once GitLab confirmed it. */
  onRunAction: (action: JobAction | PipelineAction) => Promise<boolean>
  onOpenUrl: (url: string) => void
  /** GitLab's address of the pipeline or job shown. */
  onShownUrlChange?: (url: string | null) => void
}

/**
 * The MR's pipelines, the jobs of the chosen one by stage, and a job's log.
 * While something runs and this tab is shown it is read again every 15
 * seconds; finished pipelines are not polled.
 */
export function PipelinesTab({ disabled, iid, onOpenUrl, onRunAction, onShownUrlChange, projectId, sessionId }: PipelinesTabProps) {
  const t = useT()
  const confirm = useConfirm()
  const autoRefresh = useQueryRefreshAllowed()
  const [page, setPage] = useState(1)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [selectedJob, setSelectedJob] = useState<{ pipelineId: string; jobId: string } | null>(null)
  const [busy, setBusy] = useState<string | null>(null)

  const listQuery = useMemo<MrPipelinesQuery>(() => ({ iid, kind: 'mrPipelines', page, projectId }), [iid, page, projectId])
  // The list is polled only while one of its pipelines runs; that is known once a page is read.
  const [listPolling, setListPolling] = useState(false)
  const list = useGitLabQuery<MrPipelinesQuery>(sessionId, listQuery, { refreshIntervalMs: listPolling ? PIPELINE_REFRESH_MS : false })
  const pipelines = useMemo(() => [...(list.data ?? [])].sort((left, right) => Number(right.id) - Number(left.id)), [list.data])
  const anyActive = pipelines.some((pipeline) => isActiveStatus(pipeline.status))
  if (anyActive !== listPolling) setListPolling(anyActive)

  // The newest pipeline is shown unless another one was chosen.
  const selected = pipelines.find((pipeline) => pipeline.id === selectedId) ?? pipelines[0] ?? null
  const pipelineProjectId = selected?.projectId ?? projectId
  const detailQuery = useMemo<PipelineQuery | null>(() => selected ? { kind: 'pipeline', pipelineId: selected.id, projectId: pipelineProjectId } : null, [pipelineProjectId, selected])
  const jobsQuery = useMemo<PipelineJobsQuery | null>(() => selected ? { kind: 'pipelineJobs', pipelineId: selected.id, projectId: pipelineProjectId } : null, [pipelineProjectId, selected])
  const [detailPolling, setDetailPolling] = useState(false)
  const detail = useGitLabQuery<PipelineQuery>(sessionId, detailQuery, { refreshIntervalMs: detailPolling ? PIPELINE_REFRESH_MS : false })
  const jobsResult = useGitLabQuery<PipelineJobsQuery>(sessionId, jobsQuery, { refreshIntervalMs: detailPolling ? PIPELINE_REFRESH_MS : false })
  const pipeline: Pipeline | null = selected ? { ...selected, ...(detail.data?.id === selected.id ? detail.data : {}) } : null
  const active = isActiveStatus(pipeline?.status)
  if (active !== detailPolling) setDetailPolling(active)

  const jobs = useMemo(() => jobsResult.data ?? [], [jobsResult.data])
  const stages = useMemo(() => groupByStage(jobs), [jobs])
  const shownJob = selected && selectedJob?.pipelineId === selected.id ? jobs.find((job) => job.id === selectedJob.jobId) ?? null : null
  const shownUrl = shownJob?.webUrl || pipeline?.webUrl || null
  useEffect(() => onShownUrlChange?.(shownUrl), [onShownUrlChange, shownUrl])

  const refreshAll = () => { list.refresh(); detail.refresh(); jobsResult.refresh() }
  const run = async (key: string, action: JobAction | PipelineAction, question?: ConfirmOptions) => {
    if (disabled || busy) return
    if (question && !await confirm(question)) return
    setBusy(key)
    return await withCleanup(async () => {
      if (await onRunAction(action)) refreshAll()
    }, () => {
      setBusy(null)
    })
  }
  const jobAction = (kind: JobAction['kind'], job: PipelineJob): JobAction => ({ iid, jobId: job.id, kind, pipelineProjectId, projectId })
  const pipelineAction = (kind: PipelineAction['kind'], target: Pipeline): PipelineAction => ({ iid, kind, pipelineId: target.id, pipelineProjectId, projectId })
  const writesDisabled = disabled || Boolean(busy)

  return (
    // The overview's reading width, so on a wide window a job's duration and actions stay near its name.
    <div className={styles.tab}>
      <Bar className={styles.header} gap={8}>
        <h2 className={`${text.overline} ${text.muted}`}>{t('mergeRequest.pipelines.heading')}</h2>
        <span className={`${text.caption} ${text.muted}`} role="status">
          {list.refreshing ? t('mergeRequest.common.refreshing') : list.stale ? t('mergeRequest.common.savedAt', { time: formatFetchedAt(list.snapshot?.fetchedAt) }) : ''}
        </span>
        <div className={styles.spacer} />
        <Tooltip content={t('mergeRequest.pipelines.refreshTooltip')}><span><IconButton label={t('mergeRequest.pipelines.refresh')} disabled={list.loading} onClick={refreshAll}><RefreshRoundedIcon /></IconButton></span></Tooltip>
      </Bar>
      {list.error && !pipelines.length ? <Alert tone="error">{t('mergeRequest.pipelines.loadFailed', { error: list.error.message })}</Alert> : null}
      {list.error && pipelines.length ? <Alert tone="warning">{t('mergeRequest.pipelines.refreshFailed', { error: list.error.message })}</Alert> : null}
      {list.loading ? <p className={`${text.body2} ${text.muted}`} role="status">{t('mergeRequest.pipelines.loading')}</p> : null}
      {list.data && !pipelines.length && !list.error ? <p className={`${text.body2} ${text.muted}`}>{page > 1 ? t('mergeRequest.pipelines.emptyPage') : t('mergeRequest.pipelines.empty')}</p> : null}
      {pipelines.length || page > 1 ? (
        <div className={styles.columns}>
          <div className={styles.list}>
            <NavList label={t('mergeRequest.pipelines.list')}>
              {pipelines.map((item) => {
                const current = item.id === selected?.id
                return (
                  <Pressable aria-current={current ? 'true' : undefined} className={`${navItem} ${styles.pipeline}`} data-selected={current ? 'true' : undefined} key={item.id} onClick={() => setSelectedId(item.id)}>
                    <Row className={styles.pipelineLine} gap={8}>
                      <PipelineStatus status={item.status} />
                      <span className={`${text.caption} ${text.muted}`}>#{item.id}</span>
                    </Row>
                    <span className={`${text.caption} ${text.code} ${text.truncate} ${styles.pipelineRef}`}>{item.ref} · {shortSha(item.sha)}</span>
                    {item.createdAt ? <RelativeTime prefix={t('mergeRequest.common.created')} value={item.createdAt} /> : null}
                  </Pressable>
                )
              })}
            </NavList>
            <Pager hasNext={Boolean(list.snapshot?.nextPage)} hasPrevious={page > 1} onNext={() => { setPage(page + 1); setSelectedId(null) }} onPrevious={() => { setPage(Math.max(1, page - 1)); setSelectedId(null) }} page={page} />
          </div>
          {pipeline ? (
            <section aria-label={t('mergeRequest.pipelines.title', { id: pipeline.id })} className={styles.detail}>
              <Bar className={styles.detailHeader}>
                <h3 className={text.subtitle1}>{t('mergeRequest.pipelines.title', { id: pipeline.id })}</h3>
                <PipelineStatus status={pipeline.status} />
                <div className={styles.spacer} />
                {canRetryPipeline(pipeline.status) ? <Button disabled={writesDisabled} onClick={() => void run('retry-pipeline', pipelineAction('retryPipeline', pipeline), { confirmLabel: t('mergeRequest.pipelines.retryConfirm'), message: t('mergeRequest.pipelines.retryMessage'), title: t('mergeRequest.pipelines.retryTitle', { id: pipeline.id }) })} kind="secondary" icon={<ReplayRoundedIcon />}>{busy === 'retry-pipeline' ? t('mergeRequest.pipelines.retrying') : t('mergeRequest.pipelines.retry')}</Button> : null}
                {canCancel(pipeline.status) ? <Button kind="secondary" danger disabled={writesDisabled} onClick={() => void run('cancel-pipeline', pipelineAction('cancelPipeline', pipeline), { cancelLabel: t('mergeRequest.pipelines.cancelKeepRunning'), confirmLabel: t('mergeRequest.pipelines.cancelConfirm'), destructive: true, message: t('mergeRequest.pipelines.cancelMessage'), title: t('mergeRequest.pipelines.cancelTitle', { id: pipeline.id }) })} icon={<DoNotDisturbAltRoundedIcon />}>{busy === 'cancel-pipeline' ? t('mergeRequest.pipelines.canceling') : t('mergeRequest.pipelines.cancel')}</Button> : null}
                {pipeline.webUrl ? <IconButton label={t('mergeRequest.pipelines.openInGitLab')} onClick={() => onOpenUrl(pipeline.webUrl)} tooltip><LaunchRoundedIcon /></IconButton> : null}
              </Bar>
              <Row className={styles.detailMeta}>
                <Tooltip content={pipeline.ref}><span className={`${text.caption} ${text.muted} ${text.code} ${text.truncate} ${styles.detailRef}`}>{pipeline.ref}</span></Tooltip>
                <Tooltip content={pipeline.sha} describes><span className={`${text.caption} ${text.muted} ${text.code}`}>{shortSha(pipeline.sha)}</span></Tooltip>
                {pipeline.createdAt ? <RelativeTime prefix={t('mergeRequest.common.created')} value={pipeline.createdAt} /> : null}
                {formatDuration(pipeline.duration) ? <span className={`${text.caption} ${text.muted}`}>{t('mergeRequest.pipelines.duration', { duration: formatDuration(pipeline.duration) ?? '' })}</span> : null}
              </Row>
              {active ? <span className={`${text.caption} ${text.muted}`}>{autoRefresh ? t('mergeRequest.pipelines.autoRefreshOn') : t('mergeRequest.pipelines.autoRefreshOff')}</span> : null}
              {detail.error ? <Alert tone="warning">{t('mergeRequest.pipelines.detailFailed', { error: detail.error.message })}</Alert> : null}
              {jobsResult.error && !jobs.length ? <Alert tone="error">{t('mergeRequest.pipelines.jobsFailed', { error: jobsResult.error.message })}</Alert> : null}
              {jobsResult.error && jobs.length ? <Alert tone="warning">{t('mergeRequest.pipelines.jobsRefreshFailed', { error: jobsResult.error.message })}</Alert> : null}
              {jobsResult.loading ? <p className={`${text.body2} ${text.muted}`} role="status">{t('mergeRequest.pipelines.jobsLoading')}</p> : null}
              {jobsResult.snapshot?.completeness === 'truncated' ? <Alert tone="info">{t('mergeRequest.pipelines.jobsTruncated')}</Alert> : null}
              {jobsResult.data && !jobs.length && !jobsResult.error ? <p className={`${text.body2} ${text.muted}`}>{t('mergeRequest.pipelines.jobsEmpty')}</p> : null}
              {stages.map((group) => (
                <section aria-label={group.stage ? t('mergeRequest.pipelines.stage', { stage: group.stage }) : t('mergeRequest.pipelines.stageUnknownLabel')} key={group.stage}>
                  <h4 className={`${text.overline} ${text.muted}`}>{group.stage || t('mergeRequest.pipelines.stageUnknown')}</h4>
                  <NavList>
                    {group.jobs.map((job) => (
                      <JobRow
                        disabled={writesDisabled}
                        job={job}
                        key={job.id}
                        onCancel={() => void run(`cancel-${job.id}`, jobAction('cancelJob', job), { cancelLabel: t('mergeRequest.pipelines.cancelKeepRunning'), confirmLabel: t('mergeRequest.pipelines.cancelConfirm'), destructive: true, title: t('mergeRequest.jobs.cancelTitle', { name: job.name }) })}
                        onOpenUrl={onOpenUrl}
                        onPlay={() => void run(`play-${job.id}`, jobAction('playJob', job), { confirmLabel: t('mergeRequest.jobs.playConfirm'), message: t('mergeRequest.jobs.playMessage'), title: t('mergeRequest.jobs.playTitle', { name: job.name }) })}
                        onRetry={() => void run(`retry-${job.id}`, jobAction('retryJob', job), { confirmLabel: t('mergeRequest.pipelines.retryConfirm'), message: t('mergeRequest.jobs.retryMessage'), title: t('mergeRequest.jobs.retryTitle', { name: job.name }) })}
                        onSelect={() => setSelectedJob({ jobId: job.id, pipelineId: pipeline.id })}
                        selected={shownJob?.id === job.id}
                      />
                    ))}
                  </NavList>
                </section>
              ))}
              {shownJob ? <JobLog job={shownJob} key={shownJob.id} onOpenUrl={onOpenUrl} projectId={pipelineProjectId} sessionId={sessionId} />
                : jobs.some((job) => job.kind === 'job') ? <span className={`${text.caption} ${text.muted}`}>{t('mergeRequest.jobs.selectHint')}</span> : null}
            </section>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}

function JobRow({ disabled, job, onCancel, onOpenUrl, onPlay, onRetry, onSelect, selected }: { disabled: boolean; job: PipelineJob; onCancel: () => void; onOpenUrl: (url: string) => void; onPlay: () => void; onRetry: () => void; onSelect: () => void; selected: boolean }) {
  const t = useT()
  const duration = formatDuration(job.duration)
  const bridge = job.kind === 'bridge'
  const summary = (
    <>
      <PipelineStatus prefix="" status={job.status} />
      <p className={`${text.body2} ${text.code} ${text.truncate} ${styles.jobName}`}>{job.name}</p>
      {job.allowFailure && job.status === 'failed' ? <Tag label={t('mergeRequest.jobs.allowFailure')} /> : null}
      {bridge ? <Tag label={t('mergeRequest.jobs.downstream')} /> : null}
      {duration ? <span className={`${text.caption} ${text.muted} ${styles.jobDuration}`}>{duration}</span> : null}
    </>
  )
  return (
    <Bar className={styles.jobRow} as="li">
      {bridge
        ? <Row className={styles.bridge} gap={8}>{summary}</Row>
        : <Pressable aria-label={t('mergeRequest.jobs.showLog', { name: job.name })} aria-pressed={selected} className={`${navItem} ${styles.job}`} data-selected={selected ? 'true' : undefined} onClick={onSelect}>{summary}</Pressable>}
      <Row className={styles.jobActions}>
        {bridge && job.downstreamPipeline ? <>
          <PipelineStatus prefix={t('mergeRequest.jobs.downstreamPrefix')} status={job.downstreamPipeline.status} />
          {job.downstreamPipeline.webUrl ? <IconButton label={t('mergeRequest.jobs.openDownstreamOf', { name: job.name })} onClick={() => onOpenUrl(job.downstreamPipeline!.webUrl)} tooltip={t('mergeRequest.jobs.openDownstream')}><LaunchRoundedIcon fontSize="small" /></IconButton> : null}
        </> : null}
        {canPlayJob(job) ? <Tooltip content={t('mergeRequest.jobs.play')}><span><IconButton label={t('mergeRequest.jobs.playJob', { name: job.name })} disabled={disabled} onClick={onPlay}><PlayArrowRoundedIcon fontSize="small" /></IconButton></span></Tooltip> : null}
        {canRetryJob(job) ? <Tooltip content={t('mergeRequest.jobs.retry')}><span><IconButton label={t('mergeRequest.jobs.retryJob', { name: job.name })} disabled={disabled} onClick={onRetry}><ReplayRoundedIcon fontSize="small" /></IconButton></span></Tooltip> : null}
        {canCancel(job.status) ? <Tooltip content={t('mergeRequest.jobs.cancel')}><span><IconButton label={t('mergeRequest.jobs.cancelJob', { name: job.name })} disabled={disabled} onClick={onCancel}><DoNotDisturbAltRoundedIcon fontSize="small" /></IconButton></span></Tooltip> : null}
      </Row>
    </Bar>
  )
}
