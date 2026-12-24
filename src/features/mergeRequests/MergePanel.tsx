import { Alert } from '../../ui/Alert'
import { Button } from '../../ui/Button'
import { Checkbox } from '../../ui/Checkbox'
import { Field, FieldLabel } from '../../ui/Field'
import { BufferedEditor } from '../../components/BufferedEditor'
import { useMergeMessage } from '../../components/editorSession'
import { useLayoutEffect, useMemo, useRef, useState } from 'react'

import { useScreenActive } from '../../app/stack/context'
import { Row } from '../../ui/Row'
import { useT } from '../../i18n/useT'
import type { MergeRequest, ProjectLookupQuery } from '../../types/gitlab'
import { useConnection } from '../connections/connectionContext'
import { useGitLabQuery } from '../shared/useGitLabQuery'
import { registerScrollItem, scrollController } from '../../ui/scrollController'
import { Surface } from '../../ui/Surface'
import { useScrollElement } from '../../ui/useScrollElement'
import styles from './MergePanel.module.css'
import { Hint, StatusText } from '../../ui/Text'
import type { MergeView, MergeResolution } from './mergeActions'
import type { MergeOptions } from './useMergeActions'
import { useAction } from '../../components/useAction'

export interface MergePanelProps {
  /** Writes are locked or one is in flight. */
  disabled: boolean
  /** The current user may approve now; the approve step is offered only then. */
  canApprove: boolean
  /** The header asked to bring the panel into view. */
  focusRequested: boolean
  view: MergeView
  mergeRequest: MergeRequest
  onCancelAutoMerge: () => void
  onFocused: () => void
  onMerge: (options: MergeOptions) => Promise<boolean>
  onResolve: (resolution: MergeResolution) => void
}

/**
 * Whether an open MR can merge, the step that gets it there, and the merge
 * itself with its options, at the end of the discussion. The head sent is the one
 * shown when the merge is pressed.
 */
export function MergePanel({ view, canApprove, disabled, focusRequested, mergeRequest, onCancelAutoMerge, onFocused, onMerge, onResolve }: MergePanelProps) {
  const t = useT()
  const { session } = useConnection()
  const rootRef = useRef<HTMLElement | null>(null)
  const scroll = useScrollElement()
  const active = useScreenActive()
  const { status: readiness, panel: { resolution, showBehind, showOptions } } = view
  const [removeSourceBranch, setRemoveSourceBranch] = useState(Boolean(mergeRequest.forceRemoveSourceBranch || mergeRequest.shouldRemoveSourceBranch))
  const [squashChoice, setSquashChoice] = useState(Boolean(mergeRequest.squashOnMerge))
  const { body: message, change: setMessage, discard } = useMergeMessage(session, mergeRequest.projectId, mergeRequest.iid)
  const [editMessage, setEditMessage] = useState(Boolean(message))
  const { busy: sending, run } = useAction()
  const projectQuery = useMemo<ProjectLookupQuery | null>(() => mergeRequest.projectPath ? { kind: 'project', path: mergeRequest.projectPath } : null, [mergeRequest.projectPath])
  const project = useGitLabQuery<ProjectLookupQuery>(session?.id ?? null, projectQuery)
  const squashOption = project.data?.squashOption
  // GitLab applies only `squash: true`, so a squash the MR or project already asks for cannot be turned off here.
  const squashFixed = squashOption === 'always' || squashOption === 'never' || (squashOption !== undefined && mergeRequest.squashOnMerge === true)
  const squash = squashOption === 'always' ? true : squashOption === 'never' ? false : squashChoice
  const squashPending = project.loading && !project.data
  const busy = disabled || sending

  // The place is set before the tab fades in; it takes the focus once it can.
  useLayoutEffect(() => {
    const panel = rootRef.current
    if (!focusRequested || !panel) return
    const host = scroll?.current
    if (host) {
      // Kept still until the reader moves: threads above it still take their real height, and code arrives in them.
      const controller = scrollController(host)
      controller.reveal('merge-panel', { margin: true })
      controller.hold(controller.anchorAt('merge-panel', panel))
    }
    if (!active) return
    panel.focus({ preventScroll: true })
    onFocused()
  }, [active, focusRequested, onFocused, scroll])

  const submit = async (autoMerge: boolean) => {
    const sha = mergeRequest.headSha
    if (busy || !sha) return
    return await run(async () => {
      const merged = await onMerge({ autoMerge, removeSourceBranch, sha, squash, ...(editMessage && message.trim() ? { mergeCommitMessage: message } : {}) })
      if (merged) discard()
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
  const showResolution = resolution !== null && (resolution !== 'approve' || canApprove)
  const statusAction = mergeRequest.autoMerge
    ? <Button tone="neutral" disabled={busy} onClick={onCancelAutoMerge}>{t('mergeRequest.autoMerge.cancel')}</Button>
    : showResolution
      // Going to another tab or to GitLab writes nothing, so a locked client still offers it.
      ? <Button tone="neutral" disabled={busy && (resolution === 'approve' || resolution === 'markReady' || resolution === 'rebase')} onClick={() => onResolve(resolution)}>{resolutionLabel[resolution]}</Button>
      : undefined

  return (
    <Surface renderAs="section" outline="panel" aria-label={t('mergeRequest.mergePanel.title')} className={styles.panel} ref={element => { rootRef.current = element; return registerScrollItem(element, 'merge-panel') }} tabIndex={-1}>
      <div className={styles.body}>
        <Alert action={statusAction} tone={readiness.tone}>{readiness.summary}</Alert>
        {showBehind ? <Row gap={8}>
          <StatusText>{t('mergeRequest.menu.behind', { count: mergeRequest.divergedCommitsCount ?? 0 })}</StatusText>
          <Button disabled={busy} onClick={() => onResolve('rebase')}>{t('mergeRequest.menu.rebase')}</Button>
        </Row> : null}
        {showOptions ? <>
          <Row className={styles.options}>
            <Checkbox checked={removeSourceBranch} disabled={busy} onCheckedChange={setRemoveSourceBranch}>{t('mergeRequest.mergeDialog.removeSourceBranch')}</Checkbox>
            <Checkbox checked={squash} disabled={busy || squashFixed || squashPending} onCheckedChange={setSquashChoice}>{t('mergeRequest.mergeDialog.squash')}</Checkbox>
            <Checkbox checked={editMessage} disabled={busy} onCheckedChange={setEditMessage}>{t('mergeRequest.mergePanel.editMessage')}</Checkbox>
          </Row>
          <Hint as="span">{squashPending ? t('mergeRequest.mergeDialog.squashChecking')
            : squashOption === 'always' ? t('mergeRequest.mergeDialog.squashAlways')
              : squashOption === 'never' ? t('mergeRequest.mergeDialog.squashNever')
                : squashFixed ? t('mergeRequest.mergeDialog.squashRequested')
                  : project.error ? t('mergeRequest.mergeDialog.squashUnknown') : t('mergeRequest.mergeDialog.squashHint')}</Hint>
          {editMessage ? <Field><FieldLabel>{t('mergeRequest.mergeDialog.message')}</FieldLabel><BufferedEditor plain disabled={busy} minRows={2} onChange={setMessage} placeholder={t('mergeRequest.mergeDialog.messagePlaceholder')} value={message} /></Field> : null}
          <Row className={styles.actions} gap={8}>
            {readiness.canAutoMerge ? <>
              <Button disabled={busy || !mergeRequest.headSha} onClick={() => void submit(true)} variant="solid">{t('mergeRequest.mergeDialog.submitAuto')}</Button>
              {readiness.canMerge ? <Button disabled={busy || !mergeRequest.headSha} onClick={() => void submit(false)} variant="outline">{t('mergeRequest.mergeDialog.now')}</Button> : null}
              <Hint as="span">{t('mergeRequest.mergeDialog.auto')}</Hint>
            </> : <Button disabled={busy || !mergeRequest.headSha || !readiness.canMerge} onClick={() => void submit(false)} variant="solid">{t('mergeRequest.mergeDialog.submit')}</Button>}
          </Row>
        </> : null}
      </div>
    </Surface>
  )
}
