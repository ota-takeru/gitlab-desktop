import type { translate, MessageKey } from '../../i18n/i18n'
import type { GitLabTodo, GitLabUser } from '../../types/gitlab'
import type { MrRef } from '../shared/personalWorkspace'
import { todoNoteId, type ActivityKind, type MergeRequestActivity } from './activityFeed'

/** A GitLab To-Do, or an event on one of the user's MRs that GitLab only emails about. */
export type NotificationEntry = { todo: GitLabTodo; activity?: undefined } | { todo?: undefined; activity: MergeRequestActivity }

/** What happened, the same whether a To-Do or an event of the MR told of it. */
export type NotificationKind = ActivityKind | 'mentioned' | 'buildFailed' | 'unmergeable' | 'mergeTrainRemoved' | 'changesRequested' | 'reviewRequested' | 'approvalRequired' | 'reviewed' | 'marked'

/** What a person did, or what happened to the MR, with how often: `pushed` counts commits. */
export interface NotificationPart { kind: NotificationKind; count: number }

/** The comment a line quotes and opens at. */
export interface NotificationComment { noteId: string | null; body: string }

/** One person's doings on an MR, or one state GitLab reports by itself, such as a failed pipeline. */
export interface NotificationLine {
  key: string
  person?: GitLabUser
  /** The most important first; empty for a review GitLab tells nothing more about. */
  parts: NotificationPart[]
  /** The comments come with an approval or are on the diff, by someone other than the MR's author. */
  review: boolean
  /** It is for the user; the bell counts it while it is unread. */
  attention: boolean
  /** All of it was read before. */
  read: boolean
  /** When the newest of it happened. */
  createdAt: string
  /** The oldest of its comments, so the new ones read downwards from it; of read ones the newest, to go back to. */
  comment?: NotificationComment
}

/** The notifications of one MR: what the bell counts and one card shows. */
export interface NotificationGroup {
  key: string
  ref: MrRef
  projectLabel: string
  title: string
  /** Something unread on it is for the user. */
  attention: boolean
  /** When the newest of it came, read or not, so a card keeps its place as it is read. */
  createdAt: string
  /** The unread ones before those read, and among each the most important first. */
  lines: NotificationLine[]
  /** What reading the card reads; empty once all of it was read. */
  unread: NotificationEntry[]
}

const todoKinds: Record<string, NotificationKind> = {
  added_approver: 'approvalRequired', approval_required: 'approvalRequired', build_failed: 'buildFailed', directly_addressed: 'mentioned', marked: 'marked', mentioned: 'mentioned', merge_train_removed: 'mergeTrainRemoved',
  review_approved: 'approved', review_changes_requested: 'changesRequested', review_requested: 'reviewRequested', review_submitted: 'reviewed', unmergeable: 'unmergeable',
}
/** What the MR came to, or the user noted: nobody's doing, though GitLab names someone. */
const states = new Set<NotificationKind>(['buildFailed', 'unmergeable', 'mergeTrainRemoved', 'marked'])
const importance: NotificationKind[] = ['mentioned', 'buildFailed', 'unmergeable', 'mergeTrainRemoved', 'changesRequested', 'reviewRequested', 'approvalRequired', 'reviewed', 'comment', 'marked', 'unapproved', 'approved', 'merged', 'closed', 'reopened', 'pushed']
/** Of these only the newest counts, as it replaced the others. */
const replacing: NotificationKind[][] = [['approved', 'unapproved', 'changesRequested'], ['merged', 'closed', 'reopened']]

export function entryOf(entry: NotificationEntry): GitLabTodo | MergeRequestActivity {
  return entry.todo ?? entry.activity
}

function kindOf(entry: NotificationEntry): NotificationKind {
  return entry.todo ? todoKinds[entry.todo.actionName] ?? 'marked' : entry.activity.kind
}

export function needsAttention(entry: NotificationEntry): boolean {
  // An approval is good news, not something to answer, also where GitLab makes a To-Do of it.
  return entry.todo ? entry.todo.actionName !== 'review_approved' : entry.activity.attention
}

/** The comment a notification is about: a mention's, or a comment event's own. */
function commentOf(entry: NotificationEntry): NotificationComment | undefined {
  if (entry.todo) return kindOf(entry) === 'mentioned' ? { body: entry.todo.body, noteId: todoNoteId(entry.todo) } : undefined
  const { id, kind, note } = entry.activity
  return kind === 'comment' ? { body: note.body, noteId: id } : undefined
}

/** The comment an entry is read with, where showing the comment reads it; null for one read with its MR. */
export function readWithComment(entry: NotificationEntry): string | null {
  if (entry.todo) return todoNoteId(entry.todo)
  return entry.activity.kind === 'comment' ? entry.activity.id : null
}

const newestFirst = (left: { createdAt: string }, right: { createdAt: string }) => Date.parse(right.createdAt) - Date.parse(left.createdAt)

/** A line of entries that are newest first. */
function lineOf(key: string, entries: NotificationEntry[], read: boolean): NotificationLine {
  const counts = new Map<NotificationKind, number>()
  for (const entry of entries) {
    const kind = kindOf(entry)
    if (replacing.some((kinds) => kinds.includes(kind) && kinds.some((other) => counts.has(other)))) continue
    counts.set(kind, (counts.get(kind) ?? 0) + (entry.activity?.commits ?? 1))
  }
  const comments = entries.flatMap((entry) => entry.activity?.kind === 'comment' && !entry.activity.byMergeRequestAuthor ? [entry.activity] : [])
  // GitLab's own To-Do for a review says no more than the comments and the approval beside it.
  const reviewed = counts.delete('reviewed')
  // A mention is quoted before other comments, as it is what the line is important for.
  const quoted = entries.filter((entry) => commentOf(entry)?.body)
  const place = read ? 0 : -1
  const quote = quoted.filter((entry) => kindOf(entry) === 'mentioned').at(place) ?? quoted.at(place)
  return {
    attention: entries.some(needsAttention),
    comment: quote && commentOf(quote),
    createdAt: entryOf(entries[0]).createdAt,
    key,
    parts: [...counts].map(([kind, count]) => ({ count, kind })).sort((left, right) => importance.indexOf(left.kind) - importance.indexOf(right.kind)),
    person: states.has(kindOf(entries[0])) ? undefined : entryOf(entries[0]).author,
    read,
    review: reviewed || (comments.length > 0 && (comments.some((comment) => comment.path) || counts.has('approved') || counts.has('unapproved') || counts.has('changesRequested'))),
  }
}

/** The kind a line is known by: its icon and its place among the lines. */
export function leadingKind(line: NotificationLine): NotificationKind {
  return line.parts[0]?.kind ?? 'reviewed'
}

function groupBy<T>(items: T[], keyOf: (item: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>()
  for (const item of items) groups.set(keyOf(item), [...(groups.get(keyOf(item)) ?? []), item])
  return groups
}

/** One line per person and per state, the most important first, of entries that are newest first. */
function linesOf(entries: NotificationEntry[], read: boolean): NotificationLine[] {
  return [...groupBy(entries, (entry) => states.has(kindOf(entry)) ? kindOf(entry) : `person-${entryOf(entry).author.id}`)].map(([key, items]) => lineOf(read ? `read-${key}` : key, items, read))
    .sort((left, right) => Number(right.attention) - Number(left.attention) || importance.indexOf(leadingKind(left)) - importance.indexOf(leadingKind(right)) || newestFirst(left, right))
}

/**
 * One group per MR, newest first, and in it one line per person and per state. A review of eight comments and
 * an approval is one thing that happened, so it is one line, and the bell counts its MR once. What was read before
 * has lines of its own, so a line never adds up new comments and old ones.
 */
export function groupNotifications(unread: NotificationEntry[], read: NotificationEntry[] = []): NotificationGroup[] {
  const readEntries = new Set(read)
  const sorted = [...unread, ...read].sort((left, right) => newestFirst(entryOf(left), entryOf(right)))
  return [...groupBy(sorted, (entry) => `${entryOf(entry).projectId}-${entryOf(entry).iid}`)].map(([key, items]) => {
    const { todo, activity } = items[0]
    const { createdAt, iid, projectId, title } = todo ?? activity
    const unreadItems = items.filter((entry) => !readEntries.has(entry))
    const lines = [...linesOf(unreadItems, false), ...linesOf(items.filter((entry) => readEntries.has(entry)), true)]
    return { attention: lines.some((line) => line.attention && !line.read), createdAt, key, lines, projectLabel: todo ? todo.projectName : activity.projectLabel, ref: { iid, projectId }, title, unread: unreadItems }
  })
}

/** Where a notification opens its MR: a failed pipeline at the pipelines, a comment at itself, the rest where the MR was left. */
export function notificationTarget({ lines: [line] }: NotificationGroup): { tab?: 'discussion' | 'pipelines'; noteId?: string } {
  if (leadingKind(line) === 'buildFailed') return { tab: 'pipelines' }
  return line.comment?.noteId ? { noteId: line.comment.noteId, tab: 'discussion' } : {}
}

const partLabels: Record<Exclude<NotificationKind, 'comment' | 'mentioned' | 'pushed'>, MessageKey> = {
  approvalRequired: 'mrList.notifications.action.approvalRequired', approved: 'mrList.notifications.activity.approved', buildFailed: 'mrList.notifications.action.buildFailed', changesRequested: 'mrList.notifications.action.changesRequested', closed: 'mrList.notifications.activity.closed',
  marked: 'mrList.notifications.action.marked', merged: 'mrList.notifications.activity.merged', mergeTrainRemoved: 'mrList.notifications.action.mergeTrainRemoved', reopened: 'mrList.notifications.activity.reopened', reviewed: 'mrList.notifications.action.reviewed', reviewRequested: 'mrList.notifications.action.reviewRequested',
  unapproved: 'mrList.notifications.activity.unapproved', unmergeable: 'mrList.notifications.action.unmergeable',
}

function partText(t: typeof translate, { count, kind }: NotificationPart): string {
  if (kind === 'comment') return t('mrList.notifications.activity.comments', { count })
  if (kind === 'mentioned') return t('mrList.notifications.action.mentions', { count })
  if (kind === 'pushed') return t('mrList.notifications.activity.pushed', { count })
  return t(partLabels[kind])
}

/** A line in words, such as 「佐藤 健がレビュー（コメント8件・承認）」, without the title or the comments. */
export function notificationLineText(t: typeof translate, line: NotificationLine): string {
  const { name } = line.person ?? {}
  const actions = line.parts.map((part) => partText(t, part)).join(t('mrList.notifications.line.separator'))
  if (!name) return actions
  if (line.review) return actions ? t('mrList.notifications.line.review', { actions, name }) : t('mrList.notifications.line.person', { actions: t('mrList.notifications.action.reviewed'), name })
  return t('mrList.notifications.line.person', { actions, name })
}

/** As many lines as a desktop notification shows. */
const DESKTOP_LINES = 3

/** The text of a desktop notification: the MR's number and what needs attention, without its title or comments. */
export function desktopNotificationText(t: typeof translate, group: NotificationGroup): string {
  return `!${group.ref.iid} ${group.lines.filter((line) => line.attention).slice(0, DESKTOP_LINES).map((line) => notificationLineText(t, line)).join('\n')}`
}
