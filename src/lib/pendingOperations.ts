import { translate } from '../i18n/i18n'
import { call } from './gitlab'
import { isTauri } from './runtime'
import type { GitLabAction } from '../types/gitlab'

export interface PendingOperationLookup {
  sessionId: string
  projectId: string
  iid: string
}

export interface PendingOperation {
  id: string
  action: GitLabAction
  startedAt: number
}

/**
 * Reads the native receipt for a resource. Memory-only preview resources do
 * not have a durable receipt and are handled by the mutation registry.
 */
export async function getPendingOperation(input: PendingOperationLookup): Promise<PendingOperation | null> {
  if (!isTauri()) return null
  const value = await call<unknown>('get_pending_operation', { ...input })
  return value === null ? null : parsePendingOperation(value)
}

/**
 * A receipt is acknowledged only after the user has verified the result.
 * Native code compares the complete receipt id while holding its mutation
 * lock, so an old UI cannot acknowledge a newer operation.
 */
export async function acknowledgePendingOperation(input: PendingOperationLookup & { receiptId: string }): Promise<void> {
  if (!isTauri()) return
  await call<void>('acknowledge_pending_operation', { ...input })
}

function parsePendingOperation(value: unknown): PendingOperation {
  if (!value || typeof value !== 'object') throw new Error(translate('common.gitlab.invalidPendingOperation'))
  const candidate = value as { id?: unknown; action?: unknown; startedAt?: unknown }
  if (typeof candidate.id !== 'string' || !candidate.id || !Number.isFinite(candidate.startedAt) || !isGitLabAction(candidate.action)) {
    throw new Error(translate('common.gitlab.invalidPendingOperation'))
  }
  return { action: candidate.action, id: candidate.id, startedAt: candidate.startedAt as number }
}

const receiptKinds = {
  comment: true,
  reply: true,
  editNote: true,
  deleteNote: true,
  resolve: true,
  saveDraft: true,
  editDraft: true,
  deleteDraft: true,
  publishDraft: true,
  approve: true,
  unapprove: true,
  setAssignees: true,
  setReviewers: true,
  uploadAttachment: true,
  setDescription: true,
  addAward: true,
  removeAward: true,
  markTodoDone: true,
  retryJob: true,
  cancelJob: true,
  playJob: true,
  retryPipeline: true,
  cancelPipeline: true,
  merge: true,
  cancelAutoMerge: true,
  rebase: true,
  setState: true,
  setTitle: true,
  setLabels: true,
  setMilestone: true,
  requestChanges: true,
  rerequestReview: true,
  applySuggestions: true,
} satisfies Record<GitLabAction['kind'], true>

function isGitLabAction(value: unknown): value is GitLabAction {
  if (!value || typeof value !== 'object') return false
  const candidate = value as { kind?: unknown; projectId?: unknown; iid?: unknown }
  return typeof candidate.kind === 'string' && Object.hasOwn(receiptKinds, candidate.kind) && typeof candidate.projectId === 'string' && typeof candidate.iid === 'string'
}
