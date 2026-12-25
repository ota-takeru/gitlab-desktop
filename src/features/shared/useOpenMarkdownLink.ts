import { currentHash } from '../../app/router/navigation'
import { useCallback, useLayoutEffect, useRef } from 'react'
import { useNotify } from '../../components/feedbackContext'
import { translate } from '../../i18n/i18n'
import { attachmentLink, type AttachmentLink } from '../../lib/attachmentLinks'
import { normalizeGitLabError, openExternalUrl, openGitLabUrl, queryGitLab } from '../../lib/gitlab'
import { parseGitLabPageUrl } from '../../lib/gitlabPageUrl'
import { gitLabUrlOnInstance } from '../../lib/instanceUrl'
import { parseMergeRequestUrl, type MergeRequestUrl } from '../../lib/mergeRequestUrl'
import { isTauri } from '../../lib/runtime'
import type { GitLabUser } from '../../types/gitlab'
import type { ReviewTab } from '../mergeRequests/MergeRequestDetail'
import { useAccountWatch, useConnection } from '../connections/connectionContext'
import type { Location } from '../../app/router/location'
import { locationFromGitLabUrl } from '../../app/router/gitlab'
import type { MrRef } from './personalWorkspace'

const RESERVED_PROFILE_PATHS = new Set([
  '404.html', '422.html', '500.html', '502.html', '503.html', 'admin', 'api', 'apple-touch-icon.png',
  'assets', 'autocomplete', 'dashboard', 'deploy.html', 'explore', 'favicon.ico', 'favicon.png',
  'files', 'groups', 'health_check', 'help', 'import', 'invites', 'jobs', 'jwt', 'login', 'logout',
  'oauth', 'profile', 'projects', 'public', 'robots.txt', 's', 'search', 'sitemap', 'sitemap.xml',
  'sitemap.xml.gz', 'slash-command-logo.png', 'snippets', 'unsubscribes', 'uploads', 'users', 'v2',
])

/** Where in an MR a link points: the tab of its page, and the comment its `#note_<id>` names. */
export interface MergeRequestTarget { tab?: ReviewTab; noteId?: string }

/** The tab and comment an MR URL names; null for the MR itself. */
export function mergeRequestTarget(url: MergeRequestUrl): MergeRequestTarget | null {
  if (url.noteId) return { tab: 'discussion', noteId: url.noteId }
  if (url.page === 'diffs' || url.page === 'commits') return { tab: 'changes' }
  if (url.page === 'pipelines') return { tab: 'pipelines' }
  return null
}

type ProfileTarget = { kind: 'username'; username: string } | { kind: 'userId'; userId: string }

function profileTarget(url: string, instanceUrl: string): ProfileTarget | null {
  const onInstance = gitLabUrlOnInstance(url, instanceUrl)
  if (!onInstance) return null
  const route = onInstance.path.replace(/\/$/u, '')
  if (route.startsWith('-/u/')) {
    const userId = route.slice('-/u/'.length)
    return /^[1-9]\d*$/u.test(userId) ? { kind: 'userId', userId } : null
  }
  let username: string
  try { username = decodeURIComponent(route) } catch { return null }
  if (!/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,253}[a-zA-Z0-9_-]$/u.test(username)) return null
  const normalizedUsername = username.toLowerCase()
  if (RESERVED_PROFILE_PATHS.has(normalizedUsername)
    || /\.(?:git|atom)$/u.test(normalizedUsername)) return null
  return { kind: 'username', username }
}

/**
 * Opens a link clicked in a comment or description. GitLab users, merge
 * requests (on the tab or comment the URL names), and a project's overview, branches, MR list, folders and files on
 * the connected instance open in the app, and so does a text, image or video file attached to a comment or description;
 * other GitLab pages and other sites open in the default browser. Outside the
 * desktop app links stay plain anchors.
 */
export function useOpenMarkdownLink(onOpenMergeRequest: (ref: MrRef, target?: MergeRequestTarget) => void, onOpenUser: (user: GitLabUser) => void, onOpenPage?: (location: Location) => void, onOpenAttachment?: (attachment: AttachmentLink) => void): ((url: string) => void) | undefined {
  const { session } = useConnection()
  const watchAccount = useAccountWatch()
  const notify = useNotify()
  const openMergeRequestRef = useRef(onOpenMergeRequest)
  const openUserRef = useRef(onOpenUser)
  const openPageRef = useRef(onOpenPage)
  const openAttachmentRef = useRef(onOpenAttachment)
  const operationRef = useRef(0)
  const sessionId = session?.id
  const instanceUrl = session?.instanceUrl
  const currentSessionRef = useRef(sessionId)
  useLayoutEffect(() => {
    openMergeRequestRef.current = onOpenMergeRequest
    openUserRef.current = onOpenUser
    openPageRef.current = onOpenPage
    openAttachmentRef.current = onOpenAttachment
  }, [onOpenAttachment, onOpenMergeRequest, onOpenPage, onOpenUser])
  useLayoutEffect(() => {
    currentSessionRef.current = sessionId
    operationRef.current += 1
  }, [instanceUrl, sessionId])
  useLayoutEffect(() => {
    const invalidate = () => { operationRef.current += 1 }
    globalThis.addEventListener('popstate', invalidate)
    globalThis.addEventListener('hashchange', invalidate)
    return () => {
      operationRef.current += 1
      globalThis.removeEventListener('popstate', invalidate)
      globalThis.removeEventListener('hashchange', invalidate)
    }
  }, [])
  const open = useCallback(async (url: string) => {
    if (!sessionId || !instanceUrl) return
    const operation = ++operationRef.current
    // The app's own navigation (pushState) fires no event, so the location is compared as well.
    const startHash = currentHash()
    const sameAccount = watchAccount()
    const isCurrent = () => operationRef.current === operation && currentSessionRef.current === sessionId && currentHash() === startHash && sameAccount()
    await followLink(url, sessionId, instanceUrl, isCurrent, {
      openAttachment: () => openAttachmentRef.current,
      openMergeRequest: (ref, target) => target ? openMergeRequestRef.current(ref, target) : openMergeRequestRef.current(ref),
      openPage: () => openPageRef.current,
      openUser: (user) => openUserRef.current(user),
    }).catch((caught: unknown) => {
      if (isCurrent()) notify({ message: translate('common.link.openFailed', { message: normalizeGitLabError(caught).message }), severity: 'error' })
    })
  }, [instanceUrl, notify, sessionId, watchAccount])
  const openLink = (url: string) => { void open(url) }
  return isTauri() && sessionId ? openLink : undefined
}

/** Where a followed link can open, read when it is about to open. */
interface LinkTargets {
  openAttachment: () => ((attachment: AttachmentLink) => void) | undefined
  openMergeRequest: (ref: MrRef, target: MergeRequestTarget | null) => void
  openPage: () => ((location: Location) => void) | undefined
  openUser: (user: GitLabUser) => void
}

/** Opens a link of the connected instance, or another site; throws when its MR's project cannot be read. */
async function followLink(url: string, sessionId: string, instanceUrl: string, isCurrent: () => boolean, targets: LinkTargets): Promise<void> {
  if (!gitLabUrlOnInstance(url, instanceUrl)) { await openExternalUrl(url); return }
  // An attached file is no project page: a text file, an image or a video is shown in the app, any other opens in the browser.
  const attachment = attachmentLink(url, instanceUrl)
  if (attachment) {
    const show = attachment.text || attachment.image || attachment.video ? targets.openAttachment() : undefined
    if (show) show(attachment)
    else await openGitLabUrl(sessionId, url)
    return
  }
  let mergeRequest: MergeRequestUrl | null = null
  try { mergeRequest = parseMergeRequestUrl(url, instanceUrl) } catch { /* Another GitLab page. */ }
  if (!mergeRequest) {
    const page = targets.openPage() ? parseGitLabPageUrl(url, instanceUrl) : null
    if (page) {
      const location = await locationFromGitLabUrl(sessionId, page, isCurrent)
      if (!isCurrent()) return
      if (location) { targets.openPage()?.(location); return }
    }
    const profile = profileTarget(url, instanceUrl)
    if (profile) {
      const user = profile.kind === 'username'
        ? await queryGitLab({ sessionId, mode: 'network', query: { kind: 'user', username: profile.username } })
        : await queryGitLab({ sessionId, mode: 'network', query: { kind: 'userById', userId: profile.userId } })
      if (!isCurrent()) return
      if (user?.data) { targets.openUser(user.data); return }
    }
    if (isCurrent()) await openGitLabUrl(sessionId, url)
    return
  }
  const project = await queryGitLab({ sessionId, mode: 'network', query: { kind: 'project', path: mergeRequest.path } })
  if (!isCurrent()) return
  if (!project?.data.id) throw new Error(translate('common.link.projectNotFound'))
  const target = mergeRequestTarget(mergeRequest)
  const ref = { projectId: project.data.id, iid: mergeRequest.iid }
  targets.openMergeRequest(ref, target)
}
