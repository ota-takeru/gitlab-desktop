import type { GitLabSession } from '../types/gitlab'
import { call } from './gitlab'

/**
 * Replaces the token of the saved connection without touching the account's
 * cache, unsent input or receipts. Rust uses the saved instance URL, works
 * without an active session, and refuses another user's token before changing
 * anything (INVALID_INPUT). The returned session has a new id.
 */
export async function reauthenticateGitLab(token: string): Promise<GitLabSession> {
  return call<GitLabSession>('reauthenticate_gitlab', { token })
}
