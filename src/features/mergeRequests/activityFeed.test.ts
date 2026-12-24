import { describe, expect, it } from 'vitest'

import type { GitLabTodo, MergeRequest, Note } from '../../types/gitlab'
import { findReplies, isBot, mergeRequestActivity, repliesIn, todoNoteId } from './activityFeed'

const user = { id: '42', name: 'Reviewer', username: 'reviewer' }
const someone = { id: '9', name: 'Other', username: 'other' }

const mergeRequest: MergeRequest = {
  id: 'mr-3',
  iid: '3',
  projectId: '7',
  title: 'Add login',
  description: '',
  state: 'opened',
  webUrl: 'https://gitlab.example/group/app/-/merge_requests/3',
  author: { id: '42', name: 'Reviewer', username: 'reviewer' },
  sourceBranch: 'feature',
  targetBranch: 'main',
  updatedAt: '2026-10-20T12:00:00Z',
  headSha: null,
  diffRefs: null,
  projectPath: 'group/app',
}

function note(id: string, body: string, overrides: Partial<Note> = {}): Note {
  return {
    author: { id: '9', name: 'Other', username: 'other' },
    body,
    createdAt: `2026-10-20T${id.padStart(2, '0')}:00:00Z`,
    id,
    position: null,
    resolvable: false,
    resolved: false,
    system: false,
    ...overrides,
  }
}

describe('mergeRequestActivity', () => {
  it('turns comments and the system notes the emails tell about into events, newest first', () => {
    const items = mergeRequestActivity(mergeRequest, [
      note('1', 'added 3 commits\n\n<ul><li>abc - Fix</li></ul>', { system: true }),
      note('2', 'approved this merge request', { system: true }),
      note('3', 'Looks good'),
      note('4', 'added label ~bug', { system: true }),
      note('5', 'merged', { system: true }),
      note('6', 'My own comment', { author: { id: '42', name: 'Reviewer', username: 'reviewer' } }),
    ], user)

    expect(items.map((item) => [item.id, item.kind])).toEqual([['5', 'merged'], ['3', 'comment'], ['2', 'approved'], ['1', 'pushed']])
    expect(items.find((item) => item.kind === 'pushed')?.commits).toBe(3)
    expect(items[0]).toMatchObject({ iid: '3', projectId: '7', projectLabel: 'group/app', title: 'Add login' })
  })

  it('keeps the file and line of a diff comment', () => {
    const position = { baseSha: 'a', headSha: 'c', newLine: 12, newPath: 'src/app.ts', oldPath: 'src/app.ts', positionType: 'text' as const, startSha: 'b' }
    const [item] = mergeRequestActivity(mergeRequest, [note('1', 'Rename this', { position })], user)

    expect(item).toMatchObject({ kind: 'comment', line: 12, path: 'src/app.ts' })
  })

  it('reads state changes and revoked approvals', () => {
    const items = mergeRequestActivity(mergeRequest, [
      note('1', 'closed', { system: true }),
      note('2', 'reopened', { system: true }),
      note('3', 'unapproved this merge request', { system: true }),
      note('4', 'revoked approval', { system: true }),
    ], user)

    expect(items.map((item) => item.kind)).toEqual(['unapproved', 'unapproved', 'reopened', 'closed'])
  })
})

describe('what needs attention', () => {
  const others = { ...mergeRequest, author: someone }
  const attention = (mr: MergeRequest, notes: Note[], replies?: ReadonlySet<string>) => Object.fromEntries(mergeRequestActivity(mr, notes, user, replies).map((item) => [item.id, item.attention]))
  const bot = { id: '8', name: 'CI', username: 'ci-bot' }

  it('is every comment by a person on an MR the user wrote or is assigned to', () => {
    const notes = [note('1', 'Looks good'), note('2', 'Coverage 80%', { author: bot }), note('3', 'approved this merge request', { system: true }), note('4', 'added 2 commits', { system: true })]
    const expected = { 1: true, 2: false, 3: false, 4: false }
    expect(attention(mergeRequest, notes)).toEqual(expected)
    expect(attention({ ...others, assignees: [user] }, notes)).toEqual(expected)
  })

  it('is only a mention or an answer to the user on an MR they review', () => {
    const notes = [note('1', 'To someone else'), note('2', '@reviewer please check'), note('3', 'An answer'), note('4', '@reviewer deployed', { author: bot })]
    expect(attention(others, notes, new Set(['3']))).toEqual({ 1: false, 2: true, 3: true, 4: true })
  })

  it('tells bots by their username', () => {
    for (const username of ['ci-bot', 'renovate_bot', 'project_7_bot_4ab1', 'group_12_bot', 'service_account_9f', 'bot2']) expect(isBot({ username }), username).toBe(true)
    for (const username of ['abbott', 'robot', 'botan', 'reviewer']) expect(isBot({ username }), username).toBe(false)
  })
})

describe('findReplies', () => {
  const position = { baseSha: 'a', headSha: 'c', newLine: 12, newPath: 'src/app.ts', oldPath: 'src/app.ts', positionType: 'text' as const, startSha: 'b' }
  const mine = (id: string, overrides: Partial<Note> = {}) => note(id, 'Mine', { author: user, ...overrides })

  it('finds answers on the diff by their place, and leaves the other threads to be asked for', () => {
    const notes = [note('1', 'Before', { position }), mine('2', { position }), note('3', 'Answer', { position }), note('4', 'Elsewhere', { position: { ...position, newLine: 40 } }), note('5', 'In the overview'), note('6', '@reviewer told by its To-Do')]
    expect(findReplies(notes, user, false)).toEqual({ replies: ['3'], unplaced: ['4', '5'] })
  })

  it('asks for no thread where the user wrote nothing, unless older comments were not read', () => {
    expect(findReplies([note('1', 'Hello')], user, false)).toEqual({ replies: [], unplaced: [] })
    expect(findReplies([note('1', 'Hello')], user, true)).toEqual({ replies: [], unplaced: ['1'] })
  })

  it('takes what others wrote in a thread after the user for answers', () => {
    expect(repliesIn({ notes: [note('1', 'Start'), mine('2'), note('3', 'Answer'), mine('4'), note('5', 'Again')] }, user.id)).toEqual(['3', '5'])
    expect(repliesIn({ notes: [note('1', 'Start'), note('3', 'Not for the user')] }, user.id)).toEqual([])
  })
})

describe('todoNoteId', () => {
  it('finds the comment a mention To-Do links to', () => {
    const todo = { webUrl: 'https://gitlab.example/group/app/-/merge_requests/3#note_88' } as GitLabTodo

    expect(todoNoteId(todo)).toBe('88')
    expect(todoNoteId({ ...todo, webUrl: mergeRequest.webUrl })).toBeNull()
  })
})
