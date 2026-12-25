import { ReadView } from '../../components/ReadView'
import { listRead } from '../../components/read'
import { appendToDescription } from '../../components/editorSession'
import type { EditorSession } from '../../components/editorSelection'
import CloseRoundedIcon from '../../ui/icons/CloseRounded'
import EditOutlinedIcon from '../../ui/icons/EditOutlined'
import ReplayRoundedIcon from '../../ui/icons/ReplayRounded'
import { Alert } from '../../ui/Alert'
import { Button } from '../../ui/Button'
import { IconButton } from '../../ui/IconButton'
import { Tooltip } from '../../ui/Tooltip'
import { memo, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useClickElsewhere, useDismiss } from '../../app/commands/useCommands'
import { useConfirm } from '../../components/feedbackContext'
import { BufferedEditor } from '../../components/BufferedEditor'
import type { MarkdownEditorHandle } from '../../components/MarkdownEditor'
import { MarkdownBody } from '../../components/MarkdownBody'
import { GitLabUserLink, GitLabUserLinks } from '../../components/GitLabUserLink'
import { labelSwatch } from '../../components/LabelSwatch'
import { Tag } from '../../ui/Tag'
import { Scroll } from '../../ui/Scroll'
import type { translate } from '../../i18n/i18n'
import { useT } from '../../i18n/useT'
import type { GitLabUser, LabelsQuery, MergeRequest } from '../../types/gitlab'
import { useConnection } from '../connections/connectionContext'
import { useGitLabQuery } from '../shared/useGitLabQuery'
import { formatNames } from './mergeActions'
import { TemplateMenu } from './TemplateMenu'
import { useAttachmentPaste } from './useAttachmentPaste'
import styles from './MergeRequestDescription.module.css'
import { Row } from '../../ui/Row'
import { Surface } from '../../ui/Surface'
import { GroupLabel, TermLabel, TermValue } from '../../ui/Text'
import { textClass } from '../../ui/textClass'

/**
 * The description with its details, at the top of the discussion: the reader starts there and goes on into the
 * threads by scrolling. Memoized; ReviewDescription holds its props still.
 */
export const MergeRequestDescription = memo(function MergeRequestDescription({ approvedBy, approvalsError, approvalsLoading, description, descriptionEdit, editDisabled, mergeRequest, onCancelEdit, onChangeEdit, onEditDetail, onRerequestReview, onSaveEdit, onStartEdit, onUploadAttachment, reactions }: { approvedBy: GitLabUser[]; approvalsError: Error | null; approvalsLoading: boolean; description: string; descriptionEdit: { body: string; expected: string; editorSession?: EditorSession } | null; editDisabled: boolean; mergeRequest: MergeRequest; onCancelEdit: () => void; onChangeEdit: (body: string) => void; onEditDetail: (field: EditableDetail) => void; onRerequestReview: (user: GitLabUser) => void; onSaveEdit: () => void; onStartEdit: () => void; onUploadAttachment?: (file: File) => Promise<string | null>; reactions?: React.ReactNode }) {
  const t = useT()
  const confirm = useConfirm()
  const { session } = useConnection()
  const editorRef = useRef<MarkdownEditorHandle | null>(null)
  const { onPasteImage, status: attachmentStatus, uploading } = useAttachmentPaste(editorRef, onUploadAttachment,
    markdown => appendToDescription(descriptionEdit?.editorSession, markdown), descriptionEdit?.editorSession)
  const editRef = useRef<HTMLDivElement | null>(null)
  // The app keeps no draft of a description, so a changed one stays open until it is saved or cancelled.
  useClickElsewhere(editRef, onCancelEdit, { when: descriptionEdit !== null && descriptionEdit.body === descriptionEdit.expected && !editDisabled && !uploading })
  const canRerequest = mergeRequest.state === 'opened' && Boolean(mergeRequest.projectPath)
  const rows: Array<[string, React.ReactNode]> = [
    [t('mergeRequest.overview.author'), <GitLabUserLink key="author" user={mergeRequest.author}>{`${mergeRequest.author.name} @${mergeRequest.author.username}`}</GitLabUserLink>],
    [t('mergeRequest.overview.branch'), <span className={branchClass} key="branch">{mergeRequest.sourceBranch} → {mergeRequest.targetBranch}</span>],
    [t('mergeRequest.overview.assignees'), mergeRequest.assignees?.length ? <GitLabUserLinks key="assignees" users={mergeRequest.assignees} /> : t('mergeRequest.common.none')],
    [t('mergeRequest.overview.reviewers'), mergeRequest.reviewers?.length ? <span className={styles.reviewers} key="reviewers">{mergeRequest.reviewers.map((user) => (
      <Row as="span" key={user.id}>
        <GitLabUserLink user={user} />
        {canRerequest && user.id !== session?.user.id ? <Tooltip content={t('mergeRequest.overview.rerequestReview')}><span><IconButton label={t('mergeRequest.overview.rerequestReviewFrom', { name: user.name })} disabled={editDisabled} onClick={() => onRerequestReview(user)} className={styles.inline}><ReplayRoundedIcon /></IconButton></span></Tooltip> : null}
      </Row>
    ))}</span> : t('mergeRequest.common.none')],
    [t('mergeRequest.overview.approvals'), <ReadView
      state={listRead(approvedBy, approvalsLoading, approvalsError)}
      loading={t('mergeRequest.overview.approvalsLoading')}
      failed={error => t('mergeRequest.overview.approvalsUnavailable', { error: error.message })}
      warning={error => <span>{t('mergeRequest.overview.approvalsUnavailable', { error: error.message })} </span>}
      isEmpty={users => !users.length} empty={t('mergeRequest.overview.notApproved')}>
      {users => t('mergeRequest.common.approvedBy', { count: users.length, names: formatNames(users.map(user => user.name)) })}
    </ReadView>],
  ]
  return <div className={styles.overview}>
    <div className={styles.main}>
      <Row className={styles.descriptionHeader}>
        <GroupLabel className={styles.heading}>{t('mergeRequest.overview.description')}</GroupLabel>
        {descriptionEdit ? null : <Button disabled={editDisabled} onClick={onStartEdit} icon={<EditOutlinedIcon />}>{t('mergeRequest.overview.editDescription')}</Button>}
      </Row>
      {descriptionEdit ? <div className={styles.editor} ref={editRef}>
        <BufferedEditor editorSession={descriptionEdit.editorSession} requestFocus disabled={editDisabled} label={t('mergeRequest.overview.editDescription')} onChange={onChangeEdit} onPasteImage={onPasteImage} ref={editorRef} toolbarEnd={<TemplateMenu disabled={editDisabled} onInsert={(content) => editorRef.current?.insertBlock(content)} query={{ kind: 'descriptionTemplates', projectId: mergeRequest.projectId }} />} value={descriptionEdit.body} />
        {attachmentStatus}
        {descriptionEdit.expected !== (description ?? '') ? <Alert tone="warning">{t('mergeRequest.overview.descriptionChanged')}</Alert> : null}
        <Row className={styles.editActions} gap={8}>
          <Button onClick={() => void (async () => { if (descriptionEdit.body === descriptionEdit.expected || await confirm({ cancelLabel: t('mergeRequest.overview.discardKeepEditing'), confirmLabel: t('mergeRequest.overview.discardConfirm'), destructive: true, title: t('mergeRequest.overview.discardTitle') })) onCancelEdit() })()}>{t('mergeRequest.common.cancel')}</Button>
          <Button disabled={editDisabled || uploading || descriptionEdit.body === descriptionEdit.expected} onClick={onSaveEdit} variant="solid">{t('mergeRequest.common.save')}</Button>
        </Row>
      </div> : <div className={styles.text}><MarkdownBody body={description || t('mergeRequest.common.descriptionEmpty')} /></div>}
      {reactions ? <div className={styles.reactions}>{reactions}</div> : null}
    </div>
    {/* Starts level with the 説明 label, which is centred on the 32px row of its edit button. */}
    <dl className={styles.details}>
      {rows.map(([label, value]) => <div key={label}><TermLabel>{label}</TermLabel><TermValue wrap="anywhere">{value}</TermValue></div>)}
      <EditableDetails disabled={editDisabled} mergeRequest={mergeRequest} onEdit={onEditDetail} />
    </dl>
  </div>
})

export type EditableDetail = 'labels' | 'milestone'

/** The labels and milestone, each with the pencil that changes it, as the header's assignees and reviewers have. */
function EditableDetails({ disabled, mergeRequest, onEdit }: { disabled: boolean; mergeRequest: MergeRequest; onEdit: (field: EditableDetail) => void }) {
  const t = useT()
  const labels = useLabelChips(mergeRequest)
  return ([
    ['labels', t('mergeRequest.overview.labels'), t('mergeRequest.labelsDialog.title'), labels],
    ['milestone', t('mergeRequest.overview.milestone'), t('mergeRequest.milestoneDialog.title'), milestoneText(mergeRequest, t)],
  ] as const).map(([field, label, change, value]) => <div key={field}>
    <TermLabel><Row as="span" gap={4}>{label}<Tooltip content={change}><span className={styles.inline}><IconButton disabled={disabled} label={change} onClick={() => onEdit(field)} size="sm"><EditOutlinedIcon /></IconButton></span></Tooltip></Row></TermLabel>
    <TermValue wrap="anywhere">{value}</TermValue>
  </div>)
}

/** The MR's labels as chips, or なし. */
function useLabelChips(mergeRequest: MergeRequest): React.ReactNode {
  const t = useT()
  const { session } = useConnection()
  // Label colours come from the project's first page of labels; a label not on it shows without one.
  const labelsQuery = useMemo<LabelsQuery | null>(() => mergeRequest.labels?.length ? { kind: 'labels', page: 1, projectId: mergeRequest.projectId, search: '' } : null, [mergeRequest.labels?.length, mergeRequest.projectId])
  const labelColors = useGitLabQuery<LabelsQuery>(session?.id ?? null, labelsQuery)
  return mergeRequest.labels?.length ? <Row className={styles.labels} key="labels" gap={4}>{mergeRequest.labels.map((label) => <Tag icon={labelSwatch(labelColors.data?.find((item) => item.name === label)?.color)} key={label}>{label}</Tag>)}</Row> : t('mergeRequest.common.none')
}

function milestoneText(mergeRequest: MergeRequest, t: typeof translate): string {
  return mergeRequest.milestone ? mergeRequest.milestone.dueDate ? t('mergeRequest.overview.milestoneDue', { date: mergeRequest.milestone.dueDate, title: mergeRequest.milestone.title }) : mergeRequest.milestone.title : t('mergeRequest.common.none')
}

/**
 * The description pulled down over the top of any tab, read without leaving the place under it: the tab keeps its
 * scroll position, and part of it stays in view below. A click there, Esc or the button that opened it puts it away.
 * Where the description was read to is kept for the next time.
 */
export function DescriptionSheet({ description, editDisabled, mergeRequest, onClose, onEdit, onEditDetail, open, position }: { description: string; editDisabled: boolean; mergeRequest: MergeRequest; onClose: () => void; onEdit: () => void; onEditDetail: (field: EditableDetail) => void; open: boolean; position: React.RefObject<number | null> }) {
  // It stays mounted while it slides away.
  const [shown, setShown] = useState(open)
  if (open && !shown) setShown(true)
  const sheetRef = useRef<HTMLElement | null>(null)
  useLayoutEffect(() => {
    if (open || !shown) return
    let cancelled = false
    const finish = () => { if (!cancelled) setShown(false) }
    // Without motion there is nothing to wait for.
    const leaving = sheetRef.current?.getAnimations?.().find((animation) => animation.playState === 'running')
    if (leaving) void leaving.finished.then(finish, finish)
    else finish()
    return () => { cancelled = true }
  }, [open, shown])
  if (!shown) return null
  return <div className={styles.sheetArea}><SheetContent description={description} editDisabled={editDisabled} mergeRequest={mergeRequest} onClose={onClose} onEdit={onEdit} onEditDetail={onEditDetail} open={open} position={position} sheetRef={sheetRef} /></div>
}

/** What a click acts on or writes in; a click on anything else in the tab puts the description away. */
const CONTROLS = 'a, button, input, textarea, select, label, summary, [role="button"], [role="combobox"], [role="option"], [contenteditable="true"]'

function SheetContent({ description, editDisabled, mergeRequest, onClose, onEdit, onEditDetail, open, position, sheetRef }: { description: string; editDisabled: boolean; mergeRequest: MergeRequest; onClose: () => void; onEdit: () => void; onEditDetail: (field: EditableDetail) => void; open: boolean; position: React.RefObject<number | null>; sheetRef: React.RefObject<HTMLElement | null> }) {
  const t = useT()
  // A layer above the app's Esc, which would return to the list.
  useDismiss(onClose, { when: open })
  const close = useEffectEvent(onClose)
  useEffect(() => {
    const sheet = sheetRef.current
    const tab = sheet?.parentElement?.parentElement
    if (!open || !sheet || !tab) return
    const onClick = (event: MouseEvent) => {
      if (!(event.target instanceof Element) || sheet.contains(event.target) || event.target.closest(CONTROLS)) return
      // Text dragged over to copy or quote it is not a click.
      if (!globalThis.getSelection()?.isCollapsed) return
      close()
    }
    tab.addEventListener('click', onClick)
    return () => tab.removeEventListener('click', onClick)
  }, [open, sheetRef])
  return (
    <Surface renderAs="aside" divider="bottom" positioned aria-label={t('mergeRequest.overview.descriptionPanel')} className={styles.sheet} data-open={open} inert={!open} ref={sheetRef}>
      <Surface renderAs={Row} divider="bottom" className={styles.sheetHeader} gap={4}>
        <GroupLabel className={styles.heading}>{t('mergeRequest.overview.description')}</GroupLabel>
        <Button onClick={onEdit} icon={<EditOutlinedIcon />}>{t('mergeRequest.overview.editDescription')}</Button>
        <IconButton label={t('mergeRequest.overview.closeDescription')} onClick={onClose} tooltip={t('mergeRequest.common.closeEsc')}><CloseRoundedIcon /></IconButton>
      </Surface>
      <Scroll className={styles.sheetBody} position={position}>
        <div className={styles.overview}>
          <div className={`${styles.main} ${styles.text}`}><MarkdownBody body={description || t('mergeRequest.common.descriptionEmpty')} /></div>
          <dl className={styles.details}>
            <EditableDetails disabled={editDisabled} mergeRequest={mergeRequest} onEdit={onEditDetail} />
          </dl>
        </div>
      </Scroll>
    </Surface>
  )
}

const branchClass = `${textClass('meta', { mono: true, line: 'inherit' })} ${styles.branch}`
