import { invoke } from '@tauri-apps/api/core'

import { translate } from '../i18n/i18n'
import { createRequestId, normalizeGitLabError } from './gitlab'
import { isTauri } from './runtime'
import { GitLabCommandError } from '../types/gitlab'

export const MAX_GITLAB_ATTACHMENT_BYTES = 10 * 1024 * 1024
/** Read by `upload_gitlab_attachment` in src-tauri/src/lib.rs. */
const UPLOAD_FIELDS_HEADER = 'x-upload-fields'

export interface UploadGitLabAttachmentInput {
  file: File
  iid: string
  projectId: string
  sessionId: string
}

/** Uploads one selected file and returns GitLab's Markdown reference. */
export async function uploadGitLabAttachment({ file, iid, projectId, sessionId }: UploadGitLabAttachmentInput): Promise<string> {
  if (!isTauri()) {
    throw new GitLabCommandError({ code: 'UNSUPPORTED', message: translate('common.attachments.desktopOnly') })
  }
  if (file.size > MAX_GITLAB_ATTACHMENT_BYTES) {
    throw new GitLabCommandError({ code: 'TOO_LARGE', message: translate('common.attachments.tooLarge') })
  }

  try {
    // The file goes as the raw request body; the rest goes in one header, form-encoded so a non-ASCII name stays ASCII.
    const fields = new URLSearchParams({ fileName: file.name, iid, projectId, requestId: createRequestId('attachment'), sessionId })
    return await invoke<string>('upload_gitlab_attachment', new Uint8Array(await file.arrayBuffer()), {
      headers: { [UPLOAD_FIELDS_HEADER]: fields.toString() },
    })
  } catch (caught) {
    throw normalizeGitLabError(caught)
  }
}

/** The message for a failed upload, by its error code. */
export function attachmentErrorMessage(error: unknown): string {
  const code = error && typeof error === 'object' && 'code' in error && typeof error.code === 'string' ? error.code : ''
  if (code === 'TOO_LARGE') return translate('review.attachment.tooLarge')
  if (code === 'FORBIDDEN') return translate('review.attachment.forbidden')
  if (code === 'AUTH_REQUIRED') return translate('review.attachment.authRequired')
  if (code === 'STORAGE') return translate('review.attachment.storage')
  if (code === 'UNKNOWN_OUTCOME') return translate('review.attachment.unknownOutcome')
  return translate('review.attachment.failed')
}
