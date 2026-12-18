import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useConfirm } from '../../components/feedbackContext'
import { useT } from '../../i18n/useT'
import { createRequestId, normalizeGitLabError, queryGitLab } from '../../lib/gitlab'
import type { GitLabAction, GitLabQuery, MergeRequest, NoteAwardsQuery } from '../../types/gitlab'
import { useConnection } from '../connections/connectionContext'
import { useReview } from './MergeRequestController'
import { gitLabQueryKey } from '../shared/useGitLabQuery'
import { useAction } from '../../components/useAction'
import { reviewActions } from './reviewActions'

export function useWriteVerification(mergeRequest: MergeRequest, newestPages: number[], noteAwardsQuery: NoteAwardsQuery | null) {
  const { session } = useConnection()
  const { projectId: resourceId, iid } = mergeRequest
  const { currentQuery, mutation } = useReview()
  const t = useT()
  const queryClient = useQueryClient()
  const confirm = useConfirm()
  const [verificationError, setVerificationError] = useState<string | null>(null)
  const [verified, setVerified] = useState<{ receiptId: string | null; action: GitLabAction } | null>(null)
  const { busy: verifyingUnknown, run: runVerifyingUnknown } = useAction()
  const verificationReady = Boolean(verified && verified.receiptId === mutation.receiptId && verified.action === mutation.unknownAction)
  const retryUnknownReceipt = async () => {
    if (verifyingUnknown) return
    return await runVerifyingUnknown(async () => {
      await mutation.retryLookup()
    })
  }

  const acknowledgeVerifiedOutcome = async () => {
    if (verifyingUnknown || !verificationReady || !verified) return
    return await runVerifyingUnknown(async () => {
      const success = await mutation.reset(verified.receiptId)
      if (success) setVerified(null)
    })
  }

  const verifyUnknownOutcome = async () => {
    if (!session || !mutation.unknownAction || verifyingUnknown) return
    const unknownAction = mutation.unknownAction
    setVerificationError(null)
    setVerified(null)
    const queries: GitLabQuery[] = [currentQuery]
    const verification = reviewActions[unknownAction.kind].verify
    switch (verification) {
      case 'discussion':
        // An applied suggestion shows as applied in its thread and moves the MR head above.
        queries.push(...(newestPages.length ? newestPages : [1]).map((page): GitLabQuery => ({ iid, kind: 'discussions', page, projectId: resourceId })))
        break
      case 'drafts':
        queries.push({ iid, kind: 'drafts', page: 1, projectId: resourceId })
        break
      case 'approvals':
        queries.push({ iid, kind: 'approvals', projectId: resourceId })
        break
      case 'attachment':
        // Project uploads do not appear in MR discussions until commented.
        // Require the user to inspect the project on GitLab before unlocking.
        if (!await confirm({ cancelLabel: t('mergeRequest.unknownWrite.attachmentNotChecked'), confirmLabel: t('mergeRequest.unknownWrite.attachmentChecked'), message: t('mergeRequest.unknownWrite.attachmentMessage'), title: t('mergeRequest.unknownWrite.attachmentTitle') })) {
          return
        }
        break
      case 'mr': break
      case 'awards':
        if (unknownAction.kind !== 'addAward' && unknownAction.kind !== 'removeAward') return
        if (!unknownAction.noteId) queries.push({ iid, kind: 'mrAwards', projectId: resourceId })
        else if (noteAwardsQuery) queries.push(noteAwardsQuery)
        else if (mergeRequest.projectPath) queries.push({ iid, kind: 'noteAwards', projectPath: mergeRequest.projectPath, sinceNoteId: unknownAction.noteId })
        else queries.push(...(newestPages.length ? newestPages : [1]).map((page): GitLabQuery => ({ iid, kind: 'discussions', page, projectId: resourceId })))
        break
      case 'todos':
        queries.push({ kind: 'todos', page: 1 })
        break
      case 'pipelines':
        // The pipelines tab shows the newest pipelines and their states.
        queries.push({ iid, kind: 'mrPipelines', page: 1, projectId: resourceId })
        break
    }
    return await runVerifyingUnknown(async () => {
      try {
        const keys = queries.map((query) => gitLabQueryKey(session.id, query))
        await Promise.all(keys.map((queryKey) => queryClient.cancelQueries({ exact: true, queryKey })))
        const snapshots = await Promise.all(queries.map((query, index) => queryGitLab({
          mode: 'network',
          query,
          requestId: createRequestId(`verify-${index}`),
          sessionId: session.id,
        })))
        if (snapshots.some((snapshot) => !snapshot)) {
          setVerificationError(t('mergeRequest.unknownWrite.refetchFailed'))
          return
        }
        // Make the confirmed response visible before enabling acknowledgement;
        // another background refresh must not leave the old snapshot on screen.
        snapshots.forEach((snapshot, index) => queryClient.setQueryData(keys[index], { error: null, snapshot }))
        setVerified({ receiptId: mutation.receiptId, action: unknownAction })
      } catch (caught) {
        setVerificationError(normalizeGitLabError(caught).message)
      }
    })
  }

  return {
    verificationError, setVerificationError, verifyingUnknown, verificationReady,
    retryUnknownReceipt, acknowledgeVerifiedOutcome, verifyUnknownOutcome,
  }
}
