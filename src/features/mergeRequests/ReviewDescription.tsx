import { ReadView } from '../../components/ReadView'
import { useReviewCommands } from './MergeRequestController'
import { useMemo } from 'react'
import { ReactionBar } from '../../components/ReactionBar'
import { useT } from '../../i18n/useT'
import type { AwardEmoji, GitLabUser, MergeRequest } from '../../types/gitlab'
import { MergeRequestDescription } from './MergeRequestDescription'
import styles from './MergeRequestDetail.module.css'
import { StatusText } from '../../ui/Text'

interface ReviewDescriptionProps {
  approvalsError: Error | null
  approvalsLoading: boolean
  approvedBy: GitLabUser[]
  currentUserId: string
  description: string
  descriptionEdit: { body: string; expected: string } | null
  editDisabled: boolean
  mergeRequest: MergeRequest
  mrAwards: AwardEmoji[] | null
  mrAwardsError: Error | null
  mrAwardsLoading: boolean
  reactionsDisabled: boolean
}

/** The description at the top of the discussion, with the MR's own reactions. */
export function ReviewDescription({ approvalsError, approvalsLoading, approvedBy, currentUserId, description, descriptionEdit, editDisabled, mergeRequest, mrAwards, mrAwardsError, mrAwardsLoading, reactionsDisabled }: ReviewDescriptionProps) {
  const t = useT()
  const { onCancelEdit, onChangeEdit, onEditDetail, onRerequestReview, onSaveEdit, onStartEdit, onToggleReaction, onUploadAttachment } = useReviewCommands()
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
  return <MergeRequestDescription approvedBy={approvedBy} approvalsError={approvalsError} approvalsLoading={approvalsLoading} description={description} descriptionEdit={descriptionEdit} editDisabled={editDisabled} mergeRequest={mergeRequest} onCancelEdit={onCancelEdit} onChangeEdit={onChangeEdit} onEditDetail={onEditDetail} onRerequestReview={onRerequestReview} onSaveEdit={onSaveEdit} onStartEdit={onStartEdit} onUploadAttachment={onUploadAttachment} reactions={reactions} />
}

const noAwards: AwardEmoji[] = []
