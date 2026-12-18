import type { translate } from '../../i18n/i18n'
import type { GitLabAction } from '../../types/gitlab'

// A read can help the user check an outcome. Matching text alone never proves a write succeeded.
export const reviewActions = {
  comment: { label: 'comment', verify: 'discussion' },
  reply: { label: 'reply', verify: 'discussion' },
  editNote: { label: 'editNote', verify: 'discussion' },
  deleteNote: { label: 'deleteNote', verify: 'discussion' },
  resolve: { label: 'resolve', verify: 'discussion' },
  saveDraft: { label: 'saveDraft', verify: 'drafts' },
  editDraft: { label: 'editDraft', verify: 'drafts' },
  deleteDraft: { label: 'deleteDraft', verify: 'drafts' },
  publishDraft: { label: 'publishDraft', verify: 'drafts' },
  approve: { label: 'approve', verify: 'approvals' },
  unapprove: { label: 'unapprove', verify: 'approvals' },
  setAssignees: { label: 'setAssignees', verify: 'mr' },
  setReviewers: { label: 'setReviewers', verify: 'mr' },
  setDescription: { label: 'setDescription', verify: 'mr' },
  merge: { label: 'merge', verify: 'mr' },
  cancelAutoMerge: { label: 'cancelAutoMerge', verify: 'mr' },
  rebase: { label: 'rebase', verify: 'mr' },
  setState: { label: 'reopen', verify: 'mr' },
  setTitle: { label: 'setTitle', verify: 'mr' },
  setLabels: { label: 'setLabels', verify: 'mr' },
  setMilestone: { label: 'setMilestone', verify: 'mr' },
  requestChanges: { label: 'requestChanges', verify: 'mr' },
  rerequestReview: { label: 'rerequestReview', verify: 'mr' },
  uploadAttachment: { label: 'uploadAttachment', verify: 'attachment' },
  addAward: { label: 'addAward', verify: 'awards' },
  removeAward: { label: 'removeAward', verify: 'awards' },
  markTodoDone: { label: 'markTodoDone', verify: 'todos' },
  retryJob: { label: 'retryJob', verify: 'pipelines' },
  cancelJob: { label: 'cancelJob', verify: 'pipelines' },
  playJob: { label: 'playJob', verify: 'pipelines' },
  retryPipeline: { label: 'retryPipeline', verify: 'pipelines' },
  cancelPipeline: { label: 'cancelPipeline', verify: 'pipelines' },
  applySuggestions: { label: 'applySuggestions', verify: 'discussion' },
} as const satisfies Record<GitLabAction['kind'], { label: string; verify: string }>

export function actionLabel(action: GitLabAction | null, t: typeof translate): string {
  if (!action) return t('mergeRequest.writeAction.unknown')
  if (action.kind === 'merge' && action.autoMerge) return t('mergeRequest.writeAction.setAutoMerge')
  if (action.kind === 'setState' && action.stateEvent === 'close') return t('mergeRequest.writeAction.close')
  return t(`mergeRequest.writeAction.${reviewActions[action.kind].label}`)
}
