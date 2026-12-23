import { invoke, type InvokeArgs } from '@tauri-apps/api/core'

import { hasMessage, translate } from '../i18n/i18n'
import { noteFailure } from './recentFailures'
import { isTauri } from './runtime'
import { reportSaveFailure } from './saveFailures'
import { noteRead, type NativeTiming } from './timings/recorder'
import {
  GitLabCommandError,
  isGitLabErrorShape,
  type GitLabAction,
  type GitLabErrorCode,
  type GitLabErrorShape,
  type GitLabQuery,
  type GitLabQueryData,
  type GitLabQueryMode,
  type GitLabSession,
  type GitLabSnapshot,
} from '../types/gitlab'

export interface ConnectGitLabInput {
  url: string
  token: string
}

export interface QueryGitLabInput<Q extends GitLabQuery> {
  sessionId: string
  query: Q
  mode: GitLabQueryMode
  signal?: AbortSignal
  requestId?: string
  /** A read no screen waits for; Rust runs it after the screen's own reads. */
  background?: boolean
}

export interface MutateGitLabInput {
  sessionId: string
  action: GitLabAction
  localDraftKey?: string
  requestId?: string
}

const browserError = (): GitLabErrorShape => ({
  code: 'UNSUPPORTED',
  message: translate('common.gitlab.browserUnavailable'),
})

export function createRequestId(prefix = 'gitlab'): string {
  return `${prefix}-${crypto.randomUUID()}`
}

/** Runs a native command, in the desktop app only, with its failure as a `GitLabCommandError`. */
export async function call<T>(...request: [command: string, args?: InvokeArgs]): Promise<T> {
  ensureDesktop()
  try {
    return await invoke<T>(...request)
  } catch (caught) {
    const error = normalizeGitLabError(caught)
    noteFailure(error)
    throw error
  }
}

export async function connectGitLab(input: ConnectGitLabInput): Promise<GitLabSession> {
  return call<GitLabSession>('connect_gitlab', { input })
}

/** Returns only the HTTPS hosts with credentials already saved by glab. */
export async function listGlabConnections(): Promise<string[]> {
  return call<string[]>('list_glab_connections')
}

/**
 * Imports a credential that glab already keeps for the requested GitLab
 * origin. The credential itself never crosses into the frontend; Rust reads
 * it and returns only the normal, typed session DTO.
 */
export async function connectGitLabFromGlab(url: string): Promise<GitLabSession> {
  return call<GitLabSession>('connect_gitlab_from_glab', { url })
}

export async function restoreGitLabSession(): Promise<GitLabSession | null> {
  return call<GitLabSession | null>('restore_session')
}

/** Starts with new saved data when the saved one is damaged; the damaged file is kept under another name until a logout. */
export async function setAsideDamagedStorage(): Promise<void> {
  return call<void>('set_aside_damaged_storage')
}

/** Confirms a restored session's account with GitLab; resolves when GitLab cannot be reached. */
export async function verifyGitLabSession(sessionId: string): Promise<void> {
  await call<void>('verify_session', { sessionId })
}

export async function disconnectGitLab(sessionId: string): Promise<void> {
  await call<void>('disconnect_gitlab', { sessionId })
}

/** An answer as Rust sends it: one read from GitLab has its timing. */
type TimedSnapshot<T> = GitLabSnapshot<T> & { timing?: NativeTiming }

export async function queryGitLab<Q extends GitLabQuery>({
  background = false,
  mode,
  query,
  requestId = createRequestId('query'),
  sessionId,
  signal,
}: QueryGitLabInput<Q>): Promise<GitLabSnapshot<GitLabQueryData<Q>> | null> {
  const read = () => call<TimedSnapshot<GitLabQueryData<Q>> | null>('query_gitlab', {
    input: { background, mode, query, requestId, sessionId },
  })
  const start = performance.now()
  const answer = mode === 'network' ? await readWhenAvailable(read, signal) : await read()
  noteRead({ end: performance.now(), hit: Boolean(answer), kind: query.kind, mode, requestId, start, timing: answer?.timing })
  // Rust times each network read; the screens get the answer without it.
  if (answer) delete answer.timing
  const snapshot: GitLabSnapshot<GitLabQueryData<Q>> | null = answer
  if (snapshot?.saveFailed) reportSaveFailure()
  // Rust sends a saved answer as it was saved, still marked with where it first came from.
  return snapshot && mode === 'cache' ? { ...snapshot, source: 'cache' } : snapshot
}

// Only native read admission failures are safe to repeat here. GitLab 429s
// keep their server-provided delay, and mutations never enter this path.
async function readWhenAvailable<T>(read: () => Promise<T>, signal?: AbortSignal): Promise<T> {
  const delays = [150, 350, 750, 1500]
  for (let attempt = 0; ; attempt++) {
    if (signal?.aborted) throw new GitLabCommandError({ code: 'CANCELLED', message: translate('common.gitlab.requestCancelled') })
    try {
      return await read()
    } catch (error) {
      if (!(error instanceof GitLabCommandError) || error.code !== 'QUEUE_BUSY' || attempt >= delays.length) throw error
      await new Promise<void>((resolve) => {
        const finish = () => {
          clearTimeout(timer)
          signal?.removeEventListener('abort', finish)
          resolve()
        }
        const timer = setTimeout(finish, delays[attempt])
        if (signal?.aborted) finish()
        else signal?.addEventListener('abort', finish, { once: true })
      })
    }
  }
}

export async function mutateGitLab({
  action,
  localDraftKey,
  requestId = createRequestId('mutation'),
  sessionId,
}: MutateGitLabInput): Promise<void> {
  const input = localDraftKey === undefined
    ? { action, requestId, sessionId }
    : { action, localDraftKey, requestId, sessionId }
  await call<void>('mutate_gitlab', {
    input,
  })
}

export async function clearGitLabCache(sessionId: string): Promise<void> {
  await call<void>('clear_gitlab_cache', { sessionId })
}

export async function cancelGitLabRequest(sessionId: string, requestId: string): Promise<void> {
  if (!isTauri()) return
  try {
    await invoke<void>('cancel_gitlab_request', { sessionId, requestId })
  } catch (error) {
    // Cancellation is best effort during unmount. A completed request or a
    // native shutdown should never turn into a visible page error.
    void error
  }
}

/** A commit's page on GitLab, under its project's page. */
export function commitUrl(projectUrl: string, sha: string): string {
  return `${projectUrl.replace(/\/+$/u, '')}/-/commit/${sha}`
}

export async function openGitLabUrl(sessionId: string, url: string): Promise<void> {
  await call<void>('open_gitlab_url', { sessionId, url })
}

/** Opens a http(s) link from a comment or description in the default browser. */
export async function openExternalUrl(url: string): Promise<void> {
  await call<void>('open_external_url', { url })
}

/**
 * Opens GitLab's page for a new token on the given instance, also before a
 * connection exists. Rust validates the HTTPS origin and opens only that page.
 */
export async function openTokenCreationPage(instanceUrl: string): Promise<void> {
  await call<void>('open_token_creation_page', { instanceUrl })
}

/**
 * Returns a GitLab avatar as a `data:` URL, or null when Rust declines it
 * (external host, not an image, too large). The webview never loads GitLab
 * image URLs directly, so the strict `img-src` CSP stays unchanged.
 */
export async function getGitLabAvatar(sessionId: string, url: string): Promise<string | null> {
  if (!isTauri()) return null
  return call<string | null>('get_gitlab_avatar', { sessionId, url })
}

/** Retrieves an authenticated GitLab upload only when Rust validates its
 * origin, path, MIME type and size. External Markdown images stay blocked. */
export async function getGitLabImage(sessionId: string, url: string): Promise<string | null> {
  if (!isTauri()) return null
  return call<string | null>('get_gitlab_image', { sessionId, url })
}

/**
 * Reads a text file attached to a comment or description. Rust reads only a project upload of the
 * connected GitLab, up to 1 MiB, as UTF-8 or the legacy encoding it most likely uses, and refuses a file that is not text.
 */
export async function getGitLabAttachmentText(sessionId: string, url: string): Promise<string> {
  return call<string>('get_gitlab_attachment_text', { sessionId, url })
}

/**
 * Asks where to save a file attached to a comment or description, in the system's dialog titled `title`, and downloads
 * it there through Rust. False when the user cancels. Only a project upload of the connected GitLab is read.
 */
export async function saveGitLabAttachment(sessionId: string, url: string, fileName: string, title: string): Promise<boolean> {
  return call<boolean>('save_gitlab_attachment', { fileName, sessionId, title, url })
}

export function normalizeGitLabError(error: unknown): GitLabCommandError {
  if (error instanceof GitLabCommandError) return error

  if (isGitLabErrorShape(error)) {
    return new GitLabCommandError({
      code: normalizeErrorCode(error.code),
      detail: error.detail,
      message: error.messageKey && hasMessage(error.messageKey) ? translate(error.messageKey, error.messageValues) : error.message,
      retryAfterMs: error.retryAfterMs,
    })
  }

  if (error instanceof Error) {
    return new GitLabCommandError({ code: 'UNKNOWN', message: error.message })
  }

  if (typeof error === 'string' && error.length > 0) {
    return new GitLabCommandError({ code: 'UNKNOWN', message: error })
  }

  return new GitLabCommandError({ code: 'UNKNOWN', message: translate('common.gitlab.commandFailed') })
}

function ensureDesktop(): void {
  if (!isTauri()) throw new GitLabCommandError(browserError())
}

function normalizeErrorCode(code: string): GitLabErrorCode {
  const codes: readonly GitLabErrorCode[] = [
    'AUTH_REQUIRED',
    'FORBIDDEN',
    'NOT_FOUND',
    'NETWORK',
    'TIMEOUT',
    'RATE_LIMITED',
    'QUEUE_BUSY',
    'BUSY',
    'INVALID_INPUT',
    'STORAGE',
    'STORAGE_DAMAGED',
    'UNSUPPORTED',
    'TOO_LARGE',
    'UNKNOWN_OUTCOME',
    'CANCELLED',
    'UNKNOWN',
  ]
  return codes.includes(code as GitLabErrorCode) ? (code as GitLabErrorCode) : 'UNKNOWN'
}
