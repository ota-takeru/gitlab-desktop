import styles from './DraftList.module.css'
import { Button } from '../../ui/Button'
import { useEffect, useRef } from 'react'
import { useClickElsewhere } from '../../app/commands/useCommands'
import { useConfirm } from '../../components/feedbackContext'
import { type MarkdownEditorHandle, type MarkdownEditorKeyEvent } from '../../components/MarkdownEditor'
import { useAttachmentPaste } from './useAttachmentPaste'
import { appendComposerBuffer, seedComposerBuffer, useComposerBuffer } from '../../components/useComposerBuffer'
import { useMentionSuggestions } from './useMentionSuggestions'
import { useT } from '../../i18n/useT'
import { Row } from '../../ui/Row'
import { BufferedEditor } from '../../components/BufferedEditor'
import { useAction } from '../../components/useAction'
import { Hint } from '../../ui/Text'
import type { GitLabUser } from '../../types/gitlab'
import notes from './DiscussionList.module.css'

export function CommentEditor({ bufferKey, disabled, original, kind, mentionParticipants, onClose, onSave, onUploadAttachment, sessionId }: { bufferKey: string; disabled: boolean; original: string; kind: 'draft' | 'note'; mentionParticipants?: GitLabUser[]; onClose: (editorHadFocus: boolean) => void; onSave: (body: string) => Promise<boolean>; onUploadAttachment?: (file: File) => Promise<string | null>; sessionId: string | null }) {
  const t = useT()
  const { body, change, error, persistenceStatus, editorSession } = useComposerBuffer(bufferKey, sessionId)
  const containerRef = useRef<HTMLDivElement | null>(null)
  const closeEditor = () => {
    const active = document.activeElement
    onClose(!active || active === document.body || Boolean(containerRef.current?.contains(active)))
  }
  const confirm = useConfirm()
  const { busy: saving, run } = useAction()
  const seededRef = useRef(false)
  const editorRef = useRef<MarkdownEditorHandle | null>(null)
  const { containerRef: mentionContainerRef, editorProps: mentionEditorProps, handleKeyDown: handleMentionKeyDown, popup: mentionPopup } = useMentionSuggestions({ dismiss: () => close(), disabled: disabled || saving, editorRef, enabled: Boolean(sessionId), participants: mentionParticipants, value: body })
  const { onPasteImage, status: attachmentStatus, uploading } = useAttachmentPaste(editorRef, onUploadAttachment, (markdown) => { appendComposerBuffer(bufferKey, markdown, sessionId) })
  useEffect(() => {
    // Start from the draft, or from the text kept when the edit was last closed.
    if (seededRef.current || persistenceStatus === 'hydrating') return
    seededRef.current = seedComposerBuffer(bufferKey, original)
  }, [bufferKey, original, persistenceStatus])
  const changed = body !== original
  const close = () => {
    // An unchanged copy of the draft is not worth keeping.
    if (!changed) change('')
    editorSession.close()
    closeEditor()
  }
  // Kept open while it is being saved, and when the device could not keep the text.
  useClickElsewhere(containerRef, close, { when: !disabled && !saving && !uploading && !error })
  const cancel = async () => {
    if (changed && !await confirm({ cancelLabel: t('review.editor.discard.cancel'), confirmLabel: t('review.editor.discard.confirm'), destructive: true, title: t(kind === 'draft' ? 'review.drafts.discard.title' : 'review.note.discard.title') })) return
    change('')
    closeEditor()
  }
  const save = async () => {
    const trimmed = body.trim()
    if (disabled || saving || uploading || !changed || !trimmed) return
    return await run(async () => {
      if (await onSave(trimmed)) {
        change('')
        closeEditor()
      }
    }).catch(() => { /* Leave the input intact. The MR reports the error. */ })
  }
  const handleKeyDown = (event: MarkdownEditorKeyEvent) => {
    if (handleMentionKeyDown(event)) return true
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) { event.preventDefault(); void save(); return true }
    return false
  }
  return <div className={kind === 'note' ? notes.editor : styles.editor} data-composer="" ref={(element: HTMLDivElement | null) => { containerRef.current = element; mentionContainerRef(element) }}>
    <BufferedEditor {...mentionEditorProps} requestFocus editorSession={editorSession} disabled={disabled || saving} label={t(kind === 'draft' ? 'review.drafts.editTooltip' : 'review.note.editTooltip')} onChange={change} onKeyDown={handleKeyDown} onPasteImage={onPasteImage} ref={editorRef} value={body} />
    {mentionPopup}
    {attachmentStatus}
    <Row className={kind === 'note' ? notes.editorActions : styles.endRow} gap={8}>
      <Hint as="span" className={kind === 'note' ? notes.hint : styles.pushRest}>{t('review.editor.hint')}</Hint>
      <Button disabled={saving} onClick={() => void cancel()}>{t('review.editor.cancel')}</Button>
      <Button disabled={disabled || saving || uploading || !changed || !body.trim()} onClick={() => void save()} variant="solid">{saving ? t('review.editor.saving') : t('review.editor.save')}</Button>
    </Row>
  </div>
}
