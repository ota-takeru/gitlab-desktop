import { currentLocale, translate, type MessageKey } from '../../i18n/i18n'
import type { Approvals, MergeCheck, MergeRequest } from '../../types/gitlab'
import { draftPrefix } from './listTitle'

/** GitLab's `detailed_merge_status` values, in the words the merge controls show. */
const mergeStatusLabels: Record<string, MessageKey> = {
  approvals_syncing: 'mergeRequest.mergeStatus.approvalsSyncing',
  checking: 'mergeRequest.mergeStatus.checking',
  ci_must_pass: 'mergeRequest.mergeStatus.ciMustPass',
  ci_still_running: 'mergeRequest.mergeStatus.ciStillRunning',
  commits_status: 'mergeRequest.mergeStatus.commitsStatus',
  conflict: 'mergeRequest.mergeStatus.conflict',
  discussions_not_resolved: 'mergeRequest.mergeStatus.discussionsNotResolved',
  draft_status: 'mergeRequest.mergeStatus.draftStatus',
  jira_association_missing: 'mergeRequest.mergeStatus.jiraAssociationMissing',
  locked_lfs_files: 'mergeRequest.mergeStatus.lockedLfsFiles',
  locked_paths: 'mergeRequest.mergeStatus.lockedPaths',
  merge_request_blocked: 'mergeRequest.mergeStatus.mergeRequestBlocked',
  merge_time: 'mergeRequest.mergeStatus.mergeTime',
  mergeable: 'mergeRequest.mergeStatus.mergeable',
  missing_linked_work_item: 'mergeRequest.mergeStatus.missingLinkedWorkItem',
  need_rebase: 'mergeRequest.mergeStatus.needRebase',
  not_approved: 'mergeRequest.mergeStatus.notApproved',
  not_open: 'mergeRequest.mergeStatus.notOpen',
  preparing: 'mergeRequest.mergeStatus.preparing',
  requested_changes: 'mergeRequest.mergeStatus.requestedChanges',
  security_policy_pipeline_check: 'mergeRequest.mergeStatus.securityPolicyPipelineCheck',
  security_policy_violations: 'mergeRequest.mergeStatus.securityPolicyViolations',
  status_checks_must_pass: 'mergeRequest.mergeStatus.statusChecksMustPass',
  title_regex: 'mergeRequest.mergeStatus.titleRegex',
  unchecked: 'mergeRequest.mergeStatus.unchecked',
}

/** Statuses GitLab is still working out; reloading later gives the answer. */
const transientStatuses = new Set(['approvals_syncing', 'checking', 'preparing', 'unchecked'])
/** GitLab is still working out whether the MR can merge, and this user could merge it. */
export function mergeStatusPending(mergeRequest: MergeRequest): boolean {
  return mergeRequest.state === 'opened' && !mergeRequest.autoMerge && !mergeRequest.rebaseInProgress && mergeRequest.canMerge === true
    && transientStatuses.has(mergeRequest.detailedMergeStatus ?? '')
}

/** Statuses where only the pipeline stands between the MR and a merge. */
const pipelineStatuses = new Set(['mergeable', 'ci_must_pass', 'ci_still_running'])
const activePipelineStatuses = new Set(['created', 'pending', 'preparing', 'running', 'scheduled', 'waiting_for_resource'])

function statusLabel(status: string, t: typeof translate): string {
  const label = mergeStatusLabels[status]
  return label ? t(label) : t('mergeRequest.readiness.statusUnknown', { status })
}

export interface MergeReadiness {
  /** GitLab says it can merge now. */
  canMerge: boolean
  /** A pipeline is running and nothing else blocks, so it can merge when it succeeds. */
  canAutoMerge: boolean
  /** What GitLab says, or why the client cannot tell. */
  summary: string
  tone: 'success' | 'warning' | 'info'
}

/**
 * Whether the merge controls may offer a merge. Only GitLab's own
 * `detailed_merge_status` allows it; anything the client cannot read is shown
 * as unknown rather than guessed from other fields.
 */
export function mergeReadiness(mergeRequest: MergeRequest, t = translate): MergeReadiness {
  const blocked = (summary: string, tone: MergeReadiness['tone'] = 'warning'): MergeReadiness => ({ canAutoMerge: false, canMerge: false, summary, tone })
  if (mergeRequest.state !== 'opened') return blocked(t('mergeRequest.mergeStatus.notOpen'), 'info')
  if (mergeRequest.autoMerge) return blocked(t('mergeRequest.readiness.autoMergeSet'), 'info')
  if (mergeRequest.rebaseInProgress) return blocked(t('mergeRequest.readiness.rebasing'), 'info')
  if (mergeRequest.canMerge === false) return blocked(t('mergeRequest.readiness.noPermission'), 'info')
  const status = mergeRequest.detailedMergeStatus
  if (!status) return blocked(t('mergeRequest.readiness.statusUnavailable'))
  const summary = statusLabel(status, t)
  if (mergeRequest.canMerge !== true) return blocked(mergeRequest.canMerge == null ? t('mergeRequest.readiness.permissionUnknown') : summary)
  const pipelineActive = activePipelineStatuses.has(mergeRequest.pipeline?.status ?? '')
  const canAutoMerge = pipelineActive && pipelineStatuses.has(status)
  if (status === 'mergeable') return { canAutoMerge, canMerge: true, summary, tone: 'success' }
  return { canAutoMerge, canMerge: false, summary, tone: transientStatuses.has(status) || canAutoMerge ? 'info' : 'warning' }
}

/** A rebase helps when GitLab asks for one or the source branch is behind. */
export function canRebase(mergeRequest: MergeRequest): boolean {
  return mergeRequest.state === 'opened' && !mergeRequest.rebaseInProgress && Boolean(mergeRequest.headSha)
    && (mergeRequest.detailedMergeStatus === 'need_rebase' || (mergeRequest.divergedCommitsCount ?? 0) > 0)
}

/** The one step the merge dialog offers next to what stops a merge. */
export type MergeResolution = 'approve' | 'markReady' | 'openDiscussion' | 'openInGitLab' | 'openPipelines' | 'rebase'

/** What can be done in the client about a status; every other blocking status is settled in GitLab. */
const statusResolutions: Record<string, MergeResolution> = {
  ci_must_pass: 'openPipelines',
  ci_still_running: 'openPipelines',
  discussions_not_resolved: 'openDiscussion',
  draft_status: 'markReady',
  need_rebase: 'rebase',
  not_approved: 'approve',
  requested_changes: 'openDiscussion',
  security_policy_pipeline_check: 'openPipelines',
}

/** The step that removes what stops this user merging, or null when there is none to take. */
export function mergeResolution(mergeRequest: MergeRequest): MergeResolution | null {
  if (mergeRequest.state !== 'opened' || mergeRequest.autoMerge || mergeRequest.rebaseInProgress || mergeRequest.canMerge !== true) return null
  const status = mergeRequest.detailedMergeStatus
  if (status === 'mergeable' || (status && transientStatuses.has(status))) return null
  return (status && statusResolutions[status]) || 'openInGitLab'
}

export interface MergeBlocker {
  identifier: string
  label: string
  /** The step that settles it, or null when one above it in the dialog is the same. */
  resolution: MergeResolution | null
}

/** What stops the merge besides the reason `detailed_merge_status` gives: GitLab names only one there. */
export function otherBlockers(mergeRequest: MergeRequest, checks: MergeCheck[], t = translate): MergeBlocker[] {
  const status = mergeRequest.detailedMergeStatus
  // The status tells a running pipeline from a failed one; the check does not.
  const main = status === 'ci_still_running' ? 'ci_must_pass' : status
  const offered = new Set([mergeResolution(mergeRequest)])
  return checks.filter(check => check.status === 'failed' && check.identifier !== main).map(({ identifier }) => {
    const resolution = statusResolutions[identifier] ?? 'openInGitLab'
    const repeated = offered.has(resolution)
    offered.add(resolution)
    return { identifier, label: statusLabel(identifier, t), resolution: repeated ? null : resolution }
  })
}

/** Whether this user moves the MR on: its author, or an assignee who is not asked to review it. */
export function isOwner(mr: MergeRequest, me: string | undefined): boolean {
  if (!me) return false
  return mr.author.id === me || Boolean(mr.assignees?.some(user => user.id === me)) && !mr.reviewers?.some(user => user.id === me)
}

export type MergeView = ReturnType<typeof mergeView>

/** The header and overview share the decision about the next step and its priority. */
export function mergeView(mr: MergeRequest, approvals: Approvals | null | undefined, me: string | undefined, t = translate) {
  const status = mergeReadiness(mr, t)
  const opened = mr.state === 'opened'
  const isReviewer = Boolean(me && mr.reviewers?.some(user => user.id === me))
  const myApproved = Boolean(me && approvals?.approvedBy?.some(user => user.id === me))
  const owner = isOwner(mr, me)
  const behind = canRebase(mr)
  const step = nextStep(mr, owner, behind)
  const canSendMerge = status.canMerge || status.canAutoMerge
  const primary = step === 'markReady' ? 'markReady' as const
    : canSendMerge && (owner || myApproved || !isReviewer) ? 'merge' as const
      // Approving is what a reviewer is here for, not what moves the user's own MR on.
      : myApproved || owner ? null : 'approve' as const
  const resolution = mergeResolution(mr)
  return {
    opened, isReviewer, myApproved, status,
    /** The one header button that follows the MR's state. */
    step,
    /** The one button of the header that stands out. */
    primary,
    /** The owner reads what stops the merge without a tooltip; the Draft tag already says so for a Draft. */
    showReason: opened && owner && !mr.draft && !canSendMerge,
    menu: { rebase: behind && step !== 'rebase', close: opened, toggleDraft: opened && step !== 'markReady' },
    dialog: {
      resolution: resolution === 'rebase' && !behind ? null
        // Marking ready needs no permission to merge.
        : resolution === null && step === 'markReady' && !mr.rebaseInProgress ? 'markReady' as const : resolution,
      /** GitLab gives one reason in the MR; its checks are read for the rest. */
      listOthers: resolution !== null,
      showBehind: behind && mr.detailedMergeStatus !== 'need_rebase' && (mr.divergedCommitsCount ?? 0) > 0,
      /** The merge buttons, disabled while something stops the merge. */
      showMerge: mr.canMerge === true && !mr.autoMerge,
      /** Only for a merge that can be sent, or may be in a moment: the options go with it. */
      showOptions: canSendMerge || mergeStatusPending(mr),
    },
  }
}

function nextStep(mr: MergeRequest, owner: boolean, behind: boolean) {
  if (mr.state === 'closed') return 'reopen' as const
  if (mr.state !== 'opened') return null
  if (mr.autoMerge) return 'cancelAutoMerge' as const
  if (mr.draft && owner) return 'markReady' as const
  if (behind && mr.detailedMergeStatus === 'need_rebase') return 'rebase' as const
  return 'merge' as const
}

/** The title that makes an MR Draft or ready, the way GitLab reads titles. */
export function titleWithDraft(title: string, draft: boolean): string {
  let ready = title
  while (draftPrefix.test(ready)) ready = ready.replace(draftPrefix, '')
  return draft ? `Draft: ${ready}` : ready
}

/** The title to send for text edited without the Draft prefix, or null when nothing would be left of it. A Draft stays one. */
export function editedTitle(mergeRequest: Pick<MergeRequest, 'draft'>, text: string): string | null {
  const title = mergeRequest.draft ? titleWithDraft(text, false).trim() : text.trim()
  if (!title) return null
  return mergeRequest.draft ? titleWithDraft(title, true) : title
}

/** People's names as one list in the current language, such as 「A、B」. */
export function formatNames(names: string[]): string {
  return new Intl.ListFormat(currentLocale(), { type: 'conjunction' }).format(names)
}
