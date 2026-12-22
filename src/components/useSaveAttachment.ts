import { useState } from 'react'

import { useT } from '../i18n/useT'
import type { AttachmentLink } from '../lib/attachmentLinks'
import { normalizeGitLabError, saveGitLabAttachment } from '../lib/gitlab'
import { useNotify } from './feedbackContext'

/** Saves an attached file where the user chooses, and says how it went; nothing is said when the user cancels. */
export function useSaveAttachment(sessionId: string | undefined) {
  const t = useT()
  const notify = useNotify()
  const [saving, setSaving] = useState(false)
  const save = ({ name, url }: Pick<AttachmentLink, 'name' | 'url'>) => {
    if (!sessionId || saving) return
    setSaving(true)
    saveGitLabAttachment(sessionId, url, name, t('common.attachment.saveTitle'))
      .then((saved) => { if (saved) notify({ message: t('common.attachment.saved', { name }), severity: 'success' }) })
      .catch((caught: unknown) => notify({ message: t('common.attachment.saveFailed', { message: normalizeGitLabError(caught).message, name }), severity: 'error' }))
      .finally(() => setSaving(false))
  }
  return { save, saving }
}
