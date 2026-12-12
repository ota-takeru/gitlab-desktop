import DeleteOutlineRoundedIcon from '../../ui/icons/DeleteOutlineRounded'
import EditOutlinedIcon from '../../ui/icons/EditOutlined'
import PublishRoundedIcon from '../../ui/icons/PublishRounded'
import { Button } from '../../ui/Button'
import { TextLink } from '../../ui/TextLink'
import { Checkbox } from '../../ui/Checkbox'
import { Tag } from '../../ui/Tag'
import { IconButton } from '../../ui/IconButton'
import { NavList } from '../../ui/NavList'
import { Tooltip } from '../../ui/Tooltip'
import { useEffect, useRef, useState } from 'react'
import { useConfirm } from '../../components/feedbackContext'
import { MarkdownEditor, type MarkdownEditorHandle, type MarkdownEditorKeyEvent } from '../../components/MarkdownEditor'
import type { Draft, GitLabUser, Position } from '../../types/gitlab'
import { plainExcerpt } from './discussionText'
import { useAttachmentPaste } from './useAttachmentPaste'
import { appendComposerBuffer, seedComposerBuffer, useComposerBuffer } from './useComposerBuffer'
import { useMentionSuggestions } from './useMentionSuggestions'
import { useT } from '../../i18n/useT'
import { Row } from '../../components/Row'
import { withCleanup } from '../../lib/withCleanup'
import { panelFrame } from '../../ui/lines'
import styles from './DraftList.module.css'
import text from './text.module.css'

export function DraftList({ disabled, drafts, draftEditBufferKey, draftEditId, mentionParticipants, nextPage, onDelete, onEdit, onNextPage, onOpenPosition, onPrevPage, onPublish, onPublishAll, onPublishSelected, onSelect, onSetEdit, onUploadAttachment, page, publishingAll, selected, sessionId, statuses }: { disabled: boolean; drafts: Draft[]; draftEditBufferKey: (draft: Draft) => string; draftEditId: string | null; mentionParticipants?: GitLabUser[]; nextPage: number | null; onDelete: (draft: Draft) => Promise<boolean>; onEdit: (draft: Draft, body: string) => Promise<boolean>; onNextPage: () => void; onOpenPosition: (position: Position) => void; onPrevPage: () => void; onPublish: (draft: Draft) => Promise<boolean>; onPublishAll: () => Promise<void>; onPublishSelected: () => Promise<void>; onSelect: (id: string) => void; onSetEdit: (draftId: string | null) => void; onUploadAttachment?: (file: File) => Promise<string | null>; page: number; publishingAll: boolean; selected: string[]; sessionId: string | null; statuses: Record<string, DraftStatus> }) {
  const t = useT()
  const confirm = useConfirm()
  const editButtons = useRef(new Map<string, HTMLButtonElement>())
  const returnFocusRef = useRef<string | null>(null)
  // A saved edit shows at once; GitLab's copy takes over when a refetch brings a changed body.
  const [savedEdits, setSavedEdits] = useState<Record<string, { base: string; body: string }>>({})
  useEffect(() => {
    // The edit button is enabled again only once the editor has closed; focus returns to it then, unless it went elsewhere.
    const id = returnFocusRef.current
    if (!id || draftEditId === id) return
    returnFocusRef.current = null
    if (!document.activeElement || document.activeElement === document.body) editButtons.current.get(id)?.focus({ preventScroll: true })
  }, [draftEditId])
  if (!drafts.length && page === 1) return null
  const selectedDrafts = drafts.filter((draft) => selected.includes(draft.id))
  const paged = nextPage !== null || page > 1
  return (
    <section aria-labelledby="draft-list-title" className={`${panelFrame()} ${styles.panel}`}>
      <div className={styles.body}>
        <Row gap={8}><PublishRoundedIcon color="primary" fontSize="small" /><h2 className={`${text.overline} ${text.muted}`} id="draft-list-title">{t('review.drafts.title')}</h2><Tag label={paged ? t('review.drafts.countOnPage', { count: drafts.length }) : t('review.drafts.count', { count: drafts.length })} /><Tooltip content={t('review.drafts.publishAllHint')}><span className={styles.publishAll}><Button disabled={disabled || publishingAll} onClick={() => void onPublishAll()} kind="secondary" icon={<PublishRoundedIcon />}>{publishingAll ? t('review.drafts.publishing') : t('review.drafts.publishAll')}</Button></span></Tooltip></Row>
        <NavList>
          {drafts.map((fetched) => {
            const savedEdit = savedEdits[fetched.id]
            const draft = savedEdit?.base === fetched.body ? { ...fetched, body: savedEdit.body } : fetched
            const status = statuses[draft.id] ?? 'idle'
            const excerpt = plainExcerpt(draft.body, 80)
            const name = t('review.drafts.name', { excerpt: plainExcerpt(draft.body, 20) })
            const editing = draftEditId === draft.id
            const place = draft.position ? `${draft.position.newPath}:${draft.position.newLine ?? draft.position.oldLine ?? 'file'}` : null
            const position = draft.position
            const secondary = status === 'unknown' ? t('review.drafts.status.unknown') : status === 'success' ? t('review.drafts.status.success') : status === 'error' ? t('review.drafts.status.error')
              : position && place ? <div className={styles.place}><Tooltip content={place}><TextLink aria-label={t('review.drafts.goToDiff', { place })} disabled={disabled} onClick={() => onOpenPosition(position)} truncate>{t('review.drafts.lineComment', { place })}</TextLink></Tooltip></div>
                : draft.discussionId ? t('review.drafts.reply') : t('review.drafts.newComment')
            return <li className={styles.draft} key={draft.id}>
              <Row className={styles.draftRow}>
                <Checkbox aria-label={t('review.drafts.select', { name })} checked={selected.includes(draft.id)} disabled={disabled} onCheckedChange={() => onSelect(draft.id)} />
                <div className={styles.draftText}><span className={`${text.body1} ${styles.excerptLine}`}><Tooltip content={draft.body} describes><p className={`${text.body2} ${text.truncate}`}>{excerpt || t('review.drafts.noBody')}</p></Tooltip></span><div className={`${text.body2} ${text.muted} ${text.truncate}`}>{secondary}</div></div>
                <Row className={styles.actions} gap={2}>
                  <Tooltip content={t('review.drafts.editTooltip')}><span><IconButton label={t('review.drafts.edit', { name })} disabled={disabled || editing || status === 'pending' || status === 'unknown' || status === 'success'} onClick={() => onSetEdit(draft.id)} ref={(element) => { if (element) editButtons.current.set(draft.id, element); else editButtons.current.delete(draft.id) }}><EditOutlinedIcon fontSize="small" /></IconButton></span></Tooltip>
                  <Tooltip content={t('review.drafts.publishTooltip')}><span><IconButton label={t('review.drafts.publish', { name })} disabled={disabled || status === 'pending' || status === 'unknown'} onClick={() => void onPublish(draft)}><PublishRoundedIcon fontSize="small" /></IconButton></span></Tooltip>
                  <Tooltip content={t('review.drafts.deleteTooltip')}><span><IconButton label={t('review.drafts.delete', { name })} disabled={disabled || status === 'pending'} onClick={() => void confirm({ cancelLabel: t('review.drafts.delete.cancel'), confirmLabel: t('review.drafts.delete.confirm'), destructive: true, message: excerpt, title: t('review.drafts.delete.title') }).then((ok) => { if (ok) void onDelete(draft) })}><DeleteOutlineRoundedIcon fontSize="small" /></IconButton></span></Tooltip>
                </Row>
              </Row>
              {editing ? <DraftEditor bufferKey={draftEditBufferKey(draft)} disabled={disabled} draft={draft} mentionParticipants={mentionParticipants} onUploadAttachment={onUploadAttachment} onClose={(editorHadFocus) => { if (editorHadFocus) returnFocusRef.current = draft.id; onSetEdit(null) }} onSave={async (body) => {
                const saved = await onEdit(draft, body)
                if (saved) setSavedEdits((current) => ({ ...current, [draft.id]: { base: fetched.body, body } }))
                return saved
              }} sessionId={sessionId} /> : null}
            </li>
          })}
        </NavList>
        {selectedDrafts.length > 0 ? <Row gap={8}><span className={`${text.caption} ${text.muted} ${styles.pushRest}`}>{t('review.drafts.selected', { count: selectedDrafts.length })}</span><Button disabled={disabled} onClick={() => void onPublishSelected()} kind="secondary" icon={<PublishRoundedIcon />}>{t('review.drafts.publishSelected')}</Button></Row> : null}
        {paged ? <Row className={styles.endRow} gap={4}><Button aria-label={t('review.drafts.page.previous')} disabled={page <= 1} onClick={onPrevPage}>{t('review.diff.page.previous')}</Button><span className={`${text.caption} ${text.muted}`}>{t('review.drafts.page.current', { page })}</span><Button aria-label={t('review.drafts.page.next')} disabled={nextPage === null} onClick={onNextPage}>{t('review.diff.page.next')}</Button></Row> : null}
      </div>
    </section>
  )
}

/**
 * Edits a pending-review comment in place. Its text is kept in the composer
 * buffer, so closing (Esc) or leaving the tab keeps it; 取消 of a changed text asks first.
 */
function DraftEditor({ bufferKey, disabled, draft, mentionParticipants, onClose, onSave, onUploadAttachment, sessionId }: { bufferKey: string; disabled: boolean; draft: Draft; mentionParticipants?: GitLabUser[]; onClose: (editorHadFocus: boolean) => void; onSave: (body: string) => Promise<boolean>; onUploadAttachment?: (file: File) => Promise<string | null>; sessionId: string | null }) {
  const t = useT()
  const { body, change, persistenceStatus } = useComposerBuffer(bufferKey, sessionId)
  const containerRef = useRef<HTMLDivElement | null>(null)
  const closeEditor = () => {
    const active = document.activeElement
    onClose(!active || active === document.body || Boolean(containerRef.current?.contains(active)))
  }
  const confirm = useConfirm()
  const [saving, setSaving] = useState(false)
  const seededRef = useRef(false)
  const editorRef = useRef<MarkdownEditorHandle | null>(null)
  const { containerRef: mentionContainerRef, editorProps: mentionEditorProps, handleKeyDown: handleMentionKeyDown, popup: mentionPopup } = useMentionSuggestions({ disabled: disabled || saving, editorRef, enabled: Boolean(sessionId), participants: mentionParticipants, value: body })
  const { onPasteImage, status: attachmentStatus, uploading } = useAttachmentPaste(editorRef, onUploadAttachment, (markdown) => { appendComposerBuffer(bufferKey, markdown) })
  useEffect(() => {
    // Start from the draft, or from the text kept when the edit was last closed.
    if (seededRef.current || persistenceStatus === 'hydrating') return
    seededRef.current = seedComposerBuffer(bufferKey, draft.body)
  }, [bufferKey, draft.body, persistenceStatus])
  const changed = body !== draft.body
  const close = () => {
    // An unchanged copy of the draft is not worth keeping.
    if (!changed) change('')
    closeEditor()
  }
  const cancel = async () => {
    if (changed && !await confirm({ cancelLabel: t('review.editor.discard.cancel'), confirmLabel: t('review.editor.discard.confirm'), destructive: true, title: t('review.drafts.discard.title') })) return
    change('')
    closeEditor()
  }
  const save = async () => {
    const trimmed = body.trim()
    if (disabled || saving || uploading || !changed || !trimmed) return
    setSaving(true)
    return await withCleanup(async () => {
      if (await onSave(trimmed)) {
        change('')
        closeEditor()
      }
    }, () => {
      setSaving(false)
    })
  }
  const handleKeyDown = (event: MarkdownEditorKeyEvent) => {
    if (handleMentionKeyDown(event)) return true
    if (event.key === 'Escape') { event.preventDefault(); close(); return true }
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) { event.preventDefault(); void save(); return true }
    return false
  }
  return <div className={styles.editor} data-composer="" ref={(element: HTMLDivElement | null) => { containerRef.current = element; mentionContainerRef(element) }}>
    <MarkdownEditor {...mentionEditorProps} autoFocus disabled={disabled || saving} label={t('review.drafts.editTooltip')} onChange={change} onKeyDown={handleKeyDown} onPasteImage={onPasteImage} ref={editorRef} value={body} />
    {mentionPopup}
    {attachmentStatus}
    <Row className={styles.endRow} gap={8}>
      <span className={`${text.caption} ${text.muted} ${styles.pushRest}`}>{t('review.editor.hint')}</span>
      <Button disabled={saving} onClick={() => void cancel()}>{t('review.editor.cancel')}</Button>
      <Button disabled={disabled || saving || uploading || !changed || !body.trim()} onClick={() => void save()} kind="primary">{saving ? t('review.editor.saving') : t('review.editor.save')}</Button>
    </Row>
  </div>
}

export type DraftStatus = 'idle' | 'pending' | 'success' | 'error' | 'unknown'
