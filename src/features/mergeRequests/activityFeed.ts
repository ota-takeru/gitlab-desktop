import { mentionsUser } from '../../lib/mentionRanges'
import type { Discussion, GitLabTodo, GitLabUser, MergeRequest, Note } from '../../types/gitlab'

/** What GitLab's notification emails tell about a merge request, beyond its To-Dos. */
export type ActivityKind = 'comment' | 'pushed' | 'approved' | 'unapproved' | 'merged' | 'closed' | 'reopened'

export interface MergeRequestActivity {
  /** The note's ID; each event is one note on the MR. */
  id: string
  kind: ActivityKind
  projectId: string
  iid: string
  title: string
  projectLabel: string
  author: GitLabUser
  createdAt: string
  /** The comment, kept so reading the event also reads it where the MR list counts unread comments. */
  note: Note
  /** Commits added, for `pushed`. */
  commits?: number
  /** The file and line a diff comment is on. */
  path?: string
  line?: number
  /** The bell counts it: a comment for the user. Other events are listed without a count. */
  attention: boolean
  /** The MR's author did it, so their comments answer a review rather than being one. */
  byMergeRequestAuthor: boolean
}

type Reader = Pick<GitLabUser, 'id' | 'username'>

/** Events older than this are neither shown nor counted. */
export const ACTIVITY_DAYS = 14

/** GitLab writes system notes in English whatever the user's language; others (labels, mentions...) are left out. */
const systemNotes: [RegExp, ActivityKind][] = [
  [/^added (\d+) commits?\b/u, 'pushed'],
  [/^approved this merge request\b/u, 'approved'],
  [/^(?:unapproved this merge request|revoked approval)\b/u, 'unapproved'],
  [/^merged\b/u, 'merged'],
  [/^closed\b/u, 'closed'],
  [/^reopened\b/u, 'reopened'],
]

/**
 * A bot by its username, as GitLab's REST notes do not say it: the access tokens and service accounts GitLab names
 * (`project_7_bot_ab12`, `service_account_ab12`), and names with "bot" as a word of their own (`ci-bot`).
 */
export function isBot({ username }: Pick<GitLabUser, 'username'>): boolean {
  return /^service_account_/iu.test(username) || /(?:^|[-_.])bot(?:$|[-_.\d])/iu.test(username)
}

/** Whether every comment on the MR is for the user: they wrote it or are assigned to it. */
export function isOwnMergeRequest({ assignees, author }: Pick<MergeRequest, 'assignees' | 'author'>, userId: string): boolean {
  return author.id === userId || Boolean(assignees?.some((user) => user.id === userId))
}

function placeOf({ position }: Note): string | null {
  return position ? JSON.stringify([position.headSha, position.oldPath, position.newPath, position.oldLine, position.newLine]) : null
}

function isAfter(note: Note, other: Note): boolean {
  return Date.parse(note.createdAt) > Date.parse(other.createdAt)
}

/**
 * On an MR the user only reviews, a comment is for them when it is in a thread they wrote in. REST notes
 * do not name their thread. A reply on the diff has the position of its thread, so `replies` holds the comments
 * placed where the user wrote before; the thread of the `unplaced` ones has to be asked for. Without a comment of
 * the user's there is no such thread, unless `hasOlder` notes were not read.
 */
export function findReplies(notes: Note[], user: Reader, hasOlder: boolean): { replies: string[]; unplaced: string[] } {
  const comments = notes.filter((note) => !note.system)
  const own = comments.filter((note) => note.author.id === user.id)
  const replies: string[] = []
  const unplaced: string[] = []
  for (const note of comments) {
    if (note.author.id === user.id || isBot(note.author) || mentionsUser(note.body, user.username)) continue
    const place = placeOf(note)
    if (place !== null && own.some((other) => placeOf(other) === place && isAfter(note, other))) replies.push(note.id)
    else if (hasOlder || own.some((other) => isAfter(note, other))) unplaced.push(note.id)
  }
  return { replies, unplaced }
}

/** The comments by others that came after the user wrote in the thread. */
export function repliesIn({ notes }: Pick<Discussion, 'notes'>, userId: string): string[] {
  const own = notes.find((note) => !note.system && note.author.id === userId)
  return own ? notes.filter((note) => !note.system && note.author.id !== userId && isAfter(note, own)).map((note) => note.id) : []
}

/**
 * The events of one MR among its notes, newest first, leaving out the user's own. A comment needs attention when it
 * mentions the user, or when a person wrote it on the user's own MR or in a thread of theirs (`replies`).
 */
export function mergeRequestActivity(mergeRequest: MergeRequest, notes: Note[], user: Reader, replies: ReadonlySet<string> = new Set()): MergeRequestActivity[] {
  const items: MergeRequestActivity[] = []
  const own = isOwnMergeRequest(mergeRequest, user.id)
  for (const note of notes) {
    if (note.author.id === user.id) continue
    const base = { attention: false, author: note.author, byMergeRequestAuthor: note.author.id === mergeRequest.author.id, createdAt: note.createdAt, id: note.id, iid: mergeRequest.iid, note, projectId: mergeRequest.projectId, projectLabel: mergeRequest.projectPath || mergeRequest.projectId, title: mergeRequest.title }
    if (!note.system) {
      const path = note.position ? note.position.newPath || note.position.oldPath : undefined
      const line = note.position?.newLine ?? note.position?.oldLine
      const attention = mentionsUser(note.body, user.username) || (!isBot(note.author) && (own || replies.has(note.id)))
      items.push({ ...base, attention, kind: 'comment', ...(path ? { path } : {}), ...(line ? { line } : {}) })
      continue
    }
    for (const [pattern, kind] of systemNotes) {
      const match = pattern.exec(note.body.trim())
      if (!match) continue
      items.push({ ...base, kind, ...(kind === 'pushed' ? { commits: Number(match[1]) } : {}) })
      break
    }
  }
  return items.sort((left, right) => Date.parse(right.createdAt) - Date.parse(left.createdAt))
}

/** The comment a mention To-Do is about; that To-Do stands for it, so the comment is not shown twice. */
export function todoNoteId(todo: GitLabTodo): string | null {
  return /#note_(\d+)$/u.exec(todo.webUrl)?.[1] ?? null
}
