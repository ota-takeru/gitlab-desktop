import { CommentEditor } from './CommentEditor'
import { UnsentEditMark } from './ReplyField'
import { returnFocus } from '../../app/commands/returnFocus'
import iconStyles from '../../ui/icon.module.css'
import DeleteOutlineRoundedIcon from '../../ui/icons/DeleteOutlineRounded'
import EditOutlinedIcon from '../../ui/icons/EditOutlined'
import PublishRoundedIcon from '../../ui/icons/PublishRounded'
import { Button } from '../../ui/Button'
import { TextLink } from '../../ui/TextLink'
import { Checkbox } from '../../ui/Checkbox'
import { Tag } from '../../ui/Tag'
import { Body, Code, GroupLabel, Lead, Meta } from '../../ui/Text'
import { IconButton } from '../../ui/IconButton'
import { NavList } from '../../ui/NavList'
import { Tooltip } from '../../ui/Tooltip'
import { useEffect, useRef } from 'react'
import { useConfirm } from '../../components/feedbackContext'
import type { Draft, GitLabUser, Position } from '../../types/gitlab'
import { plainExcerpt } from './discussionText'
import { useT } from '../../i18n/useT'
import { Row } from '../../ui/Row'
import { Surface } from '../../ui/Surface'
import styles from './DraftList.module.css'

export function DraftList({ confirmDelete, disabled, drafts, draftEditBufferKey, draftEditId, mentionParticipants, nextPage, onDelete, onEdit, onNextPage, onOpenPosition, onPrevPage, onPublish, onPublishAll, onPublishSelected, onSelect, onSetEdit, onUploadAttachment, page, publishingAll, selected, sessionId, statuses }: { confirmDelete?: ReturnType<typeof useConfirm>; disabled: boolean; drafts: Draft[]; draftEditBufferKey: (draft: Draft) => string; draftEditId: string | null; mentionParticipants?: GitLabUser[]; nextPage: number | null; onDelete: (draft: Draft) => Promise<boolean>; onEdit: (draft: Draft, body: string) => Promise<boolean>; onNextPage: () => void; onOpenPosition: (position: Position) => void; onPrevPage: () => void; onPublish: (draft: Draft) => Promise<boolean>; onPublishAll: () => Promise<void>; onPublishSelected: () => Promise<void>; onSelect: (id: string) => void; onSetEdit: (draftId: string | null) => void; onUploadAttachment?: (file: File) => Promise<string | null>; page: number; publishingAll: boolean; selected: string[]; sessionId: string | null; statuses: Record<string, DraftStatus> }) {
  const t = useT()
  const confirm = useConfirm()
  const editButtons = useRef(new Map<string, HTMLButtonElement>())
  const returnFocusRef = useRef<string | null>(null)
  // A saved edit shows at once; GitLab's copy takes over when a refetch brings a changed body.
  useEffect(() => {
    // The edit button is enabled again only once the editor has closed; focus returns to it then, unless it went elsewhere.
    const id = returnFocusRef.current
    if (!id || draftEditId === id) return
    returnFocusRef.current = null
    returnFocus(editButtons.current.get(id))
  }, [draftEditId])
  if (!drafts.length && page === 1) return null
  const paged = nextPage !== null || page > 1
  return (
    <Surface renderAs="section" outline="panel" aria-labelledby="draft-list-title" className={styles.panel}>
      <div className={styles.body}>
        <Row gap={8}><PublishRoundedIcon className={`${iconStyles.lg} ${iconStyles.primary}`} /><GroupLabel as="h2" id="draft-list-title">{t('review.drafts.title')}</GroupLabel><Tag>{paged ? t('review.drafts.countOnPage', { count: drafts.length }) : t('review.drafts.count', { count: drafts.length })}</Tag><Tooltip content={t('review.drafts.publishAllHint')}><span className={styles.publishAll}><Button disabled={disabled || publishingAll || draftEditId !== null} onClick={() => void onPublishAll()} variant="outline" icon={<PublishRoundedIcon />}>{publishingAll ? t('review.drafts.publishing') : t('review.drafts.publishAll')}</Button></span></Tooltip></Row>
        <NavList>
          {drafts.map((draft) => {
            const status = statuses[draft.id] ?? 'idle'
            const excerpt = plainExcerpt(draft.body, 80)
            const name = t('review.drafts.name', { excerpt: plainExcerpt(draft.body, 20) })
            const editing = draftEditId === draft.id
            const place = draft.position ? `${draft.position.newPath}:${draft.position.newLine ?? draft.position.oldLine ?? 'file'}` : null
            const position = draft.position
            const secondary = status === 'unknown' ? t('review.drafts.status.unknown') : status === 'success' ? t('review.drafts.status.success') : status === 'error' ? t('review.drafts.status.error')
              : position && place ? <Code as="div" className={styles.place} size="md"><Tooltip content={place}><TextLink aria-label={t('review.drafts.goToDiff', { place })} disabled={disabled} onClick={() => onOpenPosition(position)} truncate>{t('review.drafts.lineComment', { place })}</TextLink></Tooltip></Code>
                : draft.discussionId ? t('review.drafts.reply') : t('review.drafts.newComment')
            return <li className={styles.draft} key={draft.id}>
              <Row className={styles.draftRow}>
                <Checkbox aria-label={t('review.drafts.select', { name })} checked={selected.includes(draft.id)} disabled={disabled || status === 'success'} onCheckedChange={() => onSelect(draft.id)} />
                <div className={styles.draftText}><Lead as="span" className={styles.excerptLine} tone="inherit"><Tooltip content={draft.body} describes><Body truncate>{excerpt || t('review.drafts.noBody')}</Body></Tooltip></Lead><Body as="div" tone="muted" truncate>{secondary}</Body></div>
                {editing ? null : <UnsentEditMark bufferKey={draftEditBufferKey(draft)} original={draft.body} />}
                <Row className={styles.actions} gap={2}>
                  <Tooltip content={t('review.drafts.editTooltip')}><span><IconButton label={t('review.drafts.edit', { name })} disabled={disabled || editing || status === 'pending' || status === 'unknown' || status === 'success'} onClick={() => onSetEdit(draft.id)} ref={(element) => { if (element) editButtons.current.set(draft.id, element); else editButtons.current.delete(draft.id) }}><EditOutlinedIcon /></IconButton></span></Tooltip>
                  <Tooltip content={t('review.drafts.publishTooltip')}><span><IconButton label={t('review.drafts.publish', { name })} disabled={disabled || editing || status === 'pending' || status === 'unknown' || status === 'success'} onClick={() => void onPublish(draft)}><PublishRoundedIcon /></IconButton></span></Tooltip>
                  <Tooltip content={t('review.drafts.deleteTooltip')}><span><IconButton label={t('review.drafts.delete', { name })} disabled={disabled || status === 'pending' || status === 'success'} onClick={() => void (confirmDelete ?? confirm)({ cancelLabel: t('review.drafts.delete.cancel'), confirmLabel: t('review.drafts.delete.confirm'), destructive: true, message: excerpt, title: t('review.drafts.delete.title') }).then((ok) => { if (ok) void onDelete(draft) })}><DeleteOutlineRoundedIcon /></IconButton></span></Tooltip>
                </Row>
              </Row>
              {editing ? <CommentEditor kind="draft" bufferKey={draftEditBufferKey(draft)} disabled={disabled} original={draft.body} mentionParticipants={mentionParticipants} onUploadAttachment={onUploadAttachment} onClose={(editorHadFocus) => { if (editorHadFocus) returnFocusRef.current = draft.id; onSetEdit(null) }} onSave={(body) => onEdit(draft, body)} sessionId={sessionId} /> : null}
            </li>
          })}
        </NavList>
        {selected.length > 0 ? <Row gap={8}><Meta className={styles.pushRest}>{t('review.drafts.selected', { count: selected.length })}</Meta><Button disabled={disabled || (draftEditId !== null && selected.includes(draftEditId))} onClick={() => void onPublishSelected()} variant="outline" icon={<PublishRoundedIcon />}>{t('review.drafts.publishSelected')}</Button></Row> : null}
        {paged ? <Row className={styles.endRow} gap={4}><Button aria-label={t('review.drafts.page.previous')} disabled={page <= 1} onClick={onPrevPage}>{t('review.diff.page.previous')}</Button><Meta>{t('review.drafts.page.current', { page })}</Meta><Button aria-label={t('review.drafts.page.next')} disabled={nextPage === null} onClick={onNextPage}>{t('review.diff.page.next')}</Button></Row> : null}
      </div>
    </Surface>
  )
}

/**
 * Edits a pending-review comment in place. Its text is kept in the composer
 * buffer, so closing (Esc) or leaving the tab keeps it; Cancel on a changed text asks first.
 */
export type DraftStatus = 'idle' | 'pending' | 'success' | 'error' | 'unknown'
