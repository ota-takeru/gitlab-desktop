import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react'
import { useScreenActive } from '../../app/stack/context'
import { useNotify, type ConfirmOptions } from '../../components/feedbackContext'
import { useAction } from '../../components/useAction'
import { useT } from '../../i18n/useT'
import { shortSha } from '../../lib/format'
import type { GitLabAction, MergeRequest } from '../../types/gitlab'
import { useConnection } from '../connections/connectionContext'
import { isOwner, mergeStatusPending, titleWithDraft } from './mergeActions'

/** After a rebase is accepted, the MR is read again this often while GitLab works on it. */
const REBASE_POLL_MS = 5_000
/** A rebase still running after this many reads is left to the normal refresh. */
const REBASE_POLL_LIMIT = 12
/** While GitLab works out whether the MR can merge, which usually takes seconds, the MR is read again this often. */
const STATUS_POLL_MS = 3_000
/** A check still running after this many reads is left to the normal refresh. */
const STATUS_POLL_LIMIT = 10

export interface MergeOptions {
  sha: string
  autoMerge: boolean
  squash: boolean
  removeSourceBranch: boolean
  mergeCommitMessage?: string
  squashCommitMessage?: string
}


interface Options {
  mergeRequest: MergeRequest
  confirm: (options: ConfirmOptions) => Promise<boolean>
  onRun: (action: GitLabAction, confirmed?: boolean) => Promise<boolean>
  onRefresh: () => void
  /** The MR is being read now. */
  refreshing: boolean
}

export type MergeActions = ReturnType<typeof useMergeActions>

/** The controller keeps the header and the overview on the same write lock. */
export function useMergeActions({ mergeRequest, confirm, onRefresh, onRun, refreshing }: Options) {
  const t = useT()
  const notify = useNotify()
  const { session } = useConnection()
  const active = useScreenActive()
  const { busy, run: execute } = useAction()
  const target = { iid: mergeRequest.iid, projectId: mergeRequest.projectId }
  const latestHeadRef = useRef(mergeRequest.headSha)
  useEffect(() => { latestHeadRef.current = mergeRequest.headSha }, [mergeRequest.headSha])

  // A pre-rebase snapshot can still say false just after the write. Wait for a
  // subsequent MR read before reporting completion. The interval only reads.
  const [started, setStarted] = useState<number | null>(null)
  const client = useQueryClient()
  const key = useMemo(() => ['rebaseProgress', session?.id, target.projectId, target.iid, started],
    [session?.id, started, target.projectId, target.iid])
  const poll = useQuery<MergeRequest | null | 'done'>({
    queryKey: key,
    enabled: query => active && started !== null && query.state.data !== 'done',
    structuralSharing: false,
    initialData: null,
    staleTime: Infinity,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    refetchInterval: query => query.state.dataUpdateCount < REBASE_POLL_LIMIT ? REBASE_POLL_MS : false,
    queryFn: () => {
      onRefresh()
      return mergeRequest
    },
  })
  useEffect(() => {
    if (started === null || !poll.data || poll.data === 'done' || poll.data === mergeRequest || mergeRequest.rebaseInProgress !== false) return
    if (client.getQueryData(key) !== poll.data) return
    client.setQueryData(key, 'done')
    if (mergeRequest.mergeError) notify({ message: t('mergeRequest.rebase.failed', { error: mergeRequest.mergeError }), severity: 'error' })
    else notify({ message: t('mergeRequest.rebase.done'), severity: 'success' })
  }, [client, key, mergeRequest, notify, poll.data, started, t])

  // Marking ready, a rebase or a push makes GitLab check again, and the merge button waits for the answer.
  const statusPending = active && mergeStatusPending(mergeRequest)
  const readStatus = useEffectEvent(() => { if (!refreshing && document.visibilityState === 'visible') onRefresh() })
  useEffect(() => {
    if (!statusPending) return
    let reads = 0
    const timer = globalThis.setInterval(() => {
      reads += 1
      if (reads >= STATUS_POLL_LIMIT) globalThis.clearInterval(timer)
      readStatus()
    }, STATUS_POLL_MS)
    return () => globalThis.clearInterval(timer)
  }, [mergeRequest.headSha, statusPending, target.iid, target.projectId])

  const submit = async (action: GitLabAction, success: string, confirmed: boolean, celebrate = false) => {
    return await execute(async () => {
      const ok = await (confirmed ? onRun(action, true) : onRun(action))
      if (ok) notify({ celebrate, message: success, severity: 'success' })
      return ok
    }) ?? false
  }

  const run = (action: GitLabAction, success: string) => submit(action, success, true)
  const setState = async (stateEvent: 'close' | 'reopen') => {
    const closing = stateEvent === 'close'
    if (!await confirm({
      confirmLabel: closing ? t('mergeRequest.state.closeConfirm') : t('mergeRequest.state.reopenConfirm'),
      destructive: closing,
      message: closing ? t('mergeRequest.state.closeMessage') : t('mergeRequest.state.reopenMessage'),
      title: closing ? t('mergeRequest.state.closeTitle', { iid: mergeRequest.iid }) : t('mergeRequest.state.reopenTitle', { iid: mergeRequest.iid }),
    })) return
    await run({ ...target, kind: 'setState', stateEvent }, closing ? t('mergeRequest.state.closed') : t('mergeRequest.state.reopened'))
  }
  const cancelAutoMerge = async () => {
    if (!await confirm({ confirmLabel: t('mergeRequest.autoMerge.cancel'), message: t('mergeRequest.autoMerge.cancelMessage'), title: t('mergeRequest.autoMerge.cancelTitle') })) return
    await run({ ...target, kind: 'cancelAutoMerge' }, t('mergeRequest.autoMerge.canceled'))
  }
  const rebase = async () => {
    if (!mergeRequest.headSha) return
    if (!await confirm({ confirmLabel: t('mergeRequest.rebase.confirm'), message: t('mergeRequest.rebase.message', { sha: shortSha(mergeRequest.headSha), source: mergeRequest.sourceBranch, target: mergeRequest.targetBranch }), title: t('mergeRequest.rebase.title') })) return
    if (await run({ ...target, kind: 'rebase', sha: mergeRequest.headSha }, t('mergeRequest.rebase.started'))) setStarted(Date.now())
  }
  const toggleDraft = async () => {
    // The user's own MR is marked ready at once: it is the step the header names, and the menu makes it Draft again.
    const asks = !mergeRequest.draft || !isOwner(mergeRequest, session?.user.id)
    if (asks && !await confirm(mergeRequest.draft
      ? { confirmLabel: t('mergeRequest.draft.markReady'), message: t('mergeRequest.draft.readyMessage'), title: t('mergeRequest.draft.readyTitle', { iid: mergeRequest.iid }) }
      : { confirmLabel: t('mergeRequest.draft.markDraft'), message: t('mergeRequest.draft.draftMessage'), title: t('mergeRequest.draft.draftTitle', { iid: mergeRequest.iid }) })) return
    await run({ ...target, expectedTitle: mergeRequest.title, kind: 'setTitle', title: titleWithDraft(mergeRequest.title, !mergeRequest.draft) }, mergeRequest.draft ? t('mergeRequest.draft.markedReady') : t('mergeRequest.draft.markedDraft'))
  }
  const requestChanges = async () => {
    if (!mergeRequest.projectPath) return
    if (!await confirm({ confirmLabel: t('mergeRequest.requestChanges.confirm'), message: t('mergeRequest.requestChanges.message'), title: t('mergeRequest.requestChanges.title') })) return
    await run({ ...target, kind: 'requestChanges', projectPath: mergeRequest.projectPath }, t('mergeRequest.requestChanges.done'))
  }

  /** Sent as it is: the merge dialog has shown what is merged and is the confirmation. */
  const merge = async (options: MergeOptions) => {
    // A head that moved while the dialog was open is not the one the user just agreed to.
    if (latestHeadRef.current !== options.sha) {
      notify({ message: t('mergeRequest.mergeDialog.headChanged'), severity: 'warning' })
      return false
    }
    const ok = await submit({ ...target, kind: 'merge', ...options }, options.autoMerge ? t('mergeRequest.mergeDialog.autoMergeSet') : t('mergeRequest.mergeDialog.merged'), true, !options.autoMerge)
    // A refused merge means what was shown is out of date; the dialog then shows why from GitLab's current state.
    if (!ok) onRefresh()
    return ok
  }
  return { busy, run: (action: GitLabAction, success: string) => submit(action, success, false), setState, cancelAutoMerge, rebase, toggleDraft, requestChanges, merge }
}
