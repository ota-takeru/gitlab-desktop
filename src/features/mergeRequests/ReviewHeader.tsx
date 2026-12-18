import { useReviewCommands } from './MergeRequestController'
import { useDetailHeading } from '../../app/router/focus'
import ArrowBackRoundedIcon from '../../ui/icons/ArrowBackRounded'
import CheckRoundedIcon from '../../ui/icons/CheckRounded'
import DescriptionOutlinedIcon from '../../ui/icons/DescriptionOutlined'
import ContentCopyRoundedIcon from '../../ui/icons/ContentCopyRounded'
import EditNoteRoundedIcon from '../../ui/icons/EditNoteRounded'
import EditOutlinedIcon from '../../ui/icons/EditOutlined'
import LaunchRoundedIcon from '../../ui/icons/LaunchRounded'
import LinkRoundedIcon from '../../ui/icons/LinkRounded'
import RefreshRoundedIcon from '../../ui/icons/RefreshRounded'
import ThumbUpOutlinedIcon from '../../ui/icons/ThumbUpOutlined'
import ThumbUpRoundedIcon from '../../ui/icons/ThumbUpRounded'
import UndoRoundedIcon from '../../ui/icons/UndoRounded'
import PushPinIcon from '../../ui/icons/PushPin'
import PushPinOutlinedIcon from '../../ui/icons/PushPinOutlined'
import { Button } from '../../ui/Button'
import { TextLink } from '../../ui/TextLink'
import { Tag } from '../../ui/Tag'
import { IconButton } from '../../ui/IconButton'
import { Tab, Tabs } from '../../ui/Tabs'
import { Tooltip } from '../../ui/Tooltip'
import { memo, startTransition, useOptimistic, type ComponentProps } from 'react'
import { TopBar } from '../../app/shell/Screen'
import { GitLabUserLink } from '../../components/GitLabUserLink'
import { MergeRequestStateGlyph } from '../../components/MergeRequestStateIcon'
import { PipelineStatus } from '../../components/PipelineStatus'
import { RelativeTime } from '../../components/RelativeTime'
import { StateIcon } from '../../components/StateIcon'
import { useT } from '../../i18n/useT'
import { formatMergeRequestState, mergeRequestStateTone, shortSha } from '../../lib/format'
import type { GitLabUser, MergeRequest } from '../../types/gitlab'
import { type MergeActions } from './useMergeActions'
import { formatNames, type MergeView } from './mergeActions'
import { UnresolvedThreadStepper } from './UnresolvedThreadNav'
import { MergeRequestActions, MergeStatusText } from './MergeRequestActions'
import { MarkNotificationReadButton } from './NotificationPanel'
import { Bar, Row } from '../../ui/Row'
import styles from './MergeRequestDetail.module.css'
import { Body, Meta, PaneTitle } from '../../ui/Text'
import type { ReviewTab } from './MergeRequestDetail'

/** The title, state and people lines of the header, memoized: they change with the MR, not with what the reader does below. */
/**
 * The tab strip moves to a clicked tab at once, rendering only itself; the MR screen
 * follows in a transition, which a later click interrupts.
 */
interface HeaderBarProps {
  actions: MergeActions
  view: MergeView
  approvalChecking: boolean
  approvalDisabled: boolean
  approvalError: string | null
  approvalWriting: string | null
  backLabel: string
  mergeRequest: MergeRequest
  myApproved: boolean
  notification: ComponentProps<typeof MarkNotificationReadButton>['todo'] | undefined
  notificationCount: number
  onBack?: () => void
  onOpenMerge: () => void
  onOpenProject?: () => void
  peopleDisabled: boolean
  pinned: boolean
  refreshing: boolean
  retryingApprovals: boolean
  freshness: React.ReactNode
  sessionId: string | null
}

export const HeaderBar = memo(function HeaderBar({ actions, view, approvalChecking, approvalDisabled, approvalError, approvalWriting, backLabel, mergeRequest, myApproved, notification, notificationCount, onBack, onOpenMerge, onOpenProject, peopleDisabled, pinned, refreshing, retryingApprovals, freshness, sessionId }: HeaderBarProps) {
  const { onCopyLink, onOpenInGitLab, onRefresh, onRetryApprovals, onToggleApproval, onTogglePin } = useReviewCommands()
  const t = useT()
  return (
    <TopBar><Bar className={styles.topBar} data-tauri-drag-region gap={4}>
      {onBack ? <IconButton label={backLabel} onClick={onBack} tooltip={`${backLabel} (Esc)`}><ArrowBackRoundedIcon /></IconButton> : null}
      {/* Left: where this MR is and the icon tools for this page. Right: labelled actions. */}
      <Row className={styles.place} gap={4} data-tauri-drag-region>
        <Body as="div" className={styles.project} tone="muted"><Tooltip content={mergeRequest.projectPath || t('mergeRequest.common.projectFallback', { id: mergeRequest.projectId })}><TextLink onClick={onOpenProject} tone="inherit" truncate>{mergeRequest.projectPath || t('mergeRequest.common.projectFallback', { id: mergeRequest.projectId })}</TextLink></Tooltip></Body>
        <Body className={styles.noShrink} tone="muted">!{mergeRequest.iid}</Body>
        <IconButton label={t('mergeRequest.detail.copyLink')} onClick={onCopyLink} tooltip><LinkRoundedIcon /></IconButton>
        <IconButton label={t('mergeRequest.common.openInGitLab')} onClick={onOpenInGitLab} tooltip><LaunchRoundedIcon /></IconButton>
        <IconButton label={pinned ? t('mergeRequest.common.unpin') : t('mergeRequest.common.pin')} tone={pinned ? 'primary' : undefined} onClick={onTogglePin} tooltip>{pinned ? <PushPinIcon /> : <PushPinOutlinedIcon />}</IconButton>
        <Tooltip content={refreshing ? t('mergeRequest.common.refreshing') : t('mergeRequest.detail.refreshTooltip')}><span><IconButton label={t('mergeRequest.detail.refresh')} disabled={refreshing} onClick={onRefresh}><RefreshRoundedIcon /></IconButton></span></Tooltip>
        <Meta className={styles.savedAt} truncate>{freshness}</Meta>
      </Row>
      <Row className={styles.noShrink} gap={8}>
        {sessionId && notification ? <Tooltip content={notificationCount > 1 ? t('mergeRequest.detail.markOneRead', { count: notificationCount }) : t('mergeRequest.detail.markRead')}><span><MarkNotificationReadButton sessionId={sessionId} todo={notification} /></span></Tooltip> : null}
        {mergeRequest.state !== 'opened' ? null : approvalError !== null && !approvalWriting ? <Tooltip content={t('mergeRequest.approval.loadFailed', { error: approvalError })}><span><Button disabled={retryingApprovals} onClick={onRetryApprovals} icon={<RefreshRoundedIcon />} kind="secondary">{retryingApprovals ? t('mergeRequest.approval.retrying') : t('mergeRequest.approval.retry')}</Button></span></Tooltip>
          : <Button disabled={approvalDisabled} onClick={onToggleApproval} icon={myApproved ? <UndoRoundedIcon /> : <CheckRoundedIcon />} kind={myApproved || view.mergePrimary ? 'secondary' : 'primary'}>{approvalWriting === 'approve' ? t('mergeRequest.approval.approving') : approvalWriting === 'unapprove' ? t('mergeRequest.approval.revoking') : approvalChecking ? t('mergeRequest.common.checking') : myApproved ? t('mergeRequest.approval.revoke') : t('mergeRequest.approval.approve')}</Button>}
        <MergeRequestActions actions={actions} view={view} disabled={peopleDisabled} mergeRequest={mergeRequest} onOpenMerge={onOpenMerge} />
      </Row>
    </Bar></TopBar>
  )
})

interface TabBarProps { descriptionOpen: boolean; onSelectTab: (tab: ReviewTab) => void; onStepUnresolved: (direction: 1 | -1) => void; onToggleDescription: () => void; selectedTab: ReviewTab; unresolvedCount: number }

export const TabBar = memo(function TabBar({ descriptionOpen, onSelectTab, onStepUnresolved, onToggleDescription, selectedTab, unresolvedCount }: TabBarProps) {
  const t = useT()
  // The clicked tab until the location follows it, so the strip and the buttons beside it change with the click, not
  // when the tab's content has rendered.
  const [shown, setShown] = useOptimistic(selectedTab)
  return (
    <Bar className={styles.tabBar}>
      <Tabs label={t('mergeRequest.detail.tabs')} onValueChange={(next: ReviewTab) => startTransition(() => { setShown(next); onSelectTab(next) })} value={shown}>
        <Tab label={t('mergeRequest.detail.tabOverview')} value="overview" />
        <Tab label={<Row gap={8}><span>{t('mergeRequest.detail.tabDiscussion')}</span>{unresolvedCount > 0 ? <Tag aria-label={t('mergeRequest.detail.unresolvedCount', { count: unresolvedCount })} tone="warning" label={unresolvedCount} /> : null}</Row>} value="discussion" />
        <Tab label={t('mergeRequest.detail.tabChanges')} value="changes" />
        <Tab label={t('mergeRequest.detail.tabPipelines')} value="pipelines" />
      </Tabs>
      {shown === 'discussion' ? <Tooltip describes content={descriptionOpen ? t('mergeRequest.detail.hideDescription') : t('mergeRequest.detail.showDescription')}><Button aria-keyshortcuts="D" kind="neutral" pressed={descriptionOpen} className={`${styles.noShrink} ${styles.pushEnd}`} onClick={onToggleDescription} icon={<DescriptionOutlinedIcon />}>{t('mergeRequest.overview.description')}</Button></Tooltip> : null}
      {shown !== 'overview' && shown !== 'pipelines' && unresolvedCount > 0 ? <div className={shown === 'discussion' ? `${styles.stepper} ${styles.afterDescription}` : styles.stepper}><UnresolvedThreadStepper count={unresolvedCount} onStep={onStepUnresolved} /></div> : null}
    </Bar>
  )
})

export const MergeRequestSummary = memo(function MergeRequestSummary({ view, approvedBy, mergeRequest, myApproved, onCopyHeadSha, onEditPeople, onOpenMerge, peopleDisabled }: { view: MergeView; approvedBy: GitLabUser[]; mergeRequest: MergeRequest; myApproved: boolean; onCopyHeadSha: (sha: string) => Promise<void>; onEditPeople: (field: 'assignees' | 'reviewers') => void; onOpenMerge: () => void; peopleDisabled: boolean }) {
  const t = useT()
  const heading = useDetailHeading(mergeRequest.projectId, mergeRequest.iid)
  return <>
    <Row align="top" className={styles.titleRow} gap={8}>
      <PaneTitle ref={heading} className={styles.title} lines={2} tabIndex={-1}><Tooltip delay="slow" content={mergeRequest.title}><span>{mergeRequest.title}</span></Tooltip></PaneTitle>
    </Row>
    <Row className={styles.summary}>
      <Tag icon={<MergeRequestStateGlyph state={mergeRequest.state} />} label={formatMergeRequestState(mergeRequest.state, t)} tone={mergeRequestStateTone(mergeRequest.state)} />
      {mergeRequest.draft ? <Tag icon={<EditNoteRoundedIcon />} label={t('mergeRequest.summary.draft')} /> : null}
      <Meta><span className={styles.author}><GitLabUserLink user={mergeRequest.author} /></span></Meta>
      <RelativeTime prefix={t('mergeRequest.common.updated')} value={mergeRequest.updatedAt} />
      <Tooltip content={`${mergeRequest.sourceBranch} → ${mergeRequest.targetBranch}`}><Meta className={styles.branches} mono truncate>{mergeRequest.sourceBranch} → {mergeRequest.targetBranch}</Meta></Tooltip>
      {mergeRequest.headSha ? <Tooltip describes content={t('mergeRequest.summary.copyHeadSha')}><Tag icon={<ContentCopyRoundedIcon />} label={shortSha(mergeRequest.headSha)} mono onClick={() => void onCopyHeadSha(mergeRequest.headSha ?? '')} /></Tooltip> : null}
      {mergeRequest.pipeline ? <PipelineStatus status={mergeRequest.pipeline.status} /> : null}
      {approvedBy.length ? <StateIcon count={approvedBy.length} icon={myApproved ? <ThumbUpRoundedIcon fontSize="inherit" /> : <ThumbUpOutlinedIcon fontSize="inherit" />} label={t('mergeRequest.common.approvedBy', { count: approvedBy.length, names: formatNames(approvedBy.map((user) => user.name)) })} tone="success" /> : null}
      <MergeStatusText view={view} onOpen={onOpenMerge} />
    </Row>
    <Row className={styles.people}>
      {([['assignees', 'mergeRequest.people.assigneesList'], ['reviewers', 'mergeRequest.people.reviewersList']] as const).map(([field, label]) => (
        // The label, the names and the pencil are one quiet button, so the edit action reads as part of the line.
        <Tooltip key={field} content={field === 'assignees' ? t('mergeRequest.summary.changeAssignees') : t('mergeRequest.summary.changeReviewers')}><span><Button aria-label={t(field === 'assignees' ? 'mergeRequest.summary.editAssignees' : 'mergeRequest.summary.editReviewers', { names: mergeRequest[field]?.length ? formatNames(mergeRequest[field].map((user) => user.name)) : t('mergeRequest.common.none') })} disabled={peopleDisabled} endIcon={<EditOutlinedIcon />} onClick={() => onEditPeople(field)} kind="quiet">{t(label, { names: mergeRequest[field]?.length ? formatNames(mergeRequest[field].map((user) => user.name)) : t('mergeRequest.common.none') })}</Button></span></Tooltip>
      ))}
    </Row>
  </>
})
