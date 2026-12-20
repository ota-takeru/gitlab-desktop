import { Alert } from '../../ui/Alert'
import { useLayoutEffect, useRef, useState, type RefObject } from 'react'
import type { MarkdownEditorHandle } from '../../components/MarkdownEditor'
import { useT } from '../../i18n/useT'
import { attachmentErrorMessage, MAX_GITLAB_ATTACHMENT_BYTES } from '../../lib/attachments'
import { useAction } from '../../components/useAction'
import { StatusText } from '../../ui/Text'

/**
 * Uploads an image pasted into an editor and puts its Markdown at the caret, as
 * the comment composer does. A link whose upload finished after the editor
 * closed goes to `onDetached`, since the file is already on GitLab.
 */
export function useAttachmentPaste(editorRef: RefObject<MarkdownEditorHandle | null>, onUpload?: (file: File) => Promise<string | null>, onDetached?: (markdown: string) => void, target?: unknown, composer = false) {
  const t = useT()
  const { busy: uploading, run, isBusy } = useAction()
  const [error, setError] = useState<string | null>(null)
  const currentTarget = useRef(target)
  useLayoutEffect(() => { currentTarget.current = target }, [target])
  const mountedRef = useRef(true)
  useLayoutEffect(() => {
    mountedRef.current = true
    return () => { mountedRef.current = false }
  }, [])
  const upload = async (file: File) => {
    if (!onUpload || isBusy()) return
    if (file.size > MAX_GITLAB_ATTACHMENT_BYTES) { setError(t('review.attachment.tooLarge')); return }
    setError(null)
    return await run(async () => {
      const snippet = (await onUpload(file))?.trim()
      if (!snippet) return
      if (mountedRef.current && currentTarget.current === target && editorRef.current) editorRef.current.insertBlock(snippet)
      else onDetached?.(snippet)
    }).catch((caught: unknown) => {
      if (mountedRef.current && currentTarget.current === target) setError(attachmentErrorMessage(caught))
    })
  }
  const status = <>
    {uploading ? <StatusText aria-live="polite" as="span" size="sm">{t(composer ? 'review.composer.attach.uploadingNotice' : 'review.composer.attach.uploading')}</StatusText> : null}
    {error ? <Alert onClose={() => setError(null)} tone="danger">{error}</Alert> : null}
  </>
  return { onPasteImage: onUpload ? (file: File) => { void upload(file) } : undefined, status, uploading, isUploading: isBusy }
}
