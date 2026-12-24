import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { GitLabQuery, GitLabSession, GitLabTodo, MergeRequest, Note, Position } from '../../types/gitlab'
import { useLoadedActivity } from '../mergeRequests/activityStore'
import { WorkspaceMonitor } from './WorkspaceMonitor'

const mocks = vi.hoisted(() => ({
  session: null as GitLabSession | null,
  settings: { notifyComments: false, notifyTodos: false, showActivity: false },
  results: new Map<string, { data: unknown; source: 'cache' | 'network' | null; error: unknown }>(),
  queryCalls: [] as Array<{ sessionId: string | null; query: GitLabQuery | null; refetchOnWindowFocus?: false }>,
  notifyWorkspace: vi.fn(),
  observe: vi.fn(),
  refresh: vi.fn(),
  startActivity: vi.fn(),
  unread: true,
  threads: { data: null as unknown, loading: false },
  threadReads: [] as string[],
}))

vi.mock('../connections/connectionContext', () => ({
  useConnection: () => ({ session: mocks.session }),
}))

vi.mock('./personalWorkspace', () => ({
  mrRefKey: (ref: { projectId: string; iid: string }) => `${ref.projectId}:${ref.iid}`,
  isActivityUnread: () => mocks.unread,
  observeComments: mocks.observe,
  usePersonalWorkspace: () => ({ settings: mocks.settings, startActivity: mocks.startActivity }),
}))

vi.mock('./useGitLabQuery', () => ({
  useGitLabQueries: (_sessionId: string | null, reads: { query: { noteId: string } }[], combine: (states: unknown[]) => unknown) => {
    for (const { query } of reads) mocks.threadReads.push(query.noteId)
    const key = JSON.stringify([reads.map(({ query }) => query.noteId), mocks.threads])
    // As the real one, the same answer until a thread is read.
    if (combined.key !== key) combined = { key, value: combine(reads.map(() => mocks.threads)) }
    return combined.value
  },
  useGitLabQuery: (sessionId: string | null, query: GitLabQuery | null, options?: { refetchOnWindowFocus?: false }) => {
    mocks.queryCalls.push({ sessionId, query, refetchOnWindowFocus: options?.refetchOnWindowFocus })
    const result = query ? mocks.results.get(JSON.stringify(query)) : undefined
    return {
      data: result?.data ?? null,
      error: result?.error ?? null,
      snapshot: result?.source ? { source: result.source } : null,
      refresh: mocks.refresh,
    }
  },
}))

vi.mock('../../lib/notifications', () => ({
  notifyWorkspace: mocks.notifyWorkspace,
}))

let combined: { key: string; value: unknown } = { key: '', value: null }
let queryClient: QueryClient
const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>

const session: GitLabSession = {
  id: 'session-1',
  instanceUrl: 'https://gitlab.example',
  user: { id: '42', username: 'reviewer', name: 'Reviewer' },
  serverVersion: null,
}

function setResult(query: GitLabQuery, data: unknown, source: 'cache' | 'network' = 'network') {
  mocks.results.set(JSON.stringify(query), { data, source, error: null })
}

function mr(id: number): MergeRequest {
  return {
    id: `mr-${id}`,
    iid: String(id),
    projectId: '7',
    title: `MR ${id}`,
    description: '',
    state: 'opened',
    webUrl: `https://gitlab.example/project/-/merge_requests/${id}`,
    author: { id: '9', username: 'author', name: 'Author' },
    sourceBranch: 'feature',
    targetBranch: 'main',
    updatedAt: `2026-10-${String(id).padStart(2, '0')}T09:00:00Z`,
    headSha: null,
    diffRefs: null,
  }
}

function note(id: string, authorId: string, createdAt: string, updatedAt?: string, system = false): Note {
  return {
    id,
    body: `note ${id}`,
    author: { id: authorId, username: authorId === '42' ? 'reviewer' : 'other', name: 'Other' },
    createdAt,
    updatedAt,
    system,
    resolvable: false,
    resolved: false,
    position: null as Position | null,
  }
}

function mrQuery(role: 'authorId' | 'assigneeId' | 'reviewerId'): GitLabQuery {
  const updatedAfter = `${new Date(Date.now() - 14 * 24 * 60 * 60_000).toISOString().slice(0, 10)}T00:00:00Z`
  return { kind: 'mrs', search: '', state: 'all', [role]: '42', updatedAfter, orderBy: 'updated_at', sort: 'desc', page: 1 }
}

function setMergeRequests(authored: MergeRequest[], assigned: MergeRequest[] = [], reviewing: MergeRequest[] = []) {
  setResult(mrQuery('authorId'), authored.map((item) => ({ ...item, author: session.user })))
  setResult(mrQuery('assigneeId'), assigned.map((item) => ({ ...item, assignees: [session.user], author: { id: '7', name: 'Colleague', username: 'colleague' } })))
  setResult(mrQuery('reviewerId'), reviewing)
}

function noteQuery(iid: string): GitLabQuery {
  return { kind: 'notes', projectId: '7', iid, page: 1 }
}

function todo(id: string, body = `todo ${id}`, actionName = 'mentioned', createdAt = '2026-10-01T09:00:00Z', webUrl = 'https://gitlab.example/project/-/merge_requests/120'): GitLabTodo {
  return {
    id,
    actionName,
    body,
    createdAt,
    projectId: '7',
    projectName: 'Project',
    iid: '120',
    title: 'MR 120',
    webUrl,
    author: { id: '9', username: 'author', name: 'Author' },
  }
}

describe('WorkspaceMonitor', () => {
  beforeEach(() => {
    mocks.session = session
    mocks.settings.notifyComments = false
    mocks.settings.notifyTodos = false
    mocks.settings.showActivity = false
    mocks.results.clear()
    mocks.queryCalls.length = 0
    mocks.notifyWorkspace.mockReset().mockResolvedValue(undefined)
    mocks.observe.mockReset()
    mocks.refresh.mockReset()
    mocks.startActivity.mockReset()
    mocks.threads = { data: null, loading: false }
    mocks.threadReads.length = 0
    window.location.hash = ''
    queryClient = new QueryClient()
  })

  it('disables queries when activity and notifications are off and follows the twenty most recently updated MRs without notifying', () => {
    const view = render(<WorkspaceMonitor />, { wrapper })

    expect(mocks.queryCalls).toHaveLength(4)
    expect(mocks.queryCalls.every((call) => call.query === null)).toBe(true)
    expect(mocks.startActivity).not.toHaveBeenCalled()

    mocks.settings.showActivity = true
    mocks.settings.notifyTodos = true
    setResult({ kind: 'todos', page: 1 }, [todo('todo-1')])
    setMergeRequests(Array.from({ length: 10 }, (_, index) => mr(index + 1)), Array.from({ length: 10 }, (_, index) => mr(index + 8)), Array.from({ length: 8 }, (_, index) => mr(index + 15)))
    for (let id = 1; id <= 22; id++) setResult(noteQuery(String(id)), [])

    view.rerender(<WorkspaceMonitor />)

    const noteQueries = mocks.queryCalls.flatMap(({ query }) => query?.kind === 'notes' ? [query] : [])
    expect(new Set(noteQueries.map(({ iid }) => iid)).size).toBe(20)
    expect(mocks.queryCalls.filter((call) => call.query?.kind === 'notes').every((call) => call.refetchOnWindowFocus === false)).toBe(true)
    expect(mocks.observe).toHaveBeenCalledWith({ instanceUrl: session.instanceUrl, userId: session.user.id }, expect.objectContaining({ iid: '22' }), [], session.user.id)
    expect(noteQueries.map(({ iid }) => iid)).toContain('22')
    expect(noteQueries.map(({ iid }) => iid)).not.toContain('2')
    expect(mocks.startActivity).toHaveBeenCalled()
    expect(mocks.notifyWorkspace).not.toHaveBeenCalled()
  })

  it('shares the events it finds, also from saved notes, and reads the notes again when the MR is updated', () => {
    mocks.settings.showActivity = true
    setMergeRequests([mr(120)])
    const hoursAgo = (hours: number) => new Date(Date.now() - hours * 60 * 60_000).toISOString()
    // A comment older than fourteen days is left out as well as the system note that is no event.
    setResult(noteQuery('120'), [note('note-1', '9', hoursAgo(2)), note('note-2', '9', hoursAgo(1), undefined, true), note('note-old', '9', hoursAgo(15 * 24))], 'cache')
    const view = render(<WorkspaceMonitor />, { wrapper })
    const loaded = renderHook(() => useLoadedActivity('session-1'))

    expect(loaded.result.current.map((item) => item.id)).toEqual(['note-1'])
    expect(mocks.observe).not.toHaveBeenCalled()
    expect(mocks.refresh).not.toHaveBeenCalled()

    setMergeRequests([{ ...mr(120), updatedAt: '2026-10-21T09:00:00Z' }])
    view.rerender(<WorkspaceMonitor />)
    expect(mocks.refresh).toHaveBeenCalledTimes(1)

    view.unmount()
    loaded.rerender()
    expect(loaded.result.current).toEqual([])
  })

  it("reads the MR's last threads page again only when someone else's comment is added or edited", () => {
    mocks.settings.showActivity = true
    setMergeRequests([mr(120)])
    const first = note('note-1', '9', '2026-10-01T09:00:00Z')
    setResult(noteQuery('120'), [first])
    const page = (sessionId: string, iid: string, number: number) => ['gitlab', sessionId, { iid, kind: 'discussions', page: number, projectId: '7' }]
    const saved = (nextPage: number | null) => ({ error: null, snapshot: { completeness: 'page', data: [], fetchedAt: 1, nextPage, source: 'network' } })
    const older = page('session-1', '120', 1)
    const last = page('session-1', '120', 2)
    const otherMr = page('session-1', '121', 2)
    const otherSession = page('session-2', '120', 2)
    const invalidated = () => [older, last, otherMr, otherSession].map((queryKey) => queryClient.getQueryState(queryKey)?.isInvalidated)
    const reset = () => {
      queryClient.setQueryData(older, saved(2))
      for (const queryKey of [last, otherMr, otherSession]) queryClient.setQueryData(queryKey, saved(null))
    }
    reset()
    const view = render(<WorkspaceMonitor />, { wrapper })
    const comeBack = (notes: Note[]) => {
      setResult(noteQuery('120'), notes)
      view.rerender(<WorkspaceMonitor />)
    }

    // The user's own comment and a system note (a push) change nothing on screen that is not already read.
    comeBack([first, note('note-2', '42', '2026-10-02T09:00:00Z'), note('note-3', '9', '2026-10-02T10:00:00Z', undefined, true)])
    expect(invalidated()).toEqual([false, false, false, false])

    comeBack([first, note('note-4', '9', '2026-10-03T09:00:00Z')])
    expect(invalidated()).toEqual([false, true, false, false])

    reset()
    comeBack([{ ...first, updatedAt: '2026-10-04T09:00:00Z' }, note('note-4', '9', '2026-10-03T09:00:00Z')])
    expect(invalidated()).toEqual([false, true, false, false])
  })

  it('notifies only after network changes for new todos and new comments and events by others', async () => {
    mocks.settings.notifyComments = true
    mocks.settings.notifyTodos = true
    const onlyMr = [mr(120)]
    const initialNotes = [note('note-1', '9', '2026-10-01T09:00:00Z')]
    const todosQuery: GitLabQuery = { kind: 'todos', page: 1 }
    setResult(todosQuery, [todo('todo-1')])
    setMergeRequests([], onlyMr)
    setResult(noteQuery('120'), initialNotes)
    const view = render(<WorkspaceMonitor />, { wrapper })

    expect(mocks.notifyWorkspace).not.toHaveBeenCalled()

    const nextNotes = [
      note('note-1', '9', '2026-10-01T09:00:00Z', '2026-10-01T10:00:00Z'),
      note('note-2', '9', '2026-10-01T11:00:00Z'),
      { ...note('note-approved', '9', '2026-10-01T12:00:00Z', undefined, true), body: 'approved this merge request' },
      note('note-label', '9', '2026-10-01T12:30:00Z', undefined, true),
      note('note-own', '42', '2026-10-01T13:00:00Z'),
    ]
    const later = '2026-10-01T10:30:00Z'
    setResult(todosQuery, [todo('todo-1', 'edited existing todo'), todo('todo-2', undefined, undefined, later)], 'cache')
    setResult(noteQuery('120'), nextNotes, 'cache')
    view.rerender(<WorkspaceMonitor />)
    expect(mocks.notifyWorkspace).not.toHaveBeenCalled()

    // Being assigned is shown by the MR list's tabs, not as a notification.
    setResult(todosQuery, [todo('todo-1', 'edited existing todo'), todo('todo-2', undefined, undefined, later), todo('todo-3', undefined, 'assigned', later)], 'network')
    setResult(noteQuery('120'), nextNotes, 'network')
    await act(async () => view.rerender(<WorkspaceMonitor />))

    expect(mocks.notifyWorkspace).toHaveBeenCalledTimes(2)
    // Each says who did what without the title or the comment. A click opens the new To-Do, and the MR at the first new comment.
    expect(mocks.notifyWorkspace).toHaveBeenCalledWith('!120 Author: メンション', 'https://gitlab.example/project/-/merge_requests/120')
    expect(mocks.notifyWorkspace).toHaveBeenCalledWith('!120 Otherがレビュー（コメント1件・承認）', 'https://gitlab.example/project/-/merge_requests/120#note_note-2')
  })

  it('takes no older To-Do for a new one when it moves onto the page', async () => {
    mocks.settings.notifyTodos = true
    const todosQuery: GitLabQuery = { kind: 'todos', page: 1 }
    setResult(todosQuery, [todo('todo-2')])
    const view = render(<WorkspaceMonitor />, { wrapper })

    // The user marked the first one done, so the next page's first To-Do moved up.
    setResult(todosQuery, [todo('todo-1', undefined, undefined, '2026-09-20T09:00:00Z')])
    await act(async () => view.rerender(<WorkspaceMonitor />))
    expect(mocks.notifyWorkspace).not.toHaveBeenCalled()

    setResult(todosQuery, [todo('todo-3', undefined, undefined, '2026-10-02T09:00:00Z'), todo('todo-1', undefined, undefined, '2026-09-20T09:00:00Z')])
    await act(async () => view.rerender(<WorkspaceMonitor />))
    expect(mocks.notifyWorkspace).toHaveBeenCalledTimes(1)
  })

  it.each([['the To-Do', true], ['the comment', false]])('tells of a mention once, when %s is read first', async (_first, todoFirst) => {
    mocks.settings.notifyComments = true
    mocks.settings.notifyTodos = true
    const todosQuery: GitLabQuery = { kind: 'todos', page: 1 }
    const old = note('1', '9', '2026-10-01T09:00:00Z')
    setResult(todosQuery, [])
    setMergeRequests([mr(120)])
    setResult(noteQuery('120'), [old])
    const view = render(<WorkspaceMonitor />, { wrapper })

    const readTodo = () => setResult(todosQuery, [todo('todo-1', undefined, undefined, '2026-10-02T09:00:00Z', 'https://gitlab.example/project/-/merge_requests/120#note_2')])
    const readComment = () => setResult(noteQuery('120'), [old, note('2', '9', '2026-10-02T09:00:00Z')])
    for (const read of todoFirst ? [readTodo, readComment] : [readComment, readTodo]) {
      read()
      await act(async () => view.rerender(<WorkspaceMonitor />))
    }
    expect(mocks.notifyWorkspace).toHaveBeenCalledTimes(1)
    expect(mocks.notifyWorkspace).toHaveBeenCalledWith(expect.any(String), 'https://gitlab.example/project/-/merge_requests/120#note_2')
  })

  it('tells of no mention in the MR the user is reading, also when its To-Do comes after they left', async () => {
    const hasFocus = vi.spyOn(document, 'hasFocus').mockReturnValue(true)
    mocks.settings.notifyComments = true
    mocks.settings.notifyTodos = true
    const todosQuery: GitLabQuery = { kind: 'todos', page: 1 }
    const mention = (id: number) => todo(`todo-${id}`, undefined, undefined, `2026-10-0${id}T09:00:00Z`, `https://gitlab.example/project/-/merge_requests/120#note_${id}`)
    const comment = (id: number) => note(String(id), '9', `2026-10-0${id}T09:00:00Z`)
    setResult(todosQuery, [])
    setMergeRequests([mr(120)])
    setResult(noteQuery('120'), [comment(1)])
    const view = render(<WorkspaceMonitor />, { wrapper })
    window.location.hash = '#client/mr?projectId=7&iid=120'

    setResult(todosQuery, [mention(2)])
    await act(async () => view.rerender(<WorkspaceMonitor />))
    setResult(noteQuery('120'), [comment(1), comment(3)])
    await act(async () => view.rerender(<WorkspaceMonitor />))
    hasFocus.mockReturnValue(false)
    setResult(todosQuery, [mention(2), mention(3)])
    await act(async () => view.rerender(<WorkspaceMonitor />))
    expect(mocks.notifyWorkspace).not.toHaveBeenCalled()

    setResult(todosQuery, [mention(2), mention(3), mention(4)])
    await act(async () => view.rerender(<WorkspaceMonitor />))
    expect(mocks.notifyWorkspace).toHaveBeenCalledTimes(1)
    hasFocus.mockRestore()
  })

  it('suppresses activity notifications for the MR open in the window only while the user is in it', async () => {
    const hasFocus = vi.spyOn(document, 'hasFocus').mockReturnValue(true)
    mocks.settings.notifyComments = true
    setMergeRequests([], [mr(120)])
    setResult(noteQuery('120'), [note('note-1', '9', '2026-10-01T09:00:00Z')])
    const view = render(<WorkspaceMonitor />, { wrapper })

    window.location.hash = '#client/mr?projectId=7&iid=120'
    setResult(noteQuery('120'), [
      note('note-1', '9', '2026-10-01T09:00:00Z', '2026-10-01T10:00:00Z'),
      note('note-2', '9', '2026-10-01T11:00:00Z'),
    ])
    await act(async () => view.rerender(<WorkspaceMonitor />))

    expect(mocks.notifyWorkspace).not.toHaveBeenCalled()

    // In another app, the user does not see the comment that arrives here.
    hasFocus.mockReturnValue(false)
    setResult(noteQuery('120'), [note('note-2', '9', '2026-10-01T11:00:00Z'), note('note-3', '9', '2026-10-01T12:00:00Z')])
    await act(async () => view.rerender(<WorkspaceMonitor />))
    expect(mocks.notifyWorkspace).toHaveBeenCalledTimes(1)
    expect(mocks.notifyWorkspace).toHaveBeenCalledWith('!120 Other: コメント1件', 'https://gitlab.example/project/-/merge_requests/120#note_note-3')
    hasFocus.mockRestore()
  })

  it('tells of To-Dos on many MRs at once in one notification', async () => {
    mocks.settings.notifyTodos = true
    const todosQuery: GitLabQuery = { kind: 'todos', page: 1 }
    setResult(todosQuery, [])
    const view = render(<WorkspaceMonitor />, { wrapper })
    const on = (iid: string, hour: number) => ({ ...todo(`todo-${iid}-${hour}`, undefined, 'build_failed', `2026-10-01T0${hour}:00:00Z`, `https://gitlab.example/project/-/merge_requests/${iid}`), iid })

    setResult(todosQuery, [on('1', 1), on('1', 2), on('2', 3)])
    await act(async () => view.rerender(<WorkspaceMonitor />))
    expect(mocks.notifyWorkspace.mock.calls.map(([text]) => text as string)).toEqual(['!2 CI失敗', '!1 CI失敗'])

    mocks.notifyWorkspace.mockClear()
    setResult(todosQuery, [on('1', 4), on('2', 5), on('3', 6), on('4', 7)])
    await act(async () => view.rerender(<WorkspaceMonitor />))
    expect(mocks.notifyWorkspace.mock.calls).toEqual([['4件のMRに新しい通知があります。', 'https://gitlab.example/project/-/merge_requests/4']])
  })

  it('tells of a push, an approval or a bot by no notification of its own', async () => {
    mocks.settings.notifyComments = true
    setMergeRequests([mr(120)])
    setResult(noteQuery('120'), [note('1', '9', '2026-10-01T09:00:00Z')])
    const view = render(<WorkspaceMonitor />, { wrapper })
    setResult(noteQuery('120'), [
      note('1', '9', '2026-10-01T09:00:00Z'),
      { ...note('2', '9', '2026-10-01T10:00:00Z', undefined, true), body: 'approved this merge request' },
      { ...note('3', '9', '2026-10-01T11:00:00Z', undefined, true), body: 'added 2 commits' },
      { ...note('4', '8', '2026-10-01T12:00:00Z'), author: { id: '8', name: 'CI', username: 'ci-bot' } },
    ])
    await act(async () => view.rerender(<WorkspaceMonitor />))
    expect(mocks.notifyWorkspace).not.toHaveBeenCalled()
  })

  it("on an MR the user reviews, tells of an answer to them once its thread is read, and of no other comment", async () => {
    mocks.settings.notifyComments = true
    setMergeRequests([], [], [mr(120)])
    const mine = note('1', '42', '2026-10-01T09:00:00Z')
    setResult(noteQuery('120'), [mine])
    const view = render(<WorkspaceMonitor />, { wrapper })

    // The notes do not name their thread, so it is asked for; until it is read nothing is told.
    const answer = note('2', '9', '2026-10-01T10:00:00Z')
    mocks.threads = { data: null, loading: true }
    setResult(noteQuery('120'), [mine, answer])
    await act(async () => view.rerender(<WorkspaceMonitor />))
    expect(new Set(mocks.threadReads)).toEqual(new Set(['2']))
    expect(mocks.notifyWorkspace).not.toHaveBeenCalled()
    mocks.threads = { data: { id: 'thread', notes: [mine, answer] }, loading: false }
    await act(async () => view.rerender(<WorkspaceMonitor />))
    expect(mocks.notifyWorkspace.mock.calls).toEqual([['!120 Other: コメント1件', 'https://gitlab.example/project/-/merge_requests/120#note_2']])

    const aside = note('3', '9', '2026-10-01T11:00:00Z')
    mocks.threads = { data: { id: 'other', notes: [aside] }, loading: false }
    setResult(noteQuery('120'), [mine, answer, aside])
    await act(async () => view.rerender(<WorkspaceMonitor />))
    expect(mocks.notifyWorkspace).toHaveBeenCalledTimes(1)
  })
})
