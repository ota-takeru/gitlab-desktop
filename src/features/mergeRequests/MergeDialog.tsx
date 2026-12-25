import { useId, useMemo, useState } from 'react'

import { BufferedEditor } from '../../components/BufferedEditor'
import { useMergeMessage } from '../../components/editorSession'
import { useAction } from '../../components/useAction'
import { useT } from '../../i18n/useT'
import { shortSha } from '../../lib/format'
import type { MergeRequest, MrMergeChecksQuery, ProjectLookupQuery } from '../../types/gitlab'
import { Alert } from '../../ui/Alert'
import { Button } from '../../ui/Button'
import { Checkbox } from '../../ui/Checkbox'
import { Dialog, DialogActions, DialogBody, DialogTitle } from '../../ui/Dialog'
import { Field, FieldLabel } from '../../ui/Field'
import { Row } from '../../ui/Row'
import { Body, Hint, Meta, StatusText } from '../../ui/Text'
import { useConnection } from '../connections/connectionContext'
import { useGitLabQuery } from '../shared/useGitLabQuery'
import { listTitle } from './listTitle'
import { otherBlockers, type MergeResolution, type MergeView } from './mergeActions'
import styles from './MergeDialog.module.css'
import type { MergeOptions } from './useMergeActions'

export interface MergeDialogProps {
  /** Writes are locked or one is in flight. */
  disabled: boolean
  /** The current user may approve now; the approve step is offered only then. */
  canApprove: boolean
  /** Why the last write failed, shown once a merge sent from here is refused. */
  error: string | null
  view: MergeView
  mergeRequest: MergeRequest
  /** The user is neither author, assignee nor reviewer. */
  outsider: boolean
  onCancelAutoMerge: () => void
  onClose: () => void
  onMerge: (options: MergeOptions) => Promise<boolean>
  onOpenChanges: () => void
  onResolve: (resolution: MergeResolution) => void
}

/**
 * The merge of an open MR, from the header: what is merged, whether it can be and the step that gets it there, the
 * options, and the button that sends it. It is the confirmation too, so nothing asks again. Only the head it was
 * opened with is sent. A step that leads elsewhere closes it first.
 */
export function MergeDialog({ view, canApprove, disabled, error, mergeRequest, outsider, onCancelAutoMerge, onClose, onMerge, onOpenChanges, onResolve }: MergeDialogProps) {
  const t = useT()
  const { session } = useConnection()
  const { status: readiness, dialog: { listOthers, resolution, showBehind, showOptions, showMerge } } = view
  const [head] = useState(mergeRequest.headSha)
  const headMoved = head !== mergeRequest.headSha
  const [removeSourceBranch, setRemoveSourceBranch] = useState(Boolean(mergeRequest.forceRemoveSourceBranch || mergeRequest.shouldRemoveSourceBranch))
  const [squashChoice, setSquashChoice] = useState(Boolean(mergeRequest.squashOnMerge))
  const mergeMessage = useMessageChoice(mergeRequest, 'mergeMessage')
  const squashMessage = useMessageChoice(mergeRequest, 'squashMessage')
  const [refused, setRefused] = useState(false)
  const othersId = useId()
  const { busy: sending, run } = useAction()
  const projectQuery = useMemo<ProjectLookupQuery | null>(() => mergeRequest.projectPath ? { kind: 'project', path: mergeRequest.projectPath } : null, [mergeRequest.projectPath])
  const project = useGitLabQuery<ProjectLookupQuery>(session?.id ?? null, projectQuery)
  const squashOption = project.data?.squashOption
  // GitLab applies only `squash: true`, so a squash the MR or project already asks for cannot be turned off here.
  const squashFixed = squashOption === 'always' || squashOption === 'never' || (squashOption !== undefined && mergeRequest.squashOnMerge === true)
  const squash = squashOption === 'always' ? true : squashOption === 'never' ? false : squashChoice
  const squashPending = project.loading && !project.data
  const others = useOtherBlockers(mergeRequest, listOthers)
  const busy = disabled || sending
  const locked = busy || !head || headMoved

  const submit = async (autoMerge: boolean) => {
    if (locked) return
    return await run(async () => {
      setRefused(false)
      const merged = await onMerge({ autoMerge, removeSourceBranch, sha: head, squash, ...(mergeMessage.text ? { mergeCommitMessage: mergeMessage.text } : {}), ...(squash && squashMessage.text ? { squashCommitMessage: squashMessage.text } : {}) })
      if (!merged) { setRefused(true); return }
      mergeMessage.discard()
      squashMessage.discard()
      onClose()
    })
  }
  const leave = (next: () => void) => () => { onClose(); next() }

  const resolutionLabel: Record<MergeResolution, string> = {
    approve: t('mergeRequest.approval.approve'),
    markReady: t('mergeRequest.draft.markReady'),
    openDiscussion: t('mergeRequest.mergeDialog.openDiscussion'),
    openInGitLab: t('mergeRequest.common.openInGitLab'),
    openPipelines: t('mergeRequest.mergeDialog.openPipelines'),
    rebase: t('mergeRequest.menu.rebase'),
  }
  // Going to another tab or to GitLab writes nothing, so a locked client still offers it.
  const stepButton = (step: MergeResolution | null) => step === null || step === 'approve' && !canApprove ? undefined
    : <Button tone="neutral" disabled={busy && (step === 'approve' || step === 'markReady' || step === 'rebase')} onClick={leave(() => onResolve(step))}>{resolutionLabel[step]}</Button>
  const statusAction = mergeRequest.autoMerge
    ? <Button tone="neutral" disabled={busy} onClick={leave(onCancelAutoMerge)}>{t('mergeRequest.autoMerge.cancel')}</Button>
    : stepButton(resolution)

  return (
    <Dialog dismissible={!sending} onOpenChange={onClose} open>
      <DialogTitle>{t('mergeRequest.mergeDialog.title', { iid: mergeRequest.iid })}</DialogTitle>
      <DialogBody>
        <div className={styles.body}>
          <div className={styles.group}>
            <Body>{listTitle(mergeRequest)}</Body>
            <Meta>{mergeRequest.sourceBranch} → {mergeRequest.targetBranch}</Meta>
          </div>
          {outsider ? <StatusText tone="muted">{t('mergeRequest.outsider.note')}</StatusText> : null}
          {refused && error ? <Alert tone="danger">{error}</Alert> : null}
          <Alert action={statusAction} tone={readiness.tone}>{readiness.summary}</Alert>
          {headMoved ? <Alert action={<Button tone="neutral" onClick={leave(onOpenChanges)}>{t('mergeRequest.mergeDialog.openChanges')}</Button>} tone="warning">{t('mergeRequest.mergeDialog.headMoved', { sha: shortSha(mergeRequest.headSha ?? '') })}</Alert> : null}
          {others.state === 'checking' ? <Hint role="status">{t('mergeRequest.mergeDialog.othersChecking')}</Hint>
            : others.state === 'failed' ? <Hint>{t('mergeRequest.mergeDialog.othersUnknown')}</Hint>
              : others.blockers.length ? <div className={styles.others}>
                <Meta id={othersId}>{t('mergeRequest.mergeDialog.others')}</Meta>
                <ul aria-labelledby={othersId} className={styles.list}>{others.blockers.map((blocker) => (
                  <Row as="li" className={styles.blocker} gap={8} key={blocker.identifier}><Body className={styles.reason}>{blocker.label}</Body>{stepButton(blocker.resolution)}</Row>
                ))}</ul>
              </div> : null}
          {showBehind && !others.blockers.some((blocker) => blocker.resolution === 'rebase') ? <Row gap={8}>
            <StatusText>{t('mergeRequest.menu.behind', { count: mergeRequest.divergedCommitsCount ?? 0 })}</StatusText>
            <Button disabled={busy} onClick={leave(() => onResolve('rebase'))}>{t('mergeRequest.menu.rebase')}</Button>
          </Row> : null}
          {showOptions ? <>
            <Checkbox checked={removeSourceBranch} disabled={busy} onCheckedChange={setRemoveSourceBranch}>{t('mergeRequest.mergeDialog.removeSourceBranch')}</Checkbox>
            <div className={styles.group}>
              <Checkbox checked={squash} disabled={busy || squashFixed || squashPending} onCheckedChange={setSquashChoice}>{t('mergeRequest.mergeDialog.squash')}</Checkbox>
              <Hint as="span">{squashPending ? t('mergeRequest.mergeDialog.squashChecking')
                : squashOption === 'always' ? t('mergeRequest.mergeDialog.squashAlways')
                  : squashOption === 'never' ? t('mergeRequest.mergeDialog.squashNever')
                    : squashFixed ? t('mergeRequest.mergeDialog.squashRequested')
                      : project.error ? t('mergeRequest.mergeDialog.squashUnknown') : t('mergeRequest.mergeDialog.squashHint')}</Hint>
            </div>
            {squash ? <MessageChoice choice={squashMessage} disabled={busy} edit={t('mergeRequest.mergeDialog.editSquashMessage')} label={t('mergeRequest.mergeDialog.squashMessage')} /> : null}
            <MessageChoice choice={mergeMessage} disabled={busy} edit={t('mergeRequest.mergeDialog.editMessage')} label={t('mergeRequest.mergeDialog.message')} />
            {head && !headMoved ? <Hint as="span">{t('mergeRequest.mergeDialog.headNote', { sha: shortSha(head) })}</Hint> : null}
          </> : null}
        </div>
      </DialogBody>
      <DialogActions>
        <Button disabled={sending} onClick={onClose}>{showMerge ? t('mergeRequest.common.cancel') : t('mergeRequest.common.close')}</Button>
        {showMerge && readiness.canAutoMerge ? <>
          {readiness.canMerge ? <Button disabled={locked} onClick={() => void submit(false)} variant="outline">{t('mergeRequest.mergeDialog.now')}</Button> : null}
          <Button disabled={locked} onClick={() => void submit(true)} variant="solid">{t('mergeRequest.mergeDialog.submitAuto')}</Button>
        </> : showMerge ? <Button disabled={locked || !readiness.canMerge} onClick={() => void submit(false)} variant="solid">{t('mergeRequest.mergeDialog.submit')}</Button> : null}
      </DialogActions>
    </Dialog>
  )
}

const noBlockers: ReturnType<typeof otherBlockers> = []

/** The other reasons GitLab has, read each time the dialog opens: what was read before may be settled by now. */
function useOtherBlockers(mergeRequest: MergeRequest, wanted: boolean) {
  const t = useT()
  const { session } = useConnection()
  const { iid, projectPath } = mergeRequest
  const query = useMemo<MrMergeChecksQuery | null>(() => wanted && projectPath ? { iid, kind: 'mrMergeChecks', projectPath } : null, [iid, projectPath, wanted])
  const { data, error, loading, refreshing } = useGitLabQuery<MrMergeChecksQuery>(session?.id ?? null, query, { refetchOnMount: 'always', refreshIntervalMs: 60_000 })
  const [read, setRead] = useState(false)
  if (!read && query && !loading && !refreshing) setRead(true)
  if (!query) return { blockers: noBlockers, state: 'read' as const }
  if (error) return { blockers: noBlockers, state: 'failed' as const }
  if (!read || !data) return { blockers: noBlockers, state: 'checking' as const }
  return { blockers: otherBlockers(mergeRequest, data, t), state: 'read' as const }
}

/** A commit message the user may write; GitLab's default is used unless there is text in an open field. */
function useMessageChoice({ iid, projectId }: MergeRequest, kind: 'mergeMessage' | 'squashMessage') {
  const { session } = useConnection()
  const { body, change, discard } = useMergeMessage(session, projectId, iid, kind)
  const [open, setOpen] = useState(Boolean(body))
  return { body, change, discard, open, setOpen, text: open && body.trim() ? body : null }
}

function MessageChoice({ choice, disabled, edit, label }: { choice: ReturnType<typeof useMessageChoice>; disabled: boolean; edit: string; label: string }) {
  const t = useT()
  return <div className={styles.group}>
    <Checkbox checked={choice.open} disabled={disabled} onCheckedChange={choice.setOpen}>{edit}</Checkbox>
    {choice.open ? <div className={styles.message}><Field><FieldLabel>{label}</FieldLabel><BufferedEditor plain disabled={disabled} minRows={2} onChange={choice.change} placeholder={t('mergeRequest.mergeDialog.messagePlaceholder')} value={choice.body} /></Field></div> : null}
  </div>
}
