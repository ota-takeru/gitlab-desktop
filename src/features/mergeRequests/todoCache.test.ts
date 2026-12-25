import { QueryClient } from '@tanstack/react-query'
import { expect, it, vi } from 'vitest'
import type { GitLabTodo } from '../../types/gitlab'
import { forgetDoneTodos, isNotificationTodo, isTodoUnread, readTodos } from './todoCache'

const { runGitLabMutation } = vi.hoisted(() => ({ runGitLabMutation: vi.fn() }))
vi.mock('../shared/useGitLabMutation', () => ({ runGitLabMutation }))

const todo = { id: '1' } as GitLabTodo
const loaded = (data: GitLabTodo[]) => ({ error: null, snapshot: { completeness: 'complete', data, fetchedAt: 1, nextPage: null, source: 'network' } })

it('moves a read notification from the unread pages to the front of the read ones', () => {
  const client = new QueryClient()
  const unreadKey = ['gitlab', 'session-1', { kind: 'todos', page: 1 }]
  const readKey = ['gitlab', 'session-1', { kind: 'todos', page: 1, done: true }]
  client.setQueryData(unreadKey, loaded([todo]))
  client.setQueryData(readKey, loaded([{ ...todo, id: '2' }]))

  forgetDoneTodos(client, 'session-1', ['1'])

  expect(client.getQueryData<ReturnType<typeof loaded>>(unreadKey)?.snapshot.data).toEqual([])
  expect(client.getQueryData<ReturnType<typeof loaded>>(readKey)?.snapshot.data).toEqual([todo, { ...todo, id: '2' }])
  // The page of the read ones is not made up when it was never loaded.
  client.removeQueries({ queryKey: readKey })
  client.setQueryData(unreadKey, loaded([todo]))
  forgetDoneTodos(client, 'session-1', ['1'])
  expect(client.getQueryData(readKey)).toBeUndefined()
})

it('takes a request to review for a notification only while it is recent, and an assignment never', () => {
  const daysAgo = (days: number) => new Date(Date.now() - days * 24 * 60 * 60_000).toISOString()
  expect(isNotificationTodo({ ...todo, actionName: 'review_requested', createdAt: daysAgo(13) })).toBe(true)
  expect(isNotificationTodo({ ...todo, actionName: 'review_requested', createdAt: daysAgo(15) })).toBe(false)
  expect(isNotificationTodo({ ...todo, actionName: 'build_failed', createdAt: daysAgo(15) })).toBe(true)
  expect(isNotificationTodo({ ...todo, actionName: 'assigned', createdAt: daysAgo(1) })).toBe(false)
})

it('has a To-Do read with its comment, or else with its MR', () => {
  const isActivityRead = vi.fn((_ref: unknown, _createdAt: string, commentId: string | null) => commentId === '88')
  const mention = { ...todo, createdAt: '2026-10-09T00:00:00Z', webUrl: 'https://gitlab.example/g/p/-/merge_requests/3#note_88' }
  expect(isTodoUnread(mention, { isActivityRead })).toBe(false)
  expect(isTodoUnread({ ...mention, webUrl: 'https://gitlab.example/g/p/-/merge_requests/3' }, { isActivityRead })).toBe(true)
  expect(isActivityRead).toHaveBeenLastCalledWith(expect.anything(), mention.createdAt, null)
})

it('takes the read ones off the pages before GitLab answers, one write at a time, and reads the pages again', async () => {
  const client = new QueryClient()
  const key = ['gitlab', 'session-1', { kind: 'todos', page: 1 }]
  const mine = (id: string) => ({ ...todo, id, iid: '3', projectId: '7' })
  client.setQueryData(key, loaded([mine('1'), mine('2'), mine('3')]))
  const shown = () => client.getQueryData<ReturnType<typeof loaded>>(key)?.snapshot.data.map(({ id }) => id)
  const answers: Array<(result: unknown) => void> = []
  runGitLabMutation.mockImplementation(() => new Promise((resolve) => { answers.push(resolve) }))
  const notify = vi.fn()

  const reading = readTodos(client, notify, 'session-1', [mine('1'), mine('2')])
  expect(shown()).toEqual(['3'])
  expect(answers).toHaveLength(1)
  answers[0]({ error: null, ok: true, status: 'success' })
  await vi.waitFor(() => expect(answers).toHaveLength(2))
  expect(client.getQueryState(key)?.isInvalidated).toBe(false)
  answers[1]({ error: { message: 'offline' }, ok: false, status: 'error' })
  await reading
  // The refused one comes back with the pages, and the reader is told.
  expect(client.getQueryState(key)?.isInvalidated).toBe(true)
  expect(notify).toHaveBeenCalledTimes(1)
})
