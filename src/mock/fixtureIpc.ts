import { queryParams } from '../app/router/navigation'
/**
 * Development-only stand-in for the Rust IPC commands. It lets the real client
 * screens render in a browser with fixed data; nothing is sent to GitLab and
 * the session is labelled as fixture data.
 */
import { mockIPC, mockWindows } from '@tauri-apps/api/mocks'

import { createFixtureData, fixtureSession, fixtureUser, type FixtureMergeRequest } from './gitlabFixtures'
import { fixtureBlame, fixtureCommitDiff, fixtureHistoryCommit, fixtureHistoryMergeRequests } from './fileHistory'
import { createPipelineFixtures } from './pipelineFixtures'
import { sampleVideo } from './sampleVideo'
import { mentionsUser } from '../lib/mentionRanges'
import type { AwardEmoji, Discussion, Draft, GitLabAction, GitLabErrorShape, GitLabQuery, GitLabSnapshot, Note, QueryData, TreeEntry } from '../types/gitlab'

/**
 * - ready: network queries return the fixtures.
 * - loading: network queries never finish.
 * - error: network queries fail with a network error.
 * - empty: every collection is empty.
 * - stale: an old cached page is shown and the network refresh fails.
 */
export type FixtureState = 'ready' | 'loading' | 'error' | 'empty' | 'stale'

export const fixtureStates: readonly FixtureState[] = ['ready', 'loading', 'error', 'empty', 'stale']

export function parseFixtureState(value: string | null): FixtureState {
  return fixtureStates.find((state) => state === value) ?? 'ready'
}

const networkError: GitLabErrorShape = { code: 'NETWORK', detail: 'client error (Connect): invalid peer certificate: UnknownIssuer', message: '固定データ: 接続エラーの表示を確認するための応答です。' }
const STALE_AGE_MS = 2 * 60 * 60 * 1000

/** A picture whose colour tells the versions of a file apart. */
function sampleImage(version: string): string {
  const hue = [...version].reduce((sum, character) => (sum * 31 + character.charCodeAt(0)) % 360, 200)
  return `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><rect width="320" height="180" fill="hsl(${hue} 60% 45%)"/><circle cx="160" cy="90" r="50" fill="white"/></svg>`)}`
}

interface QueryInput { mode: 'cache' | 'network'; query: GitLabQuery }
interface MutateInput { action: GitLabAction }

export function installFixtureIpc(state: FixtureState): void {
  const now = Date.now()
  const data = createFixtureData(now)
  const pipelines = createPipelineFixtures()
  const drafts = new Map<string, Draft[]>()
  const localDrafts = new Map<string, { body: string; updatedAt: number }>()
  // Linked clones by project ID; the fixture never reads a real folder.
  const localRepositories = new Map<string, { path: string; projectPath: string }>()
  let localScanFolders: string[] = []
  const localFiles: Record<string, string> = {
    'assets/logo.svg': '<svg width="80" />\n',
    'docs/report.html': '<h1>Report</h1>\n<p>Final</p>\n',
    'notes/todo.md': '# 手元のメモ\n未追跡のファイルです。\n',
    'src/config.ts': '// 固定データ: ローカルの作業ツリー\nexport const name = \'fixture\'\nexport const region = \'jp\'\nexport const debug = false\n\nexport const enabled = true\nexport const limit = 20\nexport const local = true\nexport const retries = 3\n',
  }
  // Reactions by `<projectId>-<iid>` (the MR) or `<projectId>-<iid>:<noteId>` (a comment).
  const awards = new Map<string, AwardEmoji[]>()
  const doneTodos = new Set<string>()
  const sample = data.mergeRequests[0]
  if (sample) {
    awards.set(keyOf(sample.mergeRequest), [{ name: 'thumbsup', user: data.users[0] ?? fixtureUser }, { name: 'tada', user: fixtureUser }])
    const firstNote = sample.discussions.flatMap((discussion) => discussion.notes).find((item) => !item.system)
    if (firstNote) awards.set(`${keyOf(sample.mergeRequest)}:${firstNote.id}`, [{ name: 'eyes', user: data.users[1] ?? fixtureUser }, { name: 'rocket', user: data.users[0] ?? fixtureUser }])
  }
  let sequence = 0

  // `isTauri()` reads this flag; mockIPC provides the IPC internals.
  Object.defineProperty(globalThis, 'isTauri', { configurable: true, value: true })
  mockIPC((command, args) => {
    const payload = (args ?? {}) as Record<string, unknown>
    switch (command) {
      case 'runtime_info': return { appVersion: 'fixture', arch: 'x86_64', os: 'windows' }
      // `?lowMemory` shows the screens as they behave while the system is short of memory.
      case 'memory_pressure': return queryParams().has('lowMemory')
      case 'restore_session':
      case 'connect_gitlab':
      case 'connect_gitlab_from_glab': return fixtureSession
      case 'list_glab_connections': return []
      case 'query_gitlab': return query((payload.input as QueryInput))
      case 'mutate_gitlab': return mutate((payload.input as MutateInput).action)
      // The file arrives as raw bytes, and mockIPC does not pass on the header that names it.
      case 'upload_gitlab_attachment': return '[file](/uploads/fixture/file)'
      case 'get_local_draft': return localDrafts.get(String(payload.key)) ?? null
      case 'list_local_drafts': return [...localDrafts].filter(([key]) => {
        const { iid, projectId } = JSON.parse(key) as { iid: string; projectId: string }
        return iid === payload.iid && projectId === payload.projectId
      }).map(([key, draft]) => ({ ...draft, key }))
      case 'set_local_draft':
        if (payload.body) localDrafts.set(String(payload.key), { body: String(payload.body), updatedAt: Date.now() })
        else localDrafts.delete(String(payload.key))
        return null
      case 'clear_local_drafts':
        localDrafts.clear()
        return null
      case 'get_local_repository': return localRepositories.get(String(payload.projectId)) ?? null
      case 'link_local_repository': {
        const linked = { path: String(payload.path).trim().replace(/^"|"$/gu, ''), projectPath: String(payload.projectPath) }
        localRepositories.set(String(payload.projectId), linked)
        return linked
      }
      case 'unlink_local_repository':
        localRepositories.delete(String(payload.projectId))
        return null
      case 'get_local_changes': {
        const linked = localRepositories.get(String(payload.projectId))
        if (!linked) throw { code: 'NOT_FOUND', message: 'このプロジェクトにはローカルリポジトリが紐付けられていません。' } satisfies GitLabErrorShape
        // The untracked note is the uncommitted work; the config change is the one local commit.
        const untracked = { collapsed: false, deletedFile: false, diff: '@@ -0,0 +1,2 @@\n+# 手元のメモ\n+未追跡のファイルです。\n', newFile: true, newPath: 'notes/todo.md', oldPath: 'notes/todo.md', renamedFile: false, tooLarge: false, untracked: true }
        const committed = { collapsed: false, deletedFile: false, diff: '@@ -6,3 +6,4 @@\n export const enabled = true\n-export const limit = 10\n+export const limit = 20\n+export const local = true\n export const retries = 3\n', newFile: false, newPath: 'src/config.ts', oldPath: 'src/config.ts', renamedFile: false, tooLarge: false }
        // One file for each form a diff is shown in other than as lines or Markdown.
        const image = { ...committed, diff: 'Binary files a/assets/screen.png and b/assets/screen.png differ\n', newPath: 'assets/screen.png', oldPath: 'assets/screen.png' }
        const svg = { ...committed, diff: '@@ -1 +1 @@\n-<svg width="40" />\n+<svg width="80" />\n', newPath: 'assets/logo.svg', oldPath: 'assets/logo.svg' }
        const page = { ...committed, diff: '@@ -1,2 +1,2 @@\n <h1>Report</h1>\n-<p>Draft</p>\n+<p>Final</p>\n', newPath: 'docs/report.html', oldPath: 'docs/report.html' }
        const rendered = [image, svg, page]
        const scope = payload.scope === undefined ? null : String(payload.scope)
        const oneCommit = scope !== null && scope !== 'uncommitted'
        return {
          aheadCount: 1,
          behindCount: 0,
          branch: payload.sourceBranch ? String(payload.sourceBranch) : 'feature/local-fixture',
          comparedSha: String(payload.fromSha ?? payload.headSha),
          containsMrHead: true,
          diffs: scope === 'uncommitted' ? [untracked, ...rendered] : oneCommit ? [committed] : [untracked, committed, ...rendered],
          localCommits: [{ committedAt: Date.UTC(2026, 0, 5), sha: 'e'.repeat(40), title: '上限を手元で引き上げる' }],
          localHead: 'f'.repeat(40),
          rebase: null,
          repositoryPath: linked.path,
          truncated: false,
          untrackedCount: oneCommit ? 0 : 1,
          untrackedIncluded: oneCommit ? 0 : 1,
          untrackedMore: false,
        }
      }
      case 'get_local_file': {
        const content = localFiles[String(payload.path)]
        if (content === undefined) throw { code: 'NOT_FOUND', message: '作業ツリーにこのファイルがありません。' } satisfies GitLabErrorShape
        return { content }
      }
      case 'pick_local_repository_folder': return 'C:\\repos\\fixture-project'
      case 'get_local_status': {
        if (!localRepositories.has(String(payload.projectId))) throw { code: 'NOT_FOUND', message: 'このプロジェクトにはローカルリポジトリが紐付けられていません。' } satisfies GitLabErrorShape
        return { aheadCount: 1, behindCount: 0, branch: payload.sourceBranch ? String(payload.sourceBranch) : 'feature/local-fixture', changedCount: 1, conflictCount: 0, containsMrHead: true, countMore: false, localHead: 'f'.repeat(40), mrHeadPresent: true, rebase: null, untrackedCount: 1 }
      }
      case 'get_local_scan_folders': return localScanFolders
      case 'set_local_scan_folders':
        localScanFolders = (payload.folders as string[]).filter((folder, index, all) => all.indexOf(folder) === index)
        return localScanFolders
      case 'find_local_repository': {
        const projectId = String(payload.projectId)
        if (!localRepositories.has(projectId) && localScanFolders.length) localRepositories.set(projectId, { path: localScanFolders[0], projectPath: String(payload.projectPath) })
        return { declined: false, repository: localRepositories.get(projectId) ?? null }
      }
      case 'check_app_update': return { configured: false, downloaded: false, notes: null, version: null }
      case 'download_app_update': return null
      case 'get_pending_operation':
      case 'get_gitlab_avatar': return null
      // Only the files of a repository have a picture; an upload shows as one that cannot be read.
      case 'get_gitlab_image': return String(payload.url).includes('/repository/files/') ? sampleImage(String(payload.url)) : null
      case 'get_local_image': return sampleImage(String(payload.revision ?? ''))
      case 'get_gitlab_attachment_text': return 'build started\nbuild finished\n'
      case 'save_gitlab_attachment': return true
      case 'plugin:notification|is_permission_granted': return false
      case 'plugin:notification|request_permission': return 'denied'
      case 'plugin:image|new': return 1
      case 'plugin:window|is_maximized': return false
      case 'verify_session':
      case 'acknowledge_pending_operation':
      case 'cancel_gitlab_request':
      case 'clear_gitlab_cache':
      case 'disconnect_gitlab':
      case 'open_gitlab_url':
      case 'open_external_url':
      case 'open_token_creation_page':
      case 'plugin:notification|notify':
      case 'plugin:window|set_badge_count':
      case 'plugin:window|set_overlay_icon':
      case 'plugin:window|minimize':
      case 'plugin:window|toggle_maximize':
      case 'plugin:window|start_dragging':
      case 'plugin:window|internal_toggle_maximize':
      case 'plugin:resources|close': return null
      default:
        console.warn(`fixture IPC: unhandled command ${command}`)
        throw { code: 'UNSUPPORTED', message: `固定データでは未対応のコマンドです: ${command}` } satisfies GitLabErrorShape
    }
  }, { shouldMockEvents: true })
  // The one window, so getCurrentWindow() names it, as the close protection's onCloseRequested needs.
  mockWindows('main')
  // Rust answers a video's address in the app; here every video is the sample.
  Object.assign((globalThis as unknown as { __TAURI_INTERNALS__: object }).__TAURI_INTERNALS__, { convertFileSrc: () => sampleVideo })

  function query({ mode, query: request }: QueryInput): Promise<GitLabSnapshot | null> | GitLabSnapshot | null {
    if (mode === 'cache') return state === 'stale' ? snapshot(answer(request), 'cache', now - STALE_AGE_MS) : null
    if (state === 'loading') return new Promise(() => undefined)
    if (state === 'error' || state === 'stale') throw networkError
    return snapshot(answer(request), 'network', Date.now())
  }

  function snapshot(value: QueryData, source: 'cache' | 'network', fetchedAt: number): GitLabSnapshot {
    const result = state === 'empty' && Array.isArray(value) ? [] : value
    return { completeness: 'complete', data: result, fetchedAt, nextPage: null, source, totalPages: 1 }
  }

  function answer(request: GitLabQuery): QueryData {
    if ('page' in request && request.page > 1) return []
    switch (request.kind) {
      case 'projects': return data.projects.filter((project) => matches(`${project.name} ${project.pathWithNamespace}`, request.search))
      case 'project': return [...data.projects, ...data.personalProjects].find((project) => project.pathWithNamespace === request.path) ?? notFound()
      case 'users': return data.users.filter((user) => matches(`${user.name} ${user.username}`, request.search))
      case 'user': return data.users.find((user) => user.username.toLowerCase() === request.username.toLowerCase()) ?? null
      case 'userById': return data.users.find((user) => user.id === request.userId) ?? notFound()
      case 'userProjects': return data.personalProjects.filter((project) => project.pathWithNamespace.split('/')[0] === data.users.find((user) => user.id === request.userId)?.username && (request.includeArchived || !project.archived) && matches(`${project.name} ${project.pathWithNamespace}`, request.search))
      case 'groups': return data.groups.filter((group) => matches(`${group.name} ${group.fullPath}`, request.search))
      // A mention and a direct mention of one MR stack into one notification, a failed pipeline is another,
      // and a review request is left out of them.
      case 'todos': return [...data.mergeRequests.slice(0, 3).map(({ mergeRequest }, index) => ({ actionName: ['mentioned', 'build_failed', 'review_requested'][index], id: `todo-${mergeRequest.id}`, mergeRequest })), ...data.mergeRequests.slice(0, 1).map(({ mergeRequest }) => ({ actionName: 'directly_addressed', id: `todo-${mergeRequest.id}-2`, mergeRequest }))].filter(({ id }) => doneTodos.has(id) === Boolean(request.done)).map(({ actionName, id, mergeRequest }) => ({
        actionName,
        author: mergeRequest.author,
        body: mergeRequest.title,
        createdAt: mergeRequest.updatedAt,
        id,
        iid: mergeRequest.iid,
        projectId: mergeRequest.projectId,
        projectName: mergeRequest.projectPath ?? '',
        title: mergeRequest.title,
        webUrl: mergeRequest.webUrl,
      }))
      case 'branches': {
        // The default branch and each fixture MR's source branch, newest first.
        const items = data.mergeRequests.map((item) => item.mergeRequest).filter((mergeRequest) => mergeRequest.projectId === request.projectId)
        const branches = [
          ...items.map((mergeRequest) => ({ commit: { authorName: mergeRequest.author.name, committedDate: mergeRequest.updatedAt, id: mergeRequest.headSha ?? '', shortId: (mergeRequest.headSha ?? '').slice(0, 8), title: mergeRequest.title }, default: false, merged: mergeRequest.state === 'merged', name: mergeRequest.sourceBranch, protected: false, webUrl: '' })),
          // The repository's files are the first MR's, so the default branch is at its head.
          ...(items[0] ? [{ commit: { authorName: items[0].author.name, committedDate: items[0].updatedAt, id: items[0].headSha ?? '', shortId: (items[0].headSha ?? '').slice(0, 8), title: items[0].title }, default: true, merged: false, name: items[0].targetBranch, protected: true, webUrl: '' }] : []),
        ]
        return branches.filter((branch, index) => branches.findIndex((other) => other.name === branch.name) === index && matches(branch.name, request.search))
      }
      case 'mrs': return data.mergeRequests.map((item) => item.mergeRequest).sort((left, right) => Number(numberMatch(right.iid, request.search, request.projectId)) - Number(numberMatch(left.iid, request.search, request.projectId))).filter((mergeRequest) =>
        (request.state === 'all' || mergeRequest.state === request.state)
        && (!request.projectId || mergeRequest.projectId === request.projectId)
        && (!request.groupId || inGroup(mergeRequest.projectPath ?? '', request.groupId))
        && (!request.authorId || mergeRequest.author.id === request.authorId)
        && (!request.involvedUserId || mergeRequest.author.id === request.involvedUserId || Boolean(mergeRequest.assignees?.some((user) => user.id === request.involvedUserId)))
        && (!request.reviewerId || Boolean(mergeRequest.reviewers?.some((user) => user.id === request.reviewerId)))
        && (!request.assigneeId || Boolean(mergeRequest.assignees?.some((user) => user.id === request.assigneeId)))
        && (!request.labels?.length || request.labels.every((label) => mergeRequest.labels?.includes(label)))
        && (!request.sourceBranch || mergeRequest.sourceBranch === request.sourceBranch)
        && matchesMergeRequest(mergeRequest.iid, `${mergeRequest.title} ${mergeRequest.description}`, request.search, request.projectId))
      case 'mr': {
        const target = find(request)
        const shown = target.mergeRequest
        // GitLab checks again after a change such as marking ready: one read says so, the next has the result.
        if (shown.detailedMergeStatus === 'checking') target.mergeRequest = { ...shown, detailedMergeStatus: target.readyStatus }
        return shown
      }
      case 'discussions': return find(request).discussions
      case 'notes': return find(request).discussions.flatMap((discussion) => discussion.notes)
      case 'noteDiscussion': return find(request).discussions.find((discussion) => discussion.notes.some((note) => note.id === request.noteId)) ?? null
      // Newest first, as GitLab lists an MR's commits.
      case 'commits': return find(request).commits.map(({ createdAt, id, title }) => ({ createdAt, committedAt: createdAt, id, title })).reverse()
      case 'drafts': return drafts.get(keyOf(request)) ?? []
      case 'diffs': return find(request).diffs
      case 'commitDiff': return fixtureCommitDiff(request.sha, projectFiles(request.projectId))
        ?? data.mergeRequests.filter(({ mergeRequest }) => mergeRequest.projectId === request.projectId).flatMap((item) => item.commits).find((commit) => commit.id === request.sha)?.diffs
        ?? notFound()
      case 'blame': return fixtureBlame(request.path, request.sha, request.startLine, request.endLine, projectFiles(request.projectId)[request.path]) ?? notFound()
      case 'commitMergeRequests': {
        const inProject = data.mergeRequests.filter(({ mergeRequest }) => mergeRequest.projectId === request.projectId)
        const earlier = fixtureHistoryMergeRequests(request.sha)
        if (earlier) return earlier.map((mr) => ({ ...mr, projectId: request.projectId, state: 'merged', webUrl: (inProject[0]?.mergeRequest.webUrl ?? '').replace(/\d+$/u, mr.iid) }))
        return inProject.filter(({ commits, mergeRequest }) => mergeRequest.headSha === request.sha || commits.some((commit) => commit.id === request.sha))
          .map(({ mergeRequest: mr }) => ({ iid: mr.iid, projectId: mr.projectId, state: mr.state, title: mr.title, webUrl: mr.webUrl }))
      }
      case 'repositoryCommits': {
        // The repository's history is the commits of its fixture MRs; a source branch has its MR's only.
        const items = data.mergeRequests.filter(({ mergeRequest }) => mergeRequest.projectId === request.projectId)
        const onBranch = items.filter(({ mergeRequest }) => mergeRequest.sourceBranch === request.ref)
        return request.page > 1 ? [] : (onBranch.length ? onBranch : items)
          .flatMap(({ commits, mergeRequest }) => commits.map((commit) => ({ authorName: mergeRequest.author.name, commit })))
          .filter(({ commit }, index, all) => all.findIndex((other) => other.commit.id === commit.id) === index)
          .filter(({ commit }) => !request.path || commit.diffs.some((diff) => [diff.newPath, diff.oldPath].some((path) => path === request.path || path.startsWith(`${request.path}/`))))
          .sort((left, right) => right.commit.createdAt.localeCompare(left.commit.createdAt))
          .map(({ authorName, commit: { createdAt, id, parentIds, title } }) => ({ authorName, committedAt: createdAt, createdAt, id, message: title, parentIds, title }))
      }
      case 'repositoryCommit': {
        const item = data.mergeRequests.filter(({ mergeRequest }) => mergeRequest.projectId === request.projectId).find(({ commits }) => commits.some((commit) => commit.id === request.sha))
        const commit = item?.commits.find((candidate) => candidate.id === request.sha)
        if (!item || !commit) return fixtureHistoryCommit(request.sha) ?? notFound()
        const { createdAt, id, parentIds, title } = commit
        return { authorName: item.mergeRequest.author.name, committedAt: createdAt, createdAt, id, message: title, parentIds, title }
      }
      case 'file': {
        const content = projectFiles(request.projectId)[request.path]
        return content === undefined ? notFound() : { content }
      }
      case 'tree': {
        // The project's repository is the files its fixture MRs touch.
        const prefix = request.path ? `${request.path}/` : ''
        const entries = new Map<string, TreeEntry>()
        for (const path of Object.keys(projectFiles(request.projectId))) {
          if (!path.startsWith(prefix)) continue
          const [name, ...rest] = path.slice(prefix.length).split('/')
          const entryPath = `${prefix}${name}`
          entries.set(entryPath, rest.length ? { id: blobId(`${entryPath}/`), name, path: entryPath, type: 'tree' } : { id: blobId(entryPath), name, path: entryPath, type: 'blob' })
        }
        return entries.size || !request.path ? [...entries.values()] : notFound()
      }
      case 'blob': {
        const entry = Object.entries(projectFiles(request.projectId)).find(([path]) => blobId(path) === request.sha)
        return entry ? { content: entry[1] } : notFound()
      }
      case 'approvals': {
        const { approvedBy } = find(request)
        return { approved: approvedBy.length > 0, approvedBy }
      }
      case 'mrApprovals': return request.items.map((item) => ({
        ...item,
        approvedBy: data.mergeRequests.find(({ mergeRequest }) => mergeRequest.projectPath === item.projectPath && mergeRequest.iid === item.iid)?.approvedBy.map((user) => user.id) ?? null,
      })) as unknown as QueryData
      case 'mrMergeChecks': {
        const { mergeRequest: mr } = data.mergeRequests.find(({ mergeRequest }) => mergeRequest.projectPath === request.projectPath && mergeRequest.iid === request.iid) ?? notFound()
        const failed = {
          ci_must_pass: mr.pipeline?.status !== 'success',
          conflict: mr.hasConflicts === true,
          discussions_not_resolved: mr.blockingDiscussionsResolved === false,
          draft_status: mr.draft === true,
          need_rebase: mr.detailedMergeStatus === 'need_rebase',
        }
        return Object.entries(failed).map(([identifier, fails]) => ({ identifier, status: fails ? 'failed' : 'success' }))
      }
      // As GitLab works them out: who wrote, reviews or is assigned, who commented, then who is mentioned.
      case 'mrParticipants': {
        const target = find(request)
        const { assignees = [], author, description, reviewers = [] } = target.mergeRequest
        const notes = notesOf(target)
        const mentioned = data.users.filter((user) => [description, ...notes.map((item) => item.body)].some((text) => mentionsUser(text, user.username)))
        return [...new Map([author, ...reviewers, ...assignees, ...notes.map((item) => item.author), ...mentioned].map((user) => [user.id, user])).values()]
      }
      case 'mrAwards': return awards.get(keyOf(find(request).mergeRequest)) ?? []
      case 'noteAwards': {
        const target = data.mergeRequests.find(({ mergeRequest }) => mergeRequest.projectPath === request.projectPath && mergeRequest.iid === request.iid) ?? notFound()
        return notesOf(target).filter((item) => !item.system).map((item) => ({ awards: awards.get(`${keyOf(target.mergeRequest)}:${item.id}`) ?? [], lastEditedAt: item.updatedAt ?? null, noteId: item.id }))
      }
      case 'mrPipelines': return pipelines.pipelinesOf(find(request).mergeRequest).map((item) => ({ ...item.pipeline }))
      case 'pipeline': return { ...pipelines.pipeline(request.pipelineId).pipeline }
      case 'pipelineJobs': return pipelines.pipeline(request.pipelineId).jobs.map((job) => ({ ...job }))
      case 'jobTrace': return pipelines.trace(request.jobId)
      case 'labels': return data.labels.filter((label) => matches(label.name, request.search))
      case 'milestones': return data.milestones.filter((milestone) => matches(milestone.title, request.search))
      case 'descriptionTemplates': return [
        { content: '## 概要\n\n## 変更内容\n\n## 確認方法\n', id: 'Default', name: 'Default', scope: 'project' },
        { content: '## 不具合\n\n## 原因\n\n## 修正\n', id: 'Bug', name: 'Bug', scope: 'project' },
      ]
      case 'commentTemplates': return [
        { content: 'LGTM :thumbsup:', id: 'gid://gitlab/Users::SavedReply/1', name: 'LGTM', scope: 'user' },
        { content: 'テストを追加してください。', id: 'gid://gitlab/Projects::SavedReply/1', name: 'テスト追加依頼', scope: 'project' },
      ]
      // Each fixture commit stands for one push, newest first.
      case 'mrVersions': {
        const target = find(request)
        return target.commits.map((commit, index) => ({
          baseCommitSha: target.mergeRequest.diffRefs?.baseSha ?? '',
          createdAt: commit.createdAt,
          headCommitSha: commit.id,
          id: String(1000 + index),
          realSize: String(commit.diffs.length),
          startCommitSha: target.mergeRequest.diffRefs?.startSha ?? '',
          state: 'collected',
        })).reverse()
      }
      // The files changed by the commits after the start (a commit or the target branch) up to the end, the latest change of each.
      case 'versionCompare': {
        const { commits, mergeRequest } = find(request)
        const from = request.fromSha === mergeRequest.diffRefs?.baseSha ? -1 : commits.findIndex((commit) => commit.id === request.fromSha)
        const to = commits.findIndex((commit) => commit.id === request.toSha)
        if ((from < 0 && request.fromSha !== mergeRequest.diffRefs?.baseSha) || to < 0) return notFound()
        const byPath = new Map(commits.slice(from + 1, to + 1).flatMap((commit) => commit.diffs).map((diff) => [diff.newPath, diff]))
        return [...byPath.values()]
      }
    }
  }

  function mutate(action: GitLabAction): null {
    const target = find(action)
    const discussion = 'discussionId' in action && action.discussionId ? target.discussions.find((item) => item.id === action.discussionId) : undefined
    switch (action.kind) {
      case 'comment':
        target.discussions.push({ id: nextId('discussion'), individualNote: !action.thread, notes: [note(action.body, action.position ?? null, action.thread)] })
        break
      case 'reply':
        discussion?.notes.push(note(action.body, discussion.notes[0]?.position ?? null, Boolean(discussion.notes[0]?.resolvable)))
        break
      case 'editNote':
        for (const item of notesOf(target)) if (item.id === action.noteId) Object.assign(item, { body: action.body, updatedAt: new Date().toISOString() })
        break
      case 'deleteNote':
        target.discussions = target.discussions
          .map((item) => ({ ...item, notes: item.notes.filter((candidate) => candidate.id !== action.noteId) }))
          .filter((item) => item.notes.length > 0)
        break
      case 'resolve':
        for (const item of discussion?.notes ?? []) item.resolved = action.resolved
        break
      case 'saveDraft':
        drafts.set(keyOf(action), [...drafts.get(keyOf(action)) ?? [], { body: action.body, discussionId: action.discussionId ?? null, id: nextId('draft'), position: action.position ?? null }])
        break
      case 'editDraft':
        drafts.set(keyOf(action), (drafts.get(keyOf(action)) ?? []).map((draft) => draft.id === action.draftId ? { ...draft, body: action.body } : draft))
        break
      case 'deleteDraft':
      case 'publishDraft': {
        const list = drafts.get(keyOf(action)) ?? []
        const draft = list.find((item) => item.id === action.draftId)
        drafts.set(keyOf(action), list.filter((item) => item.id !== action.draftId))
        if (action.kind === 'publishDraft' && draft) {
          const parent = draft.discussionId ? target.discussions.find((item) => item.id === draft.discussionId) : undefined
          if (parent) parent.notes.push(note(draft.body, parent.notes[0]?.position ?? null, Boolean(parent.notes[0]?.resolvable)))
          else target.discussions.push({ id: nextId('discussion'), individualNote: false, notes: [note(draft.body, draft.position, true)] })
        }
        break
      }
      case 'approve':
        if (!target.approvedBy.some((user) => user.id === fixtureUser.id)) target.approvedBy.push(fixtureUser)
        break
      case 'unapprove':
        target.approvedBy = target.approvedBy.filter((user) => user.id !== fixtureUser.id)
        break
      case 'setAssignees':
      case 'setReviewers': {
        const users = action.userIds.map((id) => data.users.find((user) => user.id === id)).filter((user) => user !== undefined)
        target.mergeRequest = { ...target.mergeRequest, [action.kind === 'setAssignees' ? 'assignees' : 'reviewers']: users }
        break
      }
      case 'setDescription':
        if ((target.mergeRequest.description ?? '') !== action.expectedDescription) throw { code: 'INVALID_INPUT', message: 'The merge request changed. Refresh it and try again.' } satisfies GitLabErrorShape
        target.mergeRequest = { ...target.mergeRequest, description: action.description }
        break
      case 'uploadAttachment':
        break
      case 'addAward':
      case 'removeAward': {
        const key = action.noteId ? `${keyOf(action)}:${action.noteId}` : keyOf(action)
        const others = (awards.get(key) ?? []).filter((award) => !(award.name === action.name && award.user.id === fixtureUser.id))
        awards.set(key, action.kind === 'addAward' ? [...others, { name: action.name, user: fixtureUser }] : others)
        break
      }
      case 'markTodoDone':
        doneTodos.add(action.todoId)
        break
      case 'retryJob':
      case 'cancelJob':
      case 'playJob':
      case 'retryPipeline':
      case 'cancelPipeline':
        pipelines.mutate(action)
        break
      // Merge operations change only the fixture's own copy, the way GitLab would answer.
      case 'merge':
        if (target.mergeRequest.headSha !== action.sha) stale()
        target.mergeRequest = action.autoMerge
          ? { ...target.mergeRequest, autoMerge: true }
          : { ...target.mergeRequest, detailedMergeStatus: 'not_open', state: 'merged' }
        break
      case 'cancelAutoMerge':
        target.mergeRequest = { ...target.mergeRequest, autoMerge: false }
        break
      case 'rebase':
        if (target.mergeRequest.headSha !== action.sha) stale()
        target.mergeRequest = { ...target.mergeRequest, detailedMergeStatus: target.mergeRequest.detailedMergeStatus === 'need_rebase' ? 'mergeable' : target.mergeRequest.detailedMergeStatus, divergedCommitsCount: 0 }
        break
      case 'setState':
        if (target.mergeRequest.state !== (action.stateEvent === 'close' ? 'opened' : 'closed')) stale()
        target.mergeRequest = { ...target.mergeRequest, detailedMergeStatus: action.stateEvent === 'close' ? 'not_open' : target.mergeRequest.draft ? 'draft_status' : 'mergeable', state: action.stateEvent === 'close' ? 'closed' : 'opened' }
        break
      case 'setTitle': {
        if (target.mergeRequest.title !== action.expectedTitle) stale()
        const draft = /^\s*(?:\[draft\]|\(draft\)|draft:)/iu.test(action.title)
        const statusChange = target.mergeRequest.state === 'opened' && draft !== target.mergeRequest.draft
        target.mergeRequest = { ...target.mergeRequest, draft, title: action.title, ...(statusChange ? { detailedMergeStatus: draft ? 'draft_status' : 'checking' } : {}) }
        break
      }
      case 'setLabels':
        target.mergeRequest = { ...target.mergeRequest, labels: [...(target.mergeRequest.labels ?? []).filter((label) => !action.removeLabels.includes(label)), ...action.addLabels.filter((label) => !target.mergeRequest.labels?.includes(label))] }
        break
      case 'setMilestone':
        if ((target.mergeRequest.milestone?.id ?? null) !== action.expectedMilestoneId) stale()
        target.mergeRequest = { ...target.mergeRequest, milestone: data.milestones.find((milestone) => milestone.id === action.milestoneId) ?? null }
        break
      case 'requestChanges':
      case 'rerequestReview':
        break
      case 'applySuggestions':
        if (target.mergeRequest.headSha !== action.headSha) throw { code: 'INVALID_INPUT', message: 'MRが更新されています。再読み込みしてから再試行してください。' } satisfies GitLabErrorShape
        for (const item of notesOf(target)) {
          for (const suggestion of item.suggestions ?? []) if (action.suggestionIds.includes(suggestion.id)) Object.assign(suggestion, { appliable: false, applied: true })
        }
        break
    }
    return null
  }

  function stale(): never {
    throw { code: 'INVALID_INPUT', message: 'MRが更新されています。再読み込みしてから再試行してください。' } satisfies GitLabErrorShape
  }

  // GitLab accepts a group's ID or its path; the fixture resolves either.
  function inGroup(projectPath: string, groupId: string): boolean {
    const path = data.groups.find((group) => group.id === groupId)?.fullPath ?? groupId
    return projectPath.startsWith(`${path}/`)
  }

  function projectFiles(projectId: string): Record<string, string> {
    const previewReadme = projectId === '101' ? {
      'README.md': '# Desktop Client\n\nGitLabのマージリクエストをレビューする、Windows向けデスクトップクライアントです。\n\n## 主な機能\n\n- **差分レビュー**：変更と関連スレッドを同じ画面で閲覧\n- **Blame**：行の変更コミットと関連MRを確認\n- **キャッシュ**：表示済みの情報を再利用\n\n## 技術スタック\n\nTypeScript / React / Tauri / Rust\n\n> [!note]\n> 開発用の固定データによる表示です。\n\n<p align="center"><img src="assets/logo.png" alt="ロゴ" width="160"></p>\n\n<details>\n<summary>詳しい設定</summary>\n\n中の **Markdown** も表示します。\n\n</details>\n',
    } : {}
    return Object.assign({}, previewReadme, ...data.mergeRequests.filter(({ mergeRequest }) => mergeRequest.projectId === projectId).map((item) => item.files))
  }

  function find(ref: { projectId: string; iid: string }): FixtureMergeRequest {
    return data.mergeRequests.find(({ mergeRequest }) => mergeRequest.projectId === ref.projectId && mergeRequest.iid === ref.iid) ?? notFound()
  }

  function note(body: string, position: Note['position'], resolvable: boolean): Note {
    return { author: fixtureUser, body, createdAt: new Date().toISOString(), id: nextId('note'), position, resolvable, resolved: false, system: false }
  }

  function nextId(prefix: string): string {
    sequence += 1
    return `fixture-${prefix}-${sequence}`
  }
}

function notesOf(target: FixtureMergeRequest): Note[] {
  return target.discussions.flatMap((discussion: Discussion) => discussion.notes)
}

function keyOf(ref: { projectId: string; iid: string }): string {
  return `${ref.projectId}-${ref.iid}`
}

function matches(text: string, search: string): boolean {
  return !search.trim() || text.toLowerCase().includes(search.trim().toLowerCase())
}

// Mirrors the Rust client: within a project, `!123` names the MR alone, while
// `123` leads with that MR and also matches text. Elsewhere a number is text.
function matchesMergeRequest(iid: string, text: string, search: string, projectId: string | undefined): boolean {
  if (projectId && /^!\d+$/.test(search.trim())) return numberMatch(iid, search, projectId)
  return numberMatch(iid, search, projectId) || matches(text, search)
}

function numberMatch(iid: string, search: string, projectId: string | undefined): boolean {
  return Boolean(projectId) && /^!?\d+$/.test(search.trim()) && iid === search.trim().replace(/^!/, '')
}

/** A stable 40-digit id per path, standing in for GitLab's blob ids. */
function blobId(path: string): string {
  let hash = 0x811c9dc5
  for (const char of path) hash = Math.imul(hash ^ char.codePointAt(0)!, 0x01000193) >>> 0
  return hash.toString(16).padStart(8, '0').repeat(5)
}

function notFound(): never {
  throw { code: 'NOT_FOUND', message: '固定データにありません。' } satisfies GitLabErrorShape
}
