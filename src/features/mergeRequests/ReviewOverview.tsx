import { ReadView } from '../../components/ReadView'
import { useReviewCommands } from './MergeRequestController'
import { useMemo } from 'react'
import { ReactionBar } from '../../components/ReactionBar'
import { useT } from '../../i18n/useT'
import type { AwardEmoji, GitLabUser, MergeRequest } from '../../types/gitlab'
import { type MergeView } from './mergeActions'
import { MergePanel } from './MergePanel'
import { OverviewTab } from './MergeRequestOverviewTab'
import styles from './MergeRequestDetail.module.css'
import { StatusText } from '../../ui/Text'


interface ReviewOverviewProps {
  view: MergeView
  approvalsError: Error | null
  approvalsLoading: boolean
  approvedBy: GitLabUser[]
  canApprove: boolean
  currentUserId: string
  description: string
  descriptionEdit: { body: string; expected: string } | null
  editDisabled: boolean
  mergeDisabled: boolean
  mergeFocusRequested: boolean
  mergePanelKey: string
  mergeRequest: MergeRequest
  mrAwards: AwardEmoji[] | null
  mrAwardsError: Error | null
  mrAwardsLoading: boolean
  reactionsDisabled: boolean
}

export function ReviewOverview({ view, approvalsError, approvalsLoading, approvedBy, canApprove, currentUserId, description, descriptionEdit, editDisabled, mergeDisabled, mergeFocusRequested, mergePanelKey, mergeRequest, mrAwards, mrAwardsError, mrAwardsLoading, reactionsDisabled }: ReviewOverviewProps) {
  const t = useT()
  const { onCancelAutoMerge, onCancelEdit, onChangeEdit, onMerge, onRerequestReview, onResolveMerge,
    onSaveEdit, onStartEdit, onToggleReaction, onUploadAttachment, onMergeFocused } = useReviewCommands()
  const mergePanel = useMemo(() => mergeRequest.state === 'opened'
    ? <MergePanel view={view} canApprove={canApprove} disabled={mergeDisabled} focusRequested={mergeFocusRequested} key={mergePanelKey} mergeRequest={mergeRequest} onCancelAutoMerge={onCancelAutoMerge} onFocused={onMergeFocused} onMerge={onMerge} onResolve={onResolveMerge} />
    : null, [view, canApprove, mergeDisabled, mergeFocusRequested, mergePanelKey, mergeRequest, onCancelAutoMerge, onMerge, onMergeFocused, onResolveMerge])
  const reactions = useMemo(() => (
    <div className={styles.reactions}>
      <ReactionBar awards={mrAwards ?? noAwards} currentUserId={currentUserId} disabled={reactionsDisabled} label={t('mergeRequest.reactions.mrLabel')} onToggle={onToggleReaction} />
      <ReadView state={{ data: mrAwards, error: mrAwardsError }}
        loading={mrAwardsLoading ? <StatusText as="span" role="status" size="sm">{t('mergeRequest.reactions.loading')}</StatusText> : undefined}
        warning={error => <StatusText as="span" size="sm" tone="muted">{t('mergeRequest.reactions.refreshFailed', { error: error.message })}</StatusText>}
        failed={error => <StatusText as="span" size="sm" tone="danger">{t('mergeRequest.reactions.loadFailed', { error: error.message })}</StatusText>}>
        {() => null}
      </ReadView>
    </div>
  ), [currentUserId, mrAwards, mrAwardsError, mrAwardsLoading, onToggleReaction, reactionsDisabled, t])
  return <OverviewTab approvedBy={approvedBy} approvalsError={approvalsError} approvalsLoading={approvalsLoading} description={description} descriptionEdit={descriptionEdit} editDisabled={editDisabled} mergePanel={mergePanel} mergeRequest={mergeRequest} onCancelEdit={onCancelEdit} onChangeEdit={onChangeEdit} onRerequestReview={onRerequestReview} onSaveEdit={onSaveEdit} onStartEdit={onStartEdit} onUploadAttachment={onUploadAttachment} reactions={reactions} />
}

const noAwards: AwardEmoji[] = []
