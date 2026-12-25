import { convertFileSrc } from '@tauri-apps/api/core'

import { attachmentLink } from './attachmentLinks'
import { gitLabUrlOnInstance } from './instanceUrl'
import type { LocalImage } from './markdownLinks'
import { isTauri } from './runtime'

/** The scheme Rust answers (`SCHEME` in src-tauri/src/video.rs) and the CSP's `media-src` allows. */
const SCHEME = 'gitlab-video'

/**
 * The address a player reads a video from: Rust answers it in parts, reading the file from GitLab or from the linked
 * clone. Null outside the desktop app, and for an address that is no file of the connected GitLab, which is never read.
 */
export function videoAddress(sessionId: string, source: string | LocalImage, instanceUrl: string | undefined): string | null {
  if (!isTauri()) return null
  if (typeof source === 'string' && !(instanceUrl && isReadable(source, instanceUrl))) return null
  const fields = new URLSearchParams({ sessionId })
  if (typeof source === 'string') fields.set('url', source)
  else for (const name of ['path', 'projectId', 'revision', 'sourceBranch'] as const) {
    const value = source[name]
    if (value) fields.set(name, value)
  }
  return convertFileSrc(fields.toString(), SCHEME)
}

/** A project upload or a repository file, as Rust checks once more. */
function isReadable(url: string, instanceUrl: string): boolean {
  if (attachmentLink(url, instanceUrl)) return true
  return /^api\/v4\/projects\/\d+\/repository\/files\/[^/]+\/raw$/u.test(gitLabUrlOnInstance(url, instanceUrl)?.path ?? '')
}
