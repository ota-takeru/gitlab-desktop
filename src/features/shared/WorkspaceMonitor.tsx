import { parseLocation } from '../../app/router/location'
import { currentHash } from '../../app/router/navigation'
import { useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react'
import { translate } from '../../i18n/i18n'
import { notifyWorkspace } from '../../lib/notifications'
import { useConnection } from '../connections/connectionContext'
import { ACTIVITY_DAYS, findReplies, isOwnMergeRequest, mergeRequestActivity, repliesIn, todoNoteId } from '../mergeRequests/activityFeed'
import { forgetActivity, publishActivity } from '../mergeRequests/activityStore'
import { desktopNotificationText, groupNotifications, type NotificationEntry } from '../mergeRequests/notificationGroups'
import { isNotificationTodo } from '../mergeRequests/todoCache'
import { isActivityUnread, mrRefKey, observeComments, usePersonalWorkspace } from './personalWorkspace'
import { useGitLabQueries, useGitLabQuery, type GitLabPageState } from './useGitLabQuery'
import type { Discussion, GitLabTodo, MergeRequest, MergeRequestsQuery, Note, NoteDiscussionQuery } from '../../types/gitlab'

/** The user's MRs whose events are followed, the most recently updated first. */
const WATCHED_MRS = 20
const ACTIVITY_DAYS_MS = ACTIVITY_DAYS * 24 * 60 * 60_000
/** To-Dos of more MRs than this at once are told of together. */
const NOTIFIED_MRS = 3
/** Unread comments of one MR whose thread is asked for, the newest first; each takes two requests. */
const PLACED_COMMENTS = 5

export function WorkspaceMonitor() {
  const { session } = useConnection()
  const { settings, startActivity } = usePersonalWorkspace(session, (data) => JSON.stringify(data.settings))
  const query = session && settings.notifyTodos ? ({ kind: 'todos' as const, page: 1 }) : null
  const result = useGitLabQuery(session?.id ?? null, query)
  const following = Boolean(session) && (settings.showActivity || settings.notifyComments)
  // Merged and closed MRs too, as their last events are what the emails tell; the day is kept
  // whole so the saved lists are found again after a restart the same day.
  const [updatedAfter] = useState(() => `${new Date(Date.now() - ACTIVITY_DAYS_MS).toISOString().slice(0, 10)}T00:00:00Z`)
  const roleQueries = (['authorId', 'assigneeId', 'reviewerId'] as const).map((role): MergeRequestsQuery | null => session && following
    ? { kind: 'mrs', search: '', state: 'all', [role]: session.user.id, updatedAfter, orderBy: 'updated_at', sort: 'desc', page: 1 }
    : null)
  const authored = useGitLabQuery(session?.id ?? null, roleQueries[0], { background: true })
  const assigned = useGitLabQuery(session?.id ?? null, roleQueries[1], { background: true })
  const reviews = useGitLabQuery(session?.id ?? null, roleQueries[2], { background: true })
  const watched = [...new Map([...(authored.data ?? []), ...(assigned.data ?? []), ...(reviews.data ?? [])].map((mr) => [mrRefKey(mr), mr])).values()]
    .sort((left, right) => Date.parse(right.updatedAt) - Date.parse(left.updatedAt)).slice(0, WATCHED_MRS)
  // The workspace changes with every MR opened or read; only `following` decides when this runs.
  const start = useEffectEvent(() => startActivity())
  useEffect(() => { if (following) start() }, [following])
  /** When the newest To-Do seen was made. */
  const seen = useRef<{ sessionId: string; latest: number } | null>(null)
  // A mention is both a To-Do and a comment of a followed MR; whichever is read first tells of it.
  const [tellOnce] = useState(createTellOnce)
  useEffect(() => {
    if (!session || !settings.notifyTodos) { seen.current = null; return }
    if (!result.data || result.snapshot?.source !== 'network' || result.error) return
    const current = seen.current?.sessionId === session.id ? seen.current : null
    if (current) {
      // Only newer than what was seen: an older To-Do moves onto the page when others are done, and is not new.
      const added = result.data.filter((todo) => isNotificationTodo(todo) && Date.parse(todo.createdAt) > current.latest)
        .filter((todo) => tellOnce(todoNoteId(todo)) && !isReading(todo))
      const groups = groupNotifications(added.map((todo): NotificationEntry => ({ todo }))).filter((group) => group.attention)
      // A click opens the newest of an MR's, at its comment for a mention.
      const told = groups.length > NOTIFIED_MRS
        ? [{ text: translate('common.notifications.newTodos', { count: groups.length }), url: groups[0].entries[0].todo?.webUrl }]
        : groups.map((group) => ({ text: desktopNotificationText(translate, group), url: group.entries[0].todo?.webUrl }))
      for (const { text, url } of told) void notifyWorkspace(text, url).catch(() => undefined)
    }
    seen.current = { sessionId: session.id, latest: Math.max(current?.latest ?? 0, ...result.data.map((todo) => Date.parse(todo.createdAt) || 0)) }
  }, [result.data, result.error, result.snapshot?.source, session, settings.notifyTodos, tellOnce])
  return <>{following ? watched.map((mr) => <WatchedActivity key={`${session?.id}:${mrRefKey(mr)}`} mergeRequest={mr} notify={settings.notifyComments} tellOnce={tellOnce} />) : null}</>
}

/** Whether the user has this MR in front of them. On screen while they are in another app, it is not being read. */
function isReading({ iid, projectId }: Pick<GitLabTodo, 'iid' | 'projectId'>): boolean {
  const { mr } = parseLocation(currentHash())
  return document.hasFocus() && mr?.projectId === projectId && mr.iid === iid
}

/** Whether a comment is told of for the first time, by its note ID; without one it always is. */
type TellOnce = (noteId: string | null) => boolean

function createTellOnce(): TellOnce {
  const told = new Set<string>()
  return (noteId) => {
    if (noteId === null) return true
    if (told.has(noteId)) return false
    told.add(noteId)
    return true
  }
}

/** The threads asked for: which comments answer the user, and whether some thread is still being read. */
function combineThreads(states: GitLabPageState<Discussion | null>[], userId: string) {
  return { reading: states.some((state) => state.loading), replies: states.flatMap((state) => state.data ? repliesIn(state.data, userId) : []) }
}

/**
 * The comments of the MR that answer the user, where not every comment is for them. The thread is asked for only for
 * unread comments whose thread the notes do not tell.
 */
function useReplies(mergeRequest: MergeRequest, notes: Note[] | null, hasOlder: boolean): { reading: boolean; replies: ReadonlySet<string> } {
  const { session } = useConnection()
  const user = session?.user
  const instanceUrl = session?.instanceUrl
  const { iid, projectId } = mergeRequest
  const own = Boolean(user) && isOwnMergeRequest(mergeRequest, user?.id ?? '')
  const found = useMemo(() => {
    if (!user || !instanceUrl || !notes || own) return { replies: [], unplaced: [] }
    const { replies, unplaced } = findReplies(notes, user, hasOlder)
    const scope = { instanceUrl, userId: user.id }
    const createdAt = new Map(notes.map((note) => [note.id, note.createdAt]))
    return { replies, unplaced: unplaced.filter((id) => isActivityUnread(scope, { iid, projectId }, createdAt.get(id) ?? '', id)).slice(0, PLACED_COMMENTS) }
  }, [hasOlder, iid, instanceUrl, notes, own, projectId, user])
  const combine = useCallback((states: GitLabPageState<Discussion | null>[]) => combineThreads(states, user?.id ?? ''), [user?.id])
  const threads = useGitLabQueries(session?.id ?? null, found.unplaced.map((noteId) => ({
    background: true, query: { iid, kind: 'noteDiscussion', noteId, projectId } satisfies NoteDiscussionQuery, refetchOnWindowFocus: false, refreshIntervalMs: false,
  })), combine)
  return useMemo(() => ({ reading: threads.reading, replies: new Set([...found.replies, ...threads.replies]) }), [found, threads])
}

/**
 * The events of one watched MR. Its comments are read again only when GitLab reports the MR
 * updated, which a new comment, push or approval does.
 */
function WatchedActivity({ mergeRequest, notify, tellOnce }: { mergeRequest: MergeRequest; notify: boolean; tellOnce: TellOnce }) {
  const { session } = useConnection()
  const query = session ? ({ kind: 'notes' as const, projectId: mergeRequest.projectId, iid: mergeRequest.iid, page: 1 }) : null
  const result = useGitLabQuery(session?.id ?? null, query, { background: true, refetchOnWindowFocus: false, refreshIntervalMs: false })
  const { refresh } = result
  const queryClient = useQueryClient()
  const updatedAt = useRef(mergeRequest.updatedAt)
  useEffect(() => {
    if (updatedAt.current === mergeRequest.updatedAt) return
    updatedAt.current = mergeRequest.updatedAt
    refresh()
  }, [mergeRequest.updatedAt, refresh])
  const sessionId = session?.id
  const mrKey = mrRefKey(mergeRequest)
  useEffect(() => () => { if (sessionId) forgetActivity(sessionId, mrKey) }, [mrKey, sessionId])
  const { reading: readingThreads, replies } = useReplies(mergeRequest, result.data, result.snapshot?.nextPage != null)
  const previous = useRef<Set<string> | null>(null)
  const othersComments = useRef<string | null>(null)
  useEffect(() => {
    if (!session || !result.data) return
    const items = mergeRequestActivity(mergeRequest, result.data, session.user, replies)
    const since = Date.now() - ACTIVITY_DAYS_MS
    publishActivity(session.id, mrKey, items.filter((item) => Date.parse(item.createdAt) > since))
    if (result.snapshot?.source !== 'network' || result.error) return
    // Write to the current workspace without subscribing every watched MR to all read markers.
    observeComments({ instanceUrl: session.instanceUrl, userId: session.user.id }, mergeRequest, result.data, session.user.id)
    // A comment by someone else added or edited: the MR's newest threads, open or kept, are read
    // again, so it is on screen without reloading. Older pages follow on their own refresh.
    const comments = result.data.filter((note) => !note.system && note.author.id !== session.user.id).map((note) => `${note.id}@${note.updatedAt ?? note.createdAt}`).join(' ')
    if (othersComments.current !== null && othersComments.current !== comments) void queryClient.invalidateQueries({ predicate: isLastDiscussionsPage, queryKey: ['gitlab', session.id, { iid: mergeRequest.iid, kind: 'discussions', projectId: mergeRequest.projectId }] })
    othersComments.current = comments
    // Whether a comment is for the user is known with its thread; until then the new ones are kept as new.
    if (readingThreads) return
    if (previous.current) {
      const known = previous.current
      // Only newer than what was seen, so an older event coming onto the page is not new.
      const latest = Math.max(0, ...items.filter((item) => known.has(item.id)).map((item) => Date.parse(item.createdAt)))
      // A comment that comes while the MR is read counts as told, so its To-Do does not tell of it later.
      const news = notify ? items.filter((item) => item.attention && !known.has(item.id) && Date.parse(item.createdAt) > latest).filter((item) => tellOnce(item.kind === 'comment' ? item.id : null)) : []
      const added = isReading(mergeRequest) ? [] : news
      // An approval beside the comments is told with them, not by itself. A click opens the MR at the first new comment (items are newest first).
      const beside = items.filter((item) => (item.kind === 'approved' || item.kind === 'unapproved') && !known.has(item.id) && Date.parse(item.createdAt) > latest && added.some((other) => other.author.id === item.author.id))
      const [group] = groupNotifications([...added, ...beside].map((activity): NotificationEntry => ({ activity })))
      if (group) void notifyWorkspace(desktopNotificationText(translate, group), `${mergeRequest.webUrl}#note_${added[added.length - 1].id}`).catch(() => undefined)
    }
    previous.current = new Set(items.map((item) => item.id))
  }, [mergeRequest, mrKey, notify, queryClient, readingThreads, replies, result.data, result.error, result.snapshot?.source, session, tellOnce])
  return null
}

/** A discussions page that has no page after it: where GitLab puts new threads. */
function isLastDiscussionsPage(query: { state: { data: unknown } }): boolean {
  const snapshot = (query.state.data as { snapshot?: { nextPage: number | null } | null } | undefined)?.snapshot
  return Boolean(snapshot) && !snapshot?.nextPage
}
