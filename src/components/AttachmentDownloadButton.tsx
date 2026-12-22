import { useT } from '../i18n/useT'
import type { AttachmentLink } from '../lib/attachmentLinks'
import { IconButton } from '../ui/IconButton'
import DownloadOutlined from '../ui/icons/DownloadOutlined'
import styles from './AttachmentDownloadButton.module.css'
import { useSaveAttachment } from './useSaveAttachment'

/** Downloads an attached file, from beside its link in rendered Markdown. */
export function AttachmentDownloadButton({ attachment, sessionId }: { attachment: AttachmentLink; sessionId: string }) {
  const t = useT()
  const { save, saving } = useSaveAttachment(sessionId)
  return <IconButton className={styles.button} disabled={saving} label={t('common.attachment.download', { name: attachment.name })} onClick={() => save(attachment)} size="sm" tooltip={t('common.attachment.downloadShort')}><DownloadOutlined /></IconButton>
}
