import { Alert } from '../../ui/Alert'
import { Button } from '../../ui/Button'
import { Checkbox } from '../../ui/Checkbox'
import { Field, FieldLabel } from '../../ui/Field'
import { TextArea } from '../../ui/TextArea'
import { useEffect, useMemo, useRef, useState } from 'react'

import { Row } from '../../components/Row'
import { useT } from '../../i18n/useT'
import type { MergeRequest, ProjectLookupQuery } from '../../types/gitlab'
import { useConnection } from '../connections/connectionContext'
import { useGitLabQuery } from '../shared/useGitLabQuery'
import { panelFrame } from '../../ui/lines'
import styles from './MergePanel.module.css'
import text from './text.module.css'
import { canRebase, mergeReadiness, mergeResolution, type MergeResolution } from './mergeActions'
import type { MergeOptions } from './MergeRequestActions'
import { withCleanup } from '../../lib/withCleanup'

export interface MergePanelProps {
  /** Writes are locked or one is in flight. */
  disabled: boolean
  /** The current user may approve now; the approve step is offered only then. */
  canApprove: boolean
  /** The header asked to bring the panel into view. */
  focusRequested: boolean
  mergeRequest: MergeRequest
  onCancelAutoMerge: () => void
  onFocused: () => void
  onMerge: (options: MergeOptions) => Promise<boolean>
  onResolve: (resolution: MergeResolution) => void
}

/**
 * Whether an open MR can merge, the step that gets it there, and the merge
 * itself with its options, at the top of the overview. The head sent is the one
 * shown when the merge is pressed.
 */
export function MergePanel({ canApprove, disabled, focusRequested, mergeRequest, onCancelAutoMerge, onFocused, onMerge, onResolve }: MergePanelProps) {
  const t = useT()
  const { session } = useConnection()
  const rootRef = useRef<HTMLElement | null>(null)
  const readiness = mergeReadiness(mergeRequest)
  const resolution = mergeResolution(mergeRequest)
  const [removeSourceBranch, setRemoveSourceBranch] = useState(Boolean(mergeRequest.forceRemoveSourceBranch || mergeRequest.shouldRemoveSourceBranch))
  const [squashChoice, setSquashChoice] = useState(Boolean(mergeRequest.squashOnMerge))
  const [editMessage, setEditMessage] = useState(false)
  const [message, setMessage] = useState('')
  const [sending, setSending] = useState(false)
  const projectQuery = useMemo<ProjectLookupQuery | null>(() => mergeRequest.projectPath ? { kind: 'project', path: mergeRequest.projectPath } : null, [mergeRequest.projectPath])
  const project = useGitLabQuery<ProjectLookupQuery>(session?.id ?? null, projectQuery)
  const squashOption = project.data?.squashOption
  // GitLab applies only `squash: true`, so a squash the MR or project already asks for cannot be turned off here.
  const squashFixed = squashOption === 'always' || squashOption === 'never' || (squashOption !== undefined && mergeRequest.squashOnMerge === true)
  const squash = squashOption === 'always' ? true : squashOption === 'never' ? false : squashChoice
  const squashPending = project.loading && !project.data
  const busy = disabled || sending
  // A required rebase is already the step beside the status.
  const showBehind = canRebase(mergeRequest) && mergeRequest.detailedMergeStatus !== 'need_rebase' && (mergeRequest.divergedCommitsCount ?? 0) > 0
  const showOptions = mergeRequest.canMerge === true && !mergeRequest.autoMerge

  useEffect(() => {
    if (!focusRequested) return
    rootRef.current?.scrollIntoView?.({ block: 'start' })
    rootRef.current?.focus({ preventScroll: true })
    onFocused()
  }, [focusRequested, onFocused])

  const submit = async (autoMerge: boolean) => {
    const sha = mergeRequest.headSha
    if (busy || !sha) return
    setSending(true)
    return await withCleanup(async () => {
      await onMerge({ autoMerge, removeSourceBranch, sha, squash, ...(editMessage && message.trim() ? { mergeCommitMessage: message } : {}) })
    }, () => {
      setSending(false)
    })
  }

  const resolutionLabel: Record<MergeResolution, string> = {
    approve: t('mergeRequest.approval.approve'),
    markReady: t('mergeRequest.draft.markReady'),
    openDiscussion: t('mergeRequest.mergePanel.openDiscussion'),
    openInGitLab: t('mergeRequest.common.openInGitLab'),
    openPipelines: t('mergeRequest.mergePanel.openPipelines'),
    rebase: t('mergeRequest.menu.rebase'),
  }
  const showResolution = resolution !== null && (resolution !== 'approve' || canApprove) && (resolution !== 'rebase' || canRebase(mergeRequest))
  const statusAction = mergeRequest.autoMerge
    ? <Button kind="neutral" disabled={busy} onClick={onCancelAutoMerge}>{t('mergeRequest.autoMerge.cancel')}</Button>
    : showResolution
      // Going to another tab or to GitLab writes nothing, so a locked client still offers it.
      ? <Button kind="neutral" disabled={busy && (resolution === 'approve' || resolution === 'markReady' || resolution === 'rebase')} onClick={() => onResolve(resolution)}>{resolutionLabel[resolution]}</Button>
      : undefined

  return (
    <section aria-label={t('mergeRequest.mergePanel.title')} className={`${panelFrame()} ${styles.panel}`} ref={rootRef} tabIndex={-1}>
      <div className={styles.body}>
        <Alert action={statusAction} tone={readiness.tone}>{readiness.summary}</Alert>
        {showBehind ? <Row gap={8}>
          <p className={`${text.body2} ${text.muted}`}>{t('mergeRequest.menu.behind', { count: mergeRequest.divergedCommitsCount ?? 0 })}</p>
          <Button disabled={busy} onClick={() => onResolve('rebase')}>{t('mergeRequest.menu.rebase')}</Button>
        </Row> : null}
        {showOptions ? <>
          <Row className={styles.options}>
            <Checkbox checked={removeSourceBranch} disabled={busy} label={t('mergeRequest.mergeDialog.removeSourceBranch')} onCheckedChange={setRemoveSourceBranch} />
            <Checkbox checked={squash} disabled={busy || squashFixed || squashPending} label={t('mergeRequest.mergeDialog.squash')} onCheckedChange={setSquashChoice} />
            <Checkbox checked={editMessage} disabled={busy} label={t('mergeRequest.mergePanel.editMessage')} onCheckedChange={setEditMessage} />
          </Row>
          <span className={`${text.caption} ${text.muted}`}>{squashPending ? t('mergeRequest.mergeDialog.squashChecking')
            : squashOption === 'always' ? t('mergeRequest.mergeDialog.squashAlways')
              : squashOption === 'never' ? t('mergeRequest.mergeDialog.squashNever')
                : squashFixed ? t('mergeRequest.mergeDialog.squashRequested')
                  : project.error ? t('mergeRequest.mergeDialog.squashUnknown') : t('mergeRequest.mergeDialog.squashHint')}</span>
          {editMessage ? <Field><FieldLabel>{t('mergeRequest.mergeDialog.message')}</FieldLabel><TextArea disabled={busy} minRows={2} onChange={(event) => setMessage(event.target.value)} placeholder={t('mergeRequest.mergeDialog.messagePlaceholder')} value={message} /></Field> : null}
          <Row className={styles.actions} gap={8}>
            {readiness.canAutoMerge ? <>
              <Button disabled={busy || !mergeRequest.headSha} onClick={() => void submit(true)} kind="primary">{t('mergeRequest.mergeDialog.submitAuto')}</Button>
              {readiness.canMerge ? <Button disabled={busy || !mergeRequest.headSha} onClick={() => void submit(false)} kind="secondary">{t('mergeRequest.mergeDialog.now')}</Button> : null}
              <span className={`${text.caption} ${text.muted}`}>{t('mergeRequest.mergeDialog.auto')}</span>
            </> : <Button disabled={busy || !mergeRequest.headSha || !readiness.canMerge} onClick={() => void submit(false)} kind="primary">{t('mergeRequest.mergeDialog.submit')}</Button>}
          </Row>
        </> : null}
      </div>
    </section>
  )
}
