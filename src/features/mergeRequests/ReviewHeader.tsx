import { useReviewCommands } from './MergeRequestController'
import { useDetailHeading } from '../../app/router/focus'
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
import { Tag, Chip } from '../../ui/Tag'
import { IconButton } from '../../ui/IconButton'
import { Tab, Tabs } from '../../ui/Tabs'
import { Tooltip } from '../../ui/Tooltip'
import { memo, startTransition, useOptimistic, useSyncExternalStore, type ComponentProps } from 'react'
import { TopBar } from '../../app/shell/Screen'
import { GitLabUserLink, GitLabUserLinks } from '../../components/GitLabUserLink'
import { MergeRequestStateGlyph } from '../../components/MergeRequestStateIcon'
import { PipelineStatus } from '../../components/PipelineStatus'
import { RelativeTime } from '../../components/RelativeTime'
import { StateIcon } from '../../components/StateIcon'
import { useT } from '../../i18n/useT'
import { formatMergeRequestState, mergeRequestStateTone, shortSha } from '../../lib/format'
import type { GitLabUser, MergeRequest } from '../../types/gitlab'
import { type MergeActions } from './useMergeActions'
import type { DescriptionView } from './descriptionView'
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
  mergeRequest: MergeRequest
  myApproved: boolean
  notification: ComponentProps<typeof MarkNotificationReadButton>['todo'] | undefined
  notificationCount: number
  onOpenMerge: () => void
  onOpenProject?: () => void
  peopleDisabled: boolean
  pinned: boolean
  refreshing: boolean
  retryingApprovals: boolean
  freshness: React.ReactNode
  sessionId: string | null
}

export const HeaderBar = memo(function HeaderBar({ actions, view, approvalChecking, approvalDisabled, approvalError, approvalWriting, mergeRequest, myApproved, notification, notificationCount, onOpenMerge, onOpenProject, peopleDisabled, pinned, refreshing, retryingApprovals, freshness, sessionId }: HeaderBarProps) {
  const { onCopyLink, onOpenInGitLab, onRefresh, onRetryApprovals, onToggleApproval, onTogglePin } = useReviewCommands()
  const t = useT()
  return (
    <TopBar><Bar className={styles.topBar} data-tauri-drag-region gap={4}>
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
        {mergeRequest.state !== 'opened' ? null : approvalError !== null && !approvalWriting ? <Tooltip content={t('mergeRequest.approval.loadFailed', { error: approvalError })}><span><Button disabled={retryingApprovals} onClick={onRetryApprovals} icon={<RefreshRoundedIcon />} variant="outline">{retryingApprovals ? t('mergeRequest.approval.retrying') : t('mergeRequest.approval.retry')}</Button></span></Tooltip>
          : <Button disabled={approvalDisabled} onClick={onToggleApproval} icon={myApproved ? <UndoRoundedIcon /> : <CheckRoundedIcon />} variant={myApproved || view.mergePrimary ? 'outline' : 'solid'}>{approvalWriting === 'approve' ? t('mergeRequest.approval.approving') : approvalWriting === 'unapprove' ? t('mergeRequest.approval.revoking') : approvalChecking ? t('mergeRequest.common.checking') : myApproved ? t('mergeRequest.approval.revoke') : t('mergeRequest.approval.approve')}</Button>}
        <MergeRequestActions actions={actions} view={view} disabled={peopleDisabled} mergeRequest={mergeRequest} onOpenMerge={onOpenMerge} />
      </Row>
    </Bar></TopBar>
  )
})

interface TabBarProps { descriptionOpen: boolean; descriptionView: DescriptionView; onSelectTab: (tab: ReviewTab) => void; onStepUnresolved: (direction: 1 | -1) => void; /** Pulls the description down over the tab, or puts it away. */ onToggleDescription: (over: ReviewTab) => void; selectedTab: ReviewTab; unresolvedCount: number; /** Discussions exist that are not loaded, so the count is a minimum. */ unresolvedMore: boolean }

export const TabBar = memo(function TabBar({ descriptionOpen, descriptionView, onSelectTab, onStepUnresolved, onToggleDescription, selectedTab, unresolvedCount, unresolvedMore }: TabBarProps) {
  const t = useT()
  // The clicked tab until the location follows it, so the strip and the buttons beside it change with the click, not
  // when the tab's content has rendered.
  const [shown, setShown] = useOptimistic(selectedTab)
  // At the top of the discussion the description is there to read; anywhere else the button pulls it down.
  const descriptionInView = useSyncExternalStore(descriptionView.subscribe, descriptionView.get)
  const offersDescription = shown !== 'discussion' || !descriptionInView
  return (
    <Bar className={styles.tabBar}>
      <Tabs label={t('mergeRequest.detail.tabs')} onValueChange={(next: ReviewTab) => startTransition(() => { setShown(next); onSelectTab(next) })} value={shown}>
        <Tab label={<Row gap={8}><span>{t('mergeRequest.detail.tabDiscussion')}</span>{unresolvedCount > 0 ? <Tag aria-label={t(unresolvedMore ? 'mergeRequest.detail.unresolvedCountMore' : 'mergeRequest.detail.unresolvedCount', { count: unresolvedCount })} tone="warning">{unresolvedMore ? `${unresolvedCount}+` : unresolvedCount}</Tag> : null}</Row>} value="discussion" />
        <Tab label={t('mergeRequest.detail.tabChanges')} value="changes" />
        <Tab label={t('mergeRequest.detail.tabPipelines')} value="pipelines" />
      </Tabs>
      {offersDescription ? <Tooltip describes content={descriptionOpen ? t('mergeRequest.detail.hideDescription') : t('mergeRequest.detail.showDescription')}><Button aria-keyshortcuts="D" tone="neutral" pressed={descriptionOpen} className={`${styles.noShrink} ${styles.pushEnd}`} onClick={() => onToggleDescription(shown)} icon={<DescriptionOutlinedIcon />}>{t('mergeRequest.overview.description')}</Button></Tooltip> : null}
      {shown !== 'pipelines' && unresolvedCount > 0 ? <div className={offersDescription ? `${styles.stepper} ${styles.afterDescription}` : styles.stepper}><UnresolvedThreadStepper count={unresolvedCount} more={unresolvedMore} onStep={onStepUnresolved} /></div> : null}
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
      <Tag icon={<MergeRequestStateGlyph state={mergeRequest.state} />} tone={mergeRequestStateTone(mergeRequest.state)}>{formatMergeRequestState(mergeRequest.state, t)}</Tag>
      {mergeRequest.draft ? <Tag icon={<EditNoteRoundedIcon />}>{t('mergeRequest.summary.draft')}</Tag> : null}
      <Meta><span className={styles.author}><GitLabUserLink user={mergeRequest.author} /></span></Meta>
      <RelativeTime prefix={t('mergeRequest.common.updated')} value={mergeRequest.updatedAt} />
      <Tooltip content={`${mergeRequest.sourceBranch} → ${mergeRequest.targetBranch}`}><Meta className={styles.branches} mono truncate>{mergeRequest.sourceBranch} → {mergeRequest.targetBranch}</Meta></Tooltip>
      {mergeRequest.headSha ? <Tooltip describes content={t('mergeRequest.summary.copyHeadSha')}><Chip icon={<ContentCopyRoundedIcon />} mono onClick={() => void onCopyHeadSha(mergeRequest.headSha ?? '')}>{shortSha(mergeRequest.headSha)}</Chip></Tooltip> : null}
      {mergeRequest.pipeline ? <PipelineStatus status={mergeRequest.pipeline.status} /> : null}
      {approvedBy.length ? <StateIcon count={approvedBy.length} icon={myApproved ? <ThumbUpRoundedIcon /> : <ThumbUpOutlinedIcon />} label={t('mergeRequest.common.approvedBy', { count: approvedBy.length, names: formatNames(approvedBy.map((user) => user.name)) })} tone="success" /> : null}
      <MergeStatusText view={view} onOpen={onOpenMerge} />
    </Row>
    {/* A name leads to that person's screen, as the author's does above. Only the pencil changes who is assigned or
        reviews. */}
    <Row className={styles.people}>
      {([['assignees', 'mergeRequest.people.assignees', 'mergeRequest.summary.changeAssignees'], ['reviewers', 'mergeRequest.people.reviewers', 'mergeRequest.summary.changeReviewers']] as const).map(([field, role, change]) => (
        <Row key={field} className={styles.editablePerson} gap={4}>
          <Meta className={styles.person}><span className={styles.role}>{t(role)}</span>{mergeRequest[field]?.length ? <GitLabUserLinks users={mergeRequest[field]} /> : t('mergeRequest.common.none')}</Meta>
          <Tooltip content={t(change)}><span><IconButton disabled={peopleDisabled} label={t(change)} onClick={() => onEditPeople(field)} size="sm"><EditOutlinedIcon /></IconButton></span></Tooltip>
        </Row>
      ))}
    </Row>
  </>
})
