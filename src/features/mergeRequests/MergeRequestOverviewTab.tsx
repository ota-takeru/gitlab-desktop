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
import { memo, useMemo, useRef } from 'react'
import { useDismiss } from '../../app/commands/useCommands'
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
import styles from './MergeRequestOverviewTab.module.css'
import { Row } from '../../ui/Row'
import { Surface } from '../../ui/Surface'
import { GroupLabel, TermLabel, TermValue } from '../../ui/Text'
import { textClass } from '../../ui/textClass'

// Memoized; MergeRequestDetail holds its props still (HeldOverviewTab).
export const OverviewTab = memo(function OverviewTab({ approvedBy, approvalsError, approvalsLoading, description, descriptionEdit, editDisabled, mergePanel, mergeRequest, onCancelEdit, onChangeEdit, onRerequestReview, onSaveEdit, onStartEdit, onUploadAttachment, reactions }: { approvedBy: GitLabUser[]; approvalsError: Error | null; approvalsLoading: boolean; description: string; descriptionEdit: { body: string; expected: string; editorSession?: EditorSession } | null; editDisabled: boolean; mergePanel?: React.ReactNode; mergeRequest: MergeRequest; onCancelEdit: () => void; onChangeEdit: (body: string) => void; onRerequestReview: (user: GitLabUser) => void; onSaveEdit: () => void; onStartEdit: () => void; onUploadAttachment?: (file: File) => Promise<string | null>; reactions?: React.ReactNode }) {
  const t = useT()
  const confirm = useConfirm()
  const { session } = useConnection()
  const labels = useLabelChips(mergeRequest)
  const editorRef = useRef<MarkdownEditorHandle | null>(null)
  const { onPasteImage, status: attachmentStatus, uploading } = useAttachmentPaste(editorRef, onUploadAttachment,
    markdown => appendToDescription(descriptionEdit?.editorSession, markdown), descriptionEdit?.editorSession)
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
    [t('mergeRequest.overview.labels'), labels],
    [t('mergeRequest.overview.milestone'), milestoneText(mergeRequest, t)],
  ]
  return <>{mergePanel}<div className={styles.overview}>
    <div className={styles.main}>
      <Row className={styles.descriptionHeader}>
        <GroupLabel className={styles.heading}>{t('mergeRequest.overview.description')}</GroupLabel>
        {descriptionEdit ? null : <Button disabled={editDisabled} onClick={onStartEdit} icon={<EditOutlinedIcon />}>{t('mergeRequest.overview.editDescription')}</Button>}
      </Row>
      {descriptionEdit ? <div className={styles.editor}>
        <BufferedEditor editorSession={descriptionEdit.editorSession} requestFocus disabled={editDisabled} label={t('mergeRequest.overview.editDescription')} onChange={onChangeEdit} onPasteImage={onPasteImage} ref={editorRef} toolbarEnd={<TemplateMenu disabled={editDisabled} onInsert={(content) => editorRef.current?.insertBlock(content)} query={{ kind: 'descriptionTemplates', projectId: mergeRequest.projectId }} />} value={descriptionEdit.body} />
        {attachmentStatus}
        {descriptionEdit.expected !== (description ?? '') ? <Alert tone="warning">{t('mergeRequest.overview.descriptionChanged')}</Alert> : null}
        <Row className={styles.editActions} gap={8}>
          <Button onClick={() => void (async () => { if (descriptionEdit.body === descriptionEdit.expected || await confirm({ cancelLabel: t('mergeRequest.overview.discardKeepEditing'), confirmLabel: t('mergeRequest.overview.discardConfirm'), destructive: true, title: t('mergeRequest.overview.discardTitle') })) onCancelEdit() })()}>{t('mergeRequest.common.cancel')}</Button>
          <Button disabled={editDisabled || uploading || descriptionEdit.body === descriptionEdit.expected} onClick={onSaveEdit} variant="solid">{t('mergeRequest.common.save')}</Button>
        </Row>
      </div> : <MarkdownBody body={description || t('mergeRequest.common.descriptionEmpty')} />}
      {reactions ? <div className={styles.reactions}>{reactions}</div> : null}
    </div>
    {/* Starts level with the 説明 label, which is centred on the 32px row of its edit button. */}
    <dl className={styles.details}>
      {rows.map(([label, value]) => <div key={label}><TermLabel>{label}</TermLabel><TermValue wrap="anywhere">{value}</TermValue></div>)}
    </dl>
  </div></>
})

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
 * The description beside the discussion, read without leaving it: a panel over
 * the right edge that leaves the threads and their scroll position as they are.
 * Esc closes it before Esc leaves the MR. Editing stays on the overview tab.
 */
export function DescriptionPanel({ description, mergeRequest, onClose, onEdit }: { description: string; mergeRequest: MergeRequest; onClose: () => void; onEdit: () => void }) {
  const t = useT()
  const labels = useLabelChips(mergeRequest)
  // A layer above the app's Esc, which would return to the list.
  useDismiss(onClose)
  return (
    <Surface renderAs="aside" divider="left" positioned aria-label={t('mergeRequest.overview.descriptionPanel')} className={styles.panel}>
      <Surface renderAs={Row} divider="bottom" className={styles.panelHeader} gap={4}>
        <GroupLabel className={styles.heading}>{t('mergeRequest.overview.description')}</GroupLabel>
        <Button onClick={onEdit} icon={<EditOutlinedIcon />}>{t('mergeRequest.overview.editInOverview')}</Button>
        <IconButton label={t('mergeRequest.overview.closeDescription')} onClick={onClose} tooltip={t('mergeRequest.common.closeEsc')}><CloseRoundedIcon /></IconButton>
      </Surface>
      <Scroll className={styles.panelBody}>
        <MarkdownBody body={description || t('mergeRequest.common.descriptionEmpty')} />
        <dl className={styles.panelDetails}>
          {([[t('mergeRequest.overview.labels'), labels], [t('mergeRequest.overview.milestone'), milestoneText(mergeRequest, t)]] as const).map(([label, value]) => <div key={label}><TermLabel>{label}</TermLabel><TermValue wrap="anywhere">{value}</TermValue></div>)}
        </dl>
      </Scroll>
    </Surface>
  )
}

const branchClass = `${textClass('meta', { mono: true, line: 'inherit' })} ${styles.branch}`
