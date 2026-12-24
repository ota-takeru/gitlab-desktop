import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'

import { FileImage } from '../../components/FileImage'
import { HtmlPreview } from '../../components/HtmlPreview'
import { MarkdownBody } from '../../components/MarkdownBody'
import { MarkdownLinkProvider } from '../../components/MarkdownLinks'
import { FileVideo } from '../../components/RepositoryMedia'
import { useNotify } from '../../components/feedbackContext'
import { useMarkdownLinks } from '../../components/markdownLinksContext'
import { useSaveAttachment } from '../../components/useSaveAttachment'
import { useT } from '../../i18n/useT'
import type { AttachmentLink } from '../../lib/attachmentLinks'
import { renderedFileKind } from '../../lib/renderedFiles'
import { getGitLabAttachmentText, normalizeGitLabError, openGitLabUrl } from '../../lib/gitlab'
import { Alert } from '../../ui/Alert'
import { Button } from '../../ui/Button'
import { Dialog, DialogActions, DialogBody, DialogTitle } from '../../ui/Dialog'
import { Spinner } from '../../ui/Spinner'
import { Meta } from '../../ui/Text'
import { textClass } from '../../ui/textClass'
import { useConnection } from '../connections/connectionContext'
import styles from './AttachmentPreviewDialog.module.css'

/** How long the text of a closed preview stays in memory, so opening the same file again does not read it again. */
const TEXT_RETENTION_MS = 2 * 60_000

/**
 * Shows a file attached to a comment or description, read through Rust: an image, a video, or a text file, whose Markdown or HTML is
 * rendered. `attachment` is null while closed.
 */
export function AttachmentPreviewDialog({ attachment, onClose }: { attachment: AttachmentLink | null; onClose: () => void }) {
  const t = useT()
  const notify = useNotify()
  const { session } = useConnection()
  const { open } = useMarkdownLinks()
  const sessionId = session?.id
  const { save, saving } = useSaveAttachment(sessionId)
  // The file stays shown while the dialog fades out.
  const [last, setLast] = useState(attachment)
  if (attachment && attachment !== last) setLast(attachment)
  const shown = attachment ?? last
  const [sourceOf, setSourceOf] = useState<string | null>(null)
  const kind = renderedFileKind(shown?.name)
  const renderable = kind === 'markdown' || kind === 'html'
  const showSource = shown !== null && sourceOf === shown.url
  const text = useQuery({
    enabled: Boolean(sessionId && attachment && !attachment.image && !attachment.video),
    gcTime: TEXT_RETENTION_MS,
    queryFn: () => getGitLabAttachmentText(sessionId!, attachment!.url),
    queryKey: ['gitlab', sessionId ?? '', 'attachmentText', shown?.url ?? ''],
    retry: false,
    // An upload never changes: its address holds a secret made for that one file.
    staleTime: Infinity,
  })
  const openInBrowser = () => {
    if (!sessionId || !shown) return
    openGitLabUrl(sessionId, shown.url).catch((caught: unknown) => {
      notify({ message: t('common.link.openFailed', { message: normalizeGitLabError(caught).message }), severity: 'error' })
    })
  }
  return <Dialog onOpenChange={onClose} open={attachment !== null}>
    <DialogTitle>{shown?.name}</DialogTitle>
    <DialogBody dividers>
      {shown?.image ? <FileImage name={shown.name} sessionId={sessionId} source={shown.url} />
        : shown?.video ? <FileVideo instanceUrl={session?.instanceUrl} name={shown.name} sessionId={sessionId} source={shown.url} /> : <>
      {text.isPending ? <Spinner label={t('common.attachmentPreview.loading')} /> : null}
      {text.isError ? <Alert tone="danger">{t('common.attachmentPreview.failed', { message: normalizeGitLabError(text.error).message })}</Alert> : null}
      {text.isSuccess && text.data ? renderable && !showSource
        ? kind === 'html' ? <HtmlPreview content={text.data} title={shown?.name ?? ''} />
          : <MarkdownLinkProvider open={open && ((url) => { onClose(); open(url) })}><MarkdownBody body={text.data} size="body1" /></MarkdownLinkProvider>
        : <pre className={`${textClass('code', { wrap: 'anywhere' })} ${styles.text}`}>{text.data}</pre> : null}
      {text.isSuccess && !text.data ? <Meta>{t('common.attachmentPreview.empty')}</Meta> : null}
      </>}
    </DialogBody>
    <DialogActions>
      {renderable && text.data ? <Button onClick={() => setSourceOf(showSource ? null : shown!.url)}>{t(showSource ? 'common.attachmentPreview.showRendered' : 'common.attachmentPreview.showSource')}</Button> : null}
      <Button disabled={saving || !shown} onClick={() => { if (shown) save(shown) }}>{t('common.attachment.downloadShort')}</Button>
      <Button onClick={openInBrowser}>{t('common.attachmentPreview.openInBrowser')}</Button>
      <Button onClick={onClose}>{t('common.attachmentPreview.close')}</Button>
    </DialogActions>
  </Dialog>
}
