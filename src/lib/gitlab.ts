import { invoke, isTauri as tauriIsTauri } from '@tauri-apps/api/core'

import { hasMessage, translate } from '../i18n/i18n'
import { reportSaveFailure } from './saveFailures'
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

export function isTauri(): boolean {
  return tauriIsTauri()
}

export function createRequestId(prefix = 'gitlab'): string {
  const randomUuid = globalThis.crypto?.randomUUID?.()
  return randomUuid ? `${prefix}-${randomUuid}` : `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2)}`
}

export async function connectGitLab(input: ConnectGitLabInput): Promise<GitLabSession> {
  ensureDesktop()
  try {
    return await invoke<GitLabSession>('connect_gitlab', { input })
  } catch (error) {
    throw normalizeGitLabError(error)
  }
}

/** Returns only the HTTPS hosts with credentials already saved by glab. */
export async function listGlabConnections(): Promise<string[]> {
  ensureDesktop()
  try {
    return await invoke<string[]>('list_glab_connections')
  } catch (error) {
    throw normalizeGitLabError(error)
  }
}

/**
 * Imports a credential that glab already keeps for the requested GitLab
 * origin. The credential itself never crosses into the frontend; Rust reads
 * it and returns only the normal, typed session DTO.
 */
export async function connectGitLabFromGlab(url: string): Promise<GitLabSession> {
  ensureDesktop()
  try {
    return await invoke<GitLabSession>('connect_gitlab_from_glab', { url })
  } catch (error) {
    throw normalizeGitLabError(error)
  }
}

export async function restoreGitLabSession(): Promise<GitLabSession | null> {
  ensureDesktop()
  try {
    return await invoke<GitLabSession | null>('restore_session')
  } catch (error) {
    throw normalizeGitLabError(error)
  }
}

/** Confirms a restored session's account with GitLab; resolves when GitLab cannot be reached. */
export async function verifyGitLabSession(sessionId: string): Promise<void> {
  ensureDesktop()
  try {
    await invoke<void>('verify_session', { sessionId })
  } catch (error) {
    throw normalizeGitLabError(error)
  }
}

export async function disconnectGitLab(sessionId: string): Promise<void> {
  ensureDesktop()
  try {
    await invoke<void>('disconnect_gitlab', { sessionId })
  } catch (error) {
    throw normalizeGitLabError(error)
  }
}

export async function queryGitLab<Q extends GitLabQuery>({
  background = false,
  mode,
  query,
  requestId = createRequestId('query'),
  sessionId,
}: QueryGitLabInput<Q>): Promise<GitLabSnapshot<GitLabQueryData<Q>> | null> {
  ensureDesktop()
  try {
    const snapshot = await invoke<GitLabSnapshot<GitLabQueryData<Q>> | null>('query_gitlab', {
      input: { background, mode, query, requestId, sessionId },
    })
    if (snapshot?.saveFailed) reportSaveFailure()
    // Rust sends a saved answer as it was saved, still marked with where it first came from.
    return snapshot && mode === 'cache' ? { ...snapshot, source: 'cache' } : snapshot
  } catch (error) {
    throw normalizeGitLabError(error)
  }
}

export async function mutateGitLab({
  action,
  localDraftKey,
  requestId = createRequestId('mutation'),
  sessionId,
}: MutateGitLabInput): Promise<void> {
  ensureDesktop()
  try {
    const input = localDraftKey === undefined
      ? { action, requestId, sessionId }
      : { action, localDraftKey, requestId, sessionId }
    await invoke<void>('mutate_gitlab', {
      input,
    })
  } catch (error) {
    throw normalizeGitLabError(error)
  }
}

export async function clearGitLabCache(sessionId: string): Promise<void> {
  ensureDesktop()
  try {
    await invoke<void>('clear_gitlab_cache', { sessionId })
  } catch (error) {
    throw normalizeGitLabError(error)
  }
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
  ensureDesktop()
  try {
    await invoke<void>('open_gitlab_url', { sessionId, url })
  } catch (error) {
    throw normalizeGitLabError(error)
  }
}

/** Opens a http(s) link from a comment or description in the default browser. */
export async function openExternalUrl(url: string): Promise<void> {
  ensureDesktop()
  try {
    await invoke<void>('open_external_url', { url })
  } catch (error) {
    throw normalizeGitLabError(error)
  }
}

/**
 * Opens GitLab's page for a new token on the given instance, also before a
 * connection exists. Rust validates the HTTPS origin and opens only that page.
 */
export async function openTokenCreationPage(instanceUrl: string): Promise<void> {
  ensureDesktop()
  try {
    await invoke<void>('open_token_creation_page', { instanceUrl })
  } catch (error) {
    throw normalizeGitLabError(error)
  }
}

/**
 * Returns a GitLab avatar as a `data:` URL, or null when Rust declines it
 * (external host, not an image, too large). The webview never loads GitLab
 * image URLs directly, so the strict `img-src` CSP stays unchanged.
 */
export async function getGitLabAvatar(sessionId: string, url: string): Promise<string | null> {
  if (!isTauri()) return null
  try {
    return await invoke<string | null>('get_gitlab_avatar', { sessionId, url })
  } catch (error) {
    throw normalizeGitLabError(error)
  }
}

/** Retrieves an authenticated GitLab upload only when Rust validates its
 * origin, path, MIME type and size. External Markdown images stay blocked. */
export async function getGitLabImage(sessionId: string, url: string): Promise<string | null> {
  if (!isTauri()) return null
  try {
    return await invoke<string | null>('get_gitlab_image', { sessionId, url })
  } catch (error) {
    throw normalizeGitLabError(error)
  }
}

/**
 * Reads a cached page immediately and then asks Rust for a network refresh.
 * Each callback is guarded by the caller's lifecycle, so a page can unmount
 * while an IPC request is still in flight without updating stale UI.
 */
export async function queryCacheFirst<Q extends GitLabQuery>(
  input: Omit<QueryGitLabInput<Q>, 'mode'>,
  callbacks: {
    onSnapshot: (snapshot: GitLabSnapshot<GitLabQueryData<Q>>) => void
    onError: (error: GitLabCommandError) => void
  },
): Promise<void> {
  const requestId = input.requestId ?? createRequestId('query')
  try {
    const cached = await queryGitLab({ ...input, mode: 'cache', requestId })
    if (cached) callbacks.onSnapshot(cached)
  } catch (error) {
    // A cache miss is represented by null. Storage failures still matter but
    // must not prevent a network request from recovering the page.
    if (error instanceof GitLabCommandError && error.code !== 'NOT_FOUND') callbacks.onError(error)
  }

  try {
    const fresh = await queryGitLab({ ...input, mode: 'network', requestId })
    if (fresh) callbacks.onSnapshot(fresh)
  } catch (error) {
    callbacks.onError(normalizeGitLabError(error))
  }
}

export function normalizeGitLabError(error: unknown): GitLabCommandError {
  if (error instanceof GitLabCommandError) return error

  if (isGitLabErrorShape(error)) {
    return new GitLabCommandError({
      code: normalizeErrorCode(error.code),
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
    'BUSY',
    'INVALID_INPUT',
    'STORAGE',
    'UNSUPPORTED',
    'TOO_LARGE',
    'UNKNOWN_OUTCOME',
    'CANCELLED',
    'UNKNOWN',
  ]
  return codes.includes(code as GitLabErrorCode) ? (code as GitLabErrorCode) : 'UNKNOWN'
}
