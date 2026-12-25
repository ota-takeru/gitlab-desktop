import { describe, expect, it } from 'vitest'

import { translate } from '../../i18n/i18n'
import type { GitLabTodo, GitLabUser, MergeRequest, Note } from '../../types/gitlab'
import { mergeRequestActivity } from './activityFeed'
import { desktopNotificationText, groupNotifications, notificationLineText, notificationTarget, type NotificationEntry } from './notificationGroups'

const user = { id: '42', name: 'Reviewer', username: 'reviewer' }
const sato = { id: '9', name: '佐藤 健', username: 'sato' }
const tanaka = { id: '10', name: '田中', username: 'tanaka' }
const position = { baseSha: 'a', headSha: 'c', newLine: 12, newPath: 'src/app.ts', oldPath: 'src/app.ts', positionType: 'text' as const, startSha: 'b' }
const at = (hour: number) => `2026-10-20T${String(hour).padStart(2, '0')}:00:00Z`

function note(hour: number, author: GitLabUser, body: string, overrides: Partial<Note> = {}): Note {
  return { author, body, createdAt: at(hour), id: String(hour), position: null, resolvable: false, resolved: false, system: false, ...overrides }
}
function events(notes: Note[], overrides: Partial<MergeRequest> = {}): NotificationEntry[] {
  const mergeRequest = { author: user, iid: '42', projectId: '7', projectPath: 'group/app', title: 'Add login', ...overrides } as MergeRequest
  return mergeRequestActivity(mergeRequest, notes, user).map((activity) => ({ activity }))
}
function todo(hour: number, actionName: string, overrides: Partial<GitLabTodo> = {}): NotificationEntry {
  return { todo: { actionName, author: sato, body: '', createdAt: at(hour), id: `todo-${hour}`, iid: '42', projectId: '7', projectName: 'group/app', title: 'Add login', webUrl: '', ...overrides } }
}
const texts = (entries: NotificationEntry[]) => groupNotifications(entries).map(({ lines }) => lines.map((line) => notificationLineText(translate, line)))
const system = { system: true }

describe('groupNotifications', () => {
  it('keeps what was read in lines of its own after the unread, and counts only the unread', () => {
    const [group] = groupNotifications(events([note(1, sato, 'New')]), [...events([note(2, sato, 'Older'), note(3, sato, 'Oldest')]), todo(4, 'build_failed')])
    expect(group.lines.map(({ read }) => read)).toEqual([false, true, true])
    expect(group.lines.map(({ key }) => key)).toHaveLength(new Set(group.lines.map(({ key }) => key)).size)
    expect(group.unread).toHaveLength(1)
    expect(group.attention).toBe(true)
    const [read] = groupNotifications([], group.unread)
    expect(read).toMatchObject({ attention: false, unread: [] })
  })

  it('goes back to the newest of the read comments, and to the oldest of the unread', () => {
    const comments = events([note(1, sato, 'First'), note(2, sato, 'Second')])
    const newest = [...comments].sort((left, right) => Date.parse(right.activity!.createdAt) - Date.parse(left.activity!.createdAt))
    expect(groupNotifications([], comments)[0].lines[0].comment?.body).toBe(newest[0].activity!.note.body)
    expect(groupNotifications(comments)[0].lines[0].comment?.body).toBe(newest[1].activity!.note.body)
  })

  it('tells a review as one thing its reviewer did', () => {
    const entries = events([...[1, 2, 3].map((hour) => note(hour, sato, `Point ${hour}`, { position })), note(4, sato, 'approved this merge request', system)])
    expect(texts(entries)).toEqual([['佐藤 健がレビュー（コメント3件・承認）']])
    // GitLab's own To-Do for the review adds nothing to it.
    expect(texts([...entries, todo(5, 'review_submitted')])).toEqual([['佐藤 健がレビュー（コメント3件・承認）']])
    expect(texts([todo(5, 'review_submitted')])).toEqual([['佐藤 健: レビュー']])
  })

  it('has one line a person, the most important first, and one a state of the MR', () => {
    expect(texts([
      ...events([note(1, tanaka, 'added 2 commits', system), note(2, tanaka, 'added 1 commit', system), note(6, sato, 'Plain comment')]),
      todo(3, 'build_failed'), todo(4, 'build_failed'), todo(5, 'mentioned', { author: tanaka, body: '@reviewer look' }),
    ])).toEqual([['田中: メンション・3件のコミット追加', 'CI失敗', '佐藤 健: コメント1件']])
  })

  it('keeps only the last of an approval and its withdrawal', () => {
    expect(texts(events([note(1, sato, 'approved this merge request', system), note(2, sato, 'unapproved this merge request', system)]))).toEqual([['佐藤 健: 承認取り消し']])
  })

  it('takes the comments of the MR author for answers, not a review', () => {
    expect(texts(events([note(1, sato, '@reviewer fixed', { position })], { author: sato }))).toEqual([['佐藤 健: コメント1件']])
  })

  it('needs attention only where something does', () => {
    const [group] = groupNotifications(events([note(1, sato, 'approved this merge request', system), note(2, tanaka, 'added 1 commit', system)]))
    expect(group).toMatchObject({ attention: false, key: '7-42', projectLabel: 'group/app', ref: { iid: '42', projectId: '7' }, title: 'Add login' })
    expect(groupNotifications([todo(1, 'review_approved')])[0].attention).toBe(false)
    expect(groupNotifications([todo(1, 'review_requested')])[0].attention).toBe(true)
    expect(groupNotifications([todo(1, 'something_new')])[0].attention).toBe(true)
  })
})

describe('notificationTarget', () => {
  const target = (entries: NotificationEntry[]) => notificationTarget(groupNotifications(entries)[0])
  const mention = (hour: number, noteId: string) => todo(hour, 'mentioned', { author: tanaka, body: '@reviewer', webUrl: `https://gitlab.example/group/app/-/merge_requests/42#note_${noteId}` })

  it('opens what the first line says: a mention, the pipelines, the oldest comment, or the MR as it was left', () => {
    const comments = events([note(1, sato, 'First'), note(2, sato, 'Second')])
    expect(target(comments)).toEqual({ noteId: '1', tab: 'discussion' })
    expect(target([...comments, todo(3, 'build_failed')])).toEqual({ tab: 'pipelines' })
    expect(target([...comments, todo(3, 'build_failed'), mention(4, '88')])).toEqual({ noteId: '88', tab: 'discussion' })
    expect(target([todo(3, 'review_requested')])).toEqual({})
  })
})

describe('desktopNotificationText', () => {
  it('names the MR by its number and says what needs attention, without its title or a comment', () => {
    const [group] = groupNotifications([...events([note(1, sato, 'Secret plan', { position }), note(2, tanaka, 'added 1 commit', system)]), todo(3, 'build_failed')])
    expect(desktopNotificationText(translate, group)).toBe('!42 CI失敗\n佐藤 健がレビュー（コメント1件）')
  })
})
