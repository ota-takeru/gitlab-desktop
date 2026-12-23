import { Channel } from '@tauri-apps/api/core'
import { translate } from '../i18n/i18n'
import { GitLabCommandError, type Diff, type GitLabSnapshot, type MergeRequest } from '../types/gitlab'
import { call as callGitLab, normalizeGitLabError, queryGitLab } from './gitlab'
import type { LocalImage } from './markdownLinks'
import { isTauri } from './runtime'

/** A project's clone on this computer, linked by the user. */
export interface LocalRepository {
  path: string
  projectPath: string
}

/** A commit on the local HEAD that the MR head does not have. */
export interface LocalCommit {
  sha: string
  title: string
  /** In ms since the epoch. */
  committedAt: number
}

/** The part of the local work read: all of it, what is not committed, or one local commit by its SHA. */
export type LocalScope = 'all' | 'uncommitted' | { commit: string }

/** A rebase under way: the commit being applied of how many, when git says. */
export interface LocalRebase {
  step: number | null
  total: number | null
}

/** The linked clone's working tree against the MR head, read by git when asked. */
export interface LocalChanges {
  repositoryPath: string
  comparedSha: string
  /** Null in a repository with no commit yet. */
  localHead: string | null
  /** The branch HEAD is on, or the one being rebased. Null when HEAD is detached for another reason. */
  branch: string | null
  rebase: LocalRebase | null
  /** Whether the local HEAD has the MR head in its history. */
  containsMrHead: boolean
  /** Commits on HEAD that are not in the MR head; null when not counted. */
  aheadCount: number | null
  /** Commits in the MR head that are not on HEAD; null when not counted. With `aheadCount`, the histories diverged. */
  behindCount: number | null
  /** Untracked files found. */
  untrackedCount: number
  /** More untracked files exist than were counted. */
  untrackedMore: boolean
  /** Untracked files shown in `diffs`, as new files or as the new place of a deleted one; the rest are only counted. */
  untrackedIncluded: number
  diffs: Diff[]
  /** Commits on the local HEAD that the MR head does not have, newest first, each of which can be read alone. */
  localCommits: LocalCommit[]
  /** The diff was given up far past the size limit; later files are missing. */
  truncated: boolean
  /** When the local work was last changed, in ms since the epoch: the newest changed file in the work tree or unpushed commit. Null when neither has a time. */
  updatedAt: number | null
}

async function call<T>(command: string, args: Record<string, unknown>): Promise<T> {
  if (!isTauri()) throw new GitLabCommandError({ code: 'UNSUPPORTED', message: translate('common.localRepository.browserUnavailable') })
  return callGitLab<T>(command, args)
}

export function getLocalRepository(sessionId: string, projectId: string): Promise<LocalRepository | null> {
  return call('get_local_repository', { projectId, sessionId })
}

export function linkLocalRepository(sessionId: string, projectId: string, projectPath: string, path: string): Promise<LocalRepository> {
  return call('link_local_repository', { path, projectId, projectPath, sessionId })
}

export function unlinkLocalRepository(sessionId: string, projectId: string): Promise<void> {
  return call('unlink_local_repository', { projectId, sessionId })
}

/**
 * The reads below take the MR's source branch: of the linked clone and its
 * `git worktree`s, the one with that branch checked out is read, else the
 * linked folder.
 */

/** One file of the linked clone: of its working tree as it is now, or as the commit `revision` has it. */
export function getLocalFile(sessionId: string, projectId: string, path: string, sourceBranch?: string, revision?: string): Promise<{ content: string }> {
  return call('get_local_file', { path, projectId, revision, sessionId, sourceBranch })
}

/** An image of the linked clone as a `data:` URL; null when it is not an image the app shows. */
export async function getLocalImage(sessionId: string, { path, projectId, revision, sourceBranch }: LocalImage): Promise<string | null> {
  if (!isTauri()) return null
  return call<string | null>('get_local_image', { path, projectId, revision, sessionId, sourceBranch })
}

/** The folder chosen in the system folder picker, or null when cancelled. */
export function pickLocalRepositoryFolder(): Promise<string | null> {
  return call('pick_local_repository_folder', { title: translate('common.localRepository.pickFolderTitle') })
}

/**
 * The working tree against the MR head, or against `fromSha` when the local changes end a range of the MR's commits.
 * With `scope`, only the uncommitted work against the local HEAD, or one local commit against its parent; `fromSha` is then not used.
 */
export async function getLocalChanges(sessionId: string, projectId: string, headSha: string, sourceBranch?: string, fromSha?: string, scope: LocalScope = 'all', forceRefresh = false, onPreview?: (paths: string[]) => void): Promise<LocalChanges> {
  const channel = onPreview ? new Channel<string[]>() : undefined
  if (channel) channel.onmessage = (paths) => onPreview?.(paths)
  try {
    return await call('get_local_changes', { forceRefresh: forceRefresh || undefined, fromSha, headSha, onPreview: channel, projectId, scope: scope === 'all' ? undefined : scope === 'uncommitted' ? 'uncommitted' : scope.commit, sessionId, sourceBranch })
  } finally {
    if (channel) channel.onmessage = () => undefined
  }
}

/** A short summary of the linked clone against the MR head, read without a diff. */
export interface LocalStatus {
  localHead: string | null
  /** As in `LocalChanges`. */
  branch: string | null
  rebase: LocalRebase | null
  /** Whether the MR head commit has been fetched into the clone. */
  mrHeadPresent: boolean
  containsMrHead: boolean
  aheadCount: number | null
  behindCount: number | null
  /** Tracked paths with uncommitted changes. */
  changedCount: number
  /** Those of them whose conflict is not settled. */
  conflictCount: number
  untrackedCount: number
  /** More paths exist than were counted. */
  countMore: boolean
}

export function getLocalStatus(sessionId: string, projectId: string, headSha: string, sourceBranch?: string): Promise<LocalStatus> {
  return call('get_local_status', { headSha, projectId, sessionId, sourceBranch })
}

/** The folders searched for clones of projects that are not linked yet. */
export function getLocalScanFolders(sessionId: string): Promise<string[]> {
  return call('get_local_scan_folders', { sessionId })
}

export function setLocalScanFolders(sessionId: string, folders: string[]): Promise<string[]> {
  return call('set_local_scan_folders', { folders, sessionId })
}

/** The outcome of looking for a project's clone below the scan folders. */
export interface LocalRepositorySearch {
  /** The linked clone, or the one found and linked; null when none is found. */
  repository: LocalRepository | null
  /** The user unlinked the project, so it is linked only when searched for explicitly. */
  declined: boolean
}

/**
 * The linked clone, or else one found below the scan folders and linked. A
 * project the user unlinked is searched for only when `explicit`.
 */
export function findLocalRepository(sessionId: string, projectId: string, projectPath: string, explicit = false): Promise<LocalRepositorySearch> {
  return call('find_local_repository', { explicit, projectId, projectPath, sessionId })
}

/** Pages of the user's open MRs read for their projects, per condition. */
const OWN_MR_PAGES = 3

/** A project of the user's open MRs and what the search found for it. */
export interface OwnProjectSearch {
  projectId: string
  projectPath: string
  result: LocalRepositorySearch | null
  error: string | null
}

/**
 * Looks for the clones of the projects of open MRs the user authored or is
 * assigned to, linking those found, as when each MR is opened.
 */
export async function findOwnLocalRepositories(sessionId: string, userId: string): Promise<OwnProjectSearch[]> {
  const projects = new Map<string, string>()
  for (const own of [{ authorId: userId }, { assigneeId: userId }]) {
    for (let page: number | null = 1; page !== null && page <= OWN_MR_PAGES;) {
      const snapshot: GitLabSnapshot<MergeRequest[]> | null = await queryGitLab({ mode: 'network', query: { kind: 'mrs', page, search: '', state: 'opened', ...own }, sessionId })
      for (const mergeRequest of snapshot?.data ?? []) {
        if (mergeRequest.projectPath && !projects.has(mergeRequest.projectId)) projects.set(mergeRequest.projectId, mergeRequest.projectPath)
      }
      page = snapshot?.nextPage ?? null
    }
  }
  // One project at a time, so the folders are not walked for many projects at once.
  const results: OwnProjectSearch[] = []
  for (const [projectId, projectPath] of projects) {
    try {
      results.push({ error: null, projectId, projectPath, result: await findLocalRepository(sessionId, projectId, projectPath) })
    } catch (error) {
      results.push({ error: normalizeGitLabError(error).message, projectId, projectPath, result: null })
    }
  }
  return results
}

/** What the 「ローカルの変更」 button says about the clone: work not yet pushed, or why it cannot be compared. */
export function summarizeLocalStatus(status: LocalStatus, sourceBranch?: string, t = translate): { label: string; tone: 'changes' | 'warning' | 'quiet' } {
  // A branch made from the MR head also contains it, so its work is told apart by its name.
  if (onOtherBranch(status.branch, sourceBranch) || (!status.containsMrHead && status.branch !== sourceBranch)) return { label: t('common.localRepository.otherBranch'), tone: 'quiet' }
  const uncommitted = status.changedCount + status.untrackedCount
  const ahead = status.containsMrHead ? status.aheadCount ?? 0 : 0
  const parts = [
    status.conflictCount ? t('common.localRepository.conflicts', { count: status.conflictCount }) : null,
    status.rebase ? t('common.localRepository.rebasing') : null,
    uncommitted || status.countMore ? t(status.countMore ? 'common.localRepository.uncommittedMore' : 'common.localRepository.uncommitted', { count: uncommitted }) : null,
    ahead ? t('common.localRepository.unpushed', { count: ahead }) : null,
    !status.mrHeadPresent ? t('common.localRepository.notFetched')
      // Until a rebase ends, HEAD is on its way from the new base.
      : status.containsMrHead || status.rebase ? null
      // An amend or a rebase replaced commits of the MR; a pull would bring the old ones back.
      : status.aheadCount && status.behindCount ? t('common.localRepository.diverged', { ahead: status.aheadCount, behind: status.behindCount })
      : t('common.localRepository.pullNeeded'),
  ].filter(Boolean)
  if (!parts.length) return { label: t('common.localRepository.noChanges'), tone: 'quiet' }
  return { label: parts.join(' · '), tone: !status.conflictCount && (uncommitted || status.countMore || ahead) ? 'changes' : 'warning' }
}

/** Whether the clone is on a named branch other than the MR's source branch. A detached HEAD is not. */
export function onOtherBranch(branch: string | null, sourceBranch?: string): boolean {
  return Boolean(sourceBranch && branch && branch !== sourceBranch)
}
