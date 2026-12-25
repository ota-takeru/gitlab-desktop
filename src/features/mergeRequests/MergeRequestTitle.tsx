import EditOutlinedIcon from '../../ui/icons/EditOutlined'
import { Alert } from '../../ui/Alert'
import { Button } from '../../ui/Button'
import { IconButton } from '../../ui/IconButton'
import { Input } from '../../ui/Input'
import { Tooltip } from '../../ui/Tooltip'
import { useLayoutEffect, useRef } from 'react'

import { returnFocus } from '../../app/commands/returnFocus'
import { useDismiss } from '../../app/commands/useCommands'
import { useDetailHeading } from '../../app/router/focus'
import { useTitleEdit } from '../../components/editorSession'
import { useT } from '../../i18n/useT'
import { isComposing } from '../../lib/eventTargets'
import type { MergeRequest } from '../../types/gitlab'
import { useConnection } from '../connections/connectionContext'
import { Row } from '../../ui/Row'
import { PaneTitle } from '../../ui/Text'
import { listTitle } from './listTitle'
import { editedTitle } from './mergeActions'
import { useReviewCommands } from './MergeRequestController'
import styles from './MergeRequestDetail.module.css'

/** GitLab's limit for a title, the Draft prefix included. */
const TITLE_LIMIT = 255
const DRAFT_PREFIX_LENGTH = 'Draft: '.length

/**
 * The MR's title, edited where it is read. The Draft prefix is left out of both: the tag below shows it, and marking
 * ready is a button of its own, so editing the words never changes it. The edit is read here rather than by the MR's
 * screen, so typing renders only the title.
 */
export function MergeRequestTitle({ disabled, mergeRequest }: { disabled: boolean; mergeRequest: MergeRequest }) {
  const t = useT()
  const { session } = useConnection()
  const { onSaveTitle } = useReviewCommands()
  const [edit, setEdit] = useTitleEdit(session, mergeRequest.projectId, mergeRequest.iid)
  const heading = useDetailHeading(mergeRequest.projectId, mergeRequest.iid)
  const editing = edit !== null
  // The focus follows the edit the user starts and ends here, not one that is still open when the MR is shown again.
  const wasEditing = useRef(editing)
  const input = useRef<HTMLInputElement>(null)
  useLayoutEffect(() => {
    if (wasEditing.current === editing) return
    wasEditing.current = editing
    if (editing) input.current?.focus()
    else returnFocus(heading.current)
  }, [editing, heading])
  const title = listTitle(mergeRequest)
  if (edit) {
    const save = async (next: string) => { if (await onSaveTitle(next)) setEdit(null) }
    return <TitleEditor disabled={disabled} edit={edit} inputRef={input} mergeRequest={mergeRequest} onCancel={() => setEdit(null)} onChange={(body) => setEdit((current) => current && { ...current, body })} onSave={(next) => void save(next)} />
  }
  return (
    <Row align="top" className={styles.titleRow} gap={4}>
      <PaneTitle ref={heading} className={styles.title} lines={2} tabIndex={-1}><Tooltip delay="slow" content={title}><span>{title}</span></Tooltip></PaneTitle>
      <Tooltip content={t('mergeRequest.titleEdit.edit')}><span><IconButton disabled={disabled} label={t('mergeRequest.titleEdit.edit')} onClick={() => setEdit({ body: title, expected: title })} size="sm"><EditOutlinedIcon /></IconButton></span></Tooltip>
    </Row>
  )
}

interface TitleEditorProps {
  disabled: boolean
  edit: { body: string; expected: string }
  inputRef: React.RefObject<HTMLInputElement | null>
  mergeRequest: MergeRequest
  onCancel: () => void
  onChange: (text: string) => void
  /** The title to send, with its Draft prefix. */
  onSave: (title: string) => void
}

function TitleEditor({ disabled, edit, inputRef, mergeRequest, onCancel, onChange, onSave }: TitleEditorProps) {
  const t = useT()
  const root = useRef<HTMLDivElement>(null)
  // While the title is being sent, a click elsewhere leaves the text for the case that GitLab refuses it.
  useDismiss(onCancel, { outsideClick: !disabled, scope: root })
  const current = listTitle(mergeRequest)
  const next = editedTitle(mergeRequest, edit.body)
  const valid = next !== null && edit.body.trim() !== current
  // Changed on GitLab since the edit began: saving replaces words the user has not seen in the field, so it is asked for by name.
  const changed = current !== edit.expected && valid
  const canSave = valid && !changed && !disabled
  const save = () => { if (next !== null) onSave(next) }
  return (
    <div className={styles.titleEditor} ref={root}>
      <Row className={styles.titleFields} gap={8}>
        <Input
          aria-label={t('mergeRequest.titleEdit.label')}
          className={styles.titleInput}
          disabled={disabled}
          maxLength={TITLE_LIMIT - (mergeRequest.draft ? DRAFT_PREFIX_LENGTH : 0)}
          onKeyDown={(event) => { if (event.key === 'Enter' && !isComposing(event)) { event.preventDefault(); if (canSave) save() } }}
          onValueChange={(value) => onChange(value.replace(/[\r\n]+/gu, ' '))}
          ref={inputRef}
          value={edit.body}
        />
        <Button onClick={onCancel}>{t('mergeRequest.common.cancel')}</Button>
        <Button disabled={!canSave} onClick={save} variant="solid">{t('mergeRequest.common.save')}</Button>
      </Row>
      {changed ? <Alert action={<Button disabled={disabled} onClick={save} tone="neutral">{t('mergeRequest.titleEdit.overwrite')}</Button>} tone="warning">{t('mergeRequest.titleEdit.changed', { title: current })}</Alert> : null}
    </div>
  )
}
