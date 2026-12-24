import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { ScreenActiveContext } from '../../app/stack/context'
import { scrollController } from '../../ui/scrollController'
import type { GitLabTodo, MergeRequest, Note } from '../../types/gitlab'
import { ReadShownNotifications } from './ReadShownNotifications'

const mocks = vi.hoisted(() => ({ markActivityRead: vi.fn(), runGitLabMutation: vi.fn() }))
vi.mock('../connections/connectionContext', () => ({ useConnection: () => ({ session: { id: 'session-1', instanceUrl: 'https://gitlab.example', user: { id: '42', name: 'Reviewer', username: 'reviewer' } } }) }))
vi.mock('../shared/personalWorkspace', () => ({ usePersonalWorkspace: () => ({ markActivityRead: mocks.markActivityRead }) }))
vi.mock('../shared/useGitLabMutation', () => ({ runGitLabMutation: mocks.runGitLabMutation }))

const mergeRequest = { iid: '3', projectId: '7', updatedAt: '2026-10-20T12:00:00Z' } as MergeRequest
const author = { id: '9', name: 'Other', username: 'other' }
const notes = ['1', '2', '3'].map((id): Note => ({ author, body: id, createdAt: '2026-10-20T10:00:00Z', id, position: null, resolvable: false, resolved: false, system: false }))
const todosKey = ['gitlab', 'session-1', { kind: 'todos', page: 1 }]
const todo = (id: string, actionName: string, createdAt: string, noteId?: string): GitLabTodo => ({ actionName, author, body: '', createdAt, id, iid: '3', projectId: '7', projectName: 'app', title: 'MR', webUrl: noteId ? `https://gitlab.example/app/-/merge_requests/3#note_${noteId}` : '' })
const rect = (top: number, bottom: number) => ({ bottom, height: bottom - top, left: 0, right: 0, top, width: 0, x: 0, y: top }) as DOMRect

let host: HTMLElement
/** Where each comment is on screen; the scroll box takes 0–600. */
let places: Record<string, DOMRect>
let client: QueryClient
let hasFocus: { mockReturnValue: (value: boolean) => unknown }
const onRead = vi.fn()
const onLeave = vi.fn()

function show({ active = true, covered = false, unread = ['1', '2', '3'] }: { active?: boolean; covered?: boolean; unread?: string[] } = {}) {
  return <QueryClientProvider client={client}><ScreenActiveContext value={active}>
    <ReadShownNotifications covered={covered} mergeRequest={mergeRequest} notes={notes} onLeave={onLeave} onRead={onRead} scrollRef={{ current: host }} unreadNoteIds={unread} />
  </ScreenActiveContext></QueryClientProvider>
}
const pass = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })
const readIds = () => onRead.mock.calls.map(([read]) => (read as Note[]).map((note) => note.id))
function scrollTo(next: Record<string, DOMRect>) {
  places = next
  host.dispatchEvent(new Event('scroll'))
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.clearAllMocks()
  mocks.runGitLabMutation.mockResolvedValue({ error: null, ok: true, status: 'success' })
  hasFocus = vi.spyOn(document, 'hasFocus').mockReturnValue(true)
  client = new QueryClient()
  host = document.createElement('div')
  host.getBoundingClientRect = () => rect(0, 600)
  // The second only shows its edge, the third is below the view.
  places = { 1: rect(10, 200), 2: rect(580, 700), 3: rect(800, 900) }
  for (const { id } of notes) {
    const element = document.createElement('div')
    element.getBoundingClientRect = () => places[id]
    scrollController(host).register(`note:${id}`, element)
  }
})
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks() })

it('reads a comment once it has been on screen for a moment, and none only passed or barely showing', async () => {
  render(show())
  await pass(900)
  expect(onRead).not.toHaveBeenCalled()
  await pass(600)
  expect(readIds()).toEqual([['1']])

  // Scrolled past the second to the third within the moment.
  scrollTo({ 1: rect(-600, -400), 2: rect(100, 220), 3: rect(620, 720) })
  await pass(500)
  scrollTo({ 1: rect(-1200, -1000), 2: rect(-400, -280), 3: rect(20, 120) })
  await pass(1500)
  expect(readIds()).toEqual([['1'], ['3']])
})

it('reads nothing while the window is not looked at or another screen is shown', async () => {
  hasFocus.mockReturnValue(false)
  const view = render(show())
  await pass(3000)
  expect(onRead).not.toHaveBeenCalled()
  expect(mocks.markActivityRead).not.toHaveBeenCalled()

  view.rerender(show({ active: false }))
  hasFocus.mockReturnValue(true)
  await act(async () => { window.dispatchEvent(new Event('focus')) })
  await pass(3000)
  expect(onRead).not.toHaveBeenCalled()
  expect(mocks.markActivityRead).not.toHaveBeenCalled()
  expect(onLeave).toHaveBeenCalled()

  view.rerender(show())
  await pass(1500)
  expect(readIds()).toEqual([['1']])
  expect(mocks.markActivityRead).toHaveBeenCalledWith({ iid: '3', projectId: '7' }, mergeRequest.updatedAt)
})

it('starts the moment again when the reader comes back to the window', async () => {
  render(show())
  await pass(800)
  hasFocus.mockReturnValue(false)
  await act(async () => { window.dispatchEvent(new Event('blur')) })
  await pass(5000)
  hasFocus.mockReturnValue(true)
  await act(async () => { window.dispatchEvent(new Event('focus')) })
  await pass(800)
  expect(onRead).not.toHaveBeenCalled()
  await pass(700)
  expect(readIds()).toEqual([['1']])
})

it('reads no comment under the description pulled down over the tab', async () => {
  const view = render(show())
  await pass(800)
  view.rerender(show({ covered: true }))
  await pass(5000)
  expect(onRead).not.toHaveBeenCalled()
  // Put away, the moment starts again.
  view.rerender(show())
  await pass(800)
  expect(onRead).not.toHaveBeenCalled()
  await pass(700)
  expect(readIds()).toEqual([['1']])
})

it('reads a comment once, also where that could not be stored', async () => {
  // `unread` stays as it is, as when the device's storage is full.
  render(show())
  await pass(6000)
  expect(readIds()).toEqual([['1']])
})

it('marks the To-Do of a comment done with it, once, and reads the others on this device only', async () => {
  const data = [todo('11', 'mentioned', '2026-10-20T10:00:00Z', '1'), todo('12', 'mentioned', '2026-10-20T10:00:00Z', '3'), todo('13', 'build_failed', '2026-10-20T15:00:00Z')]
  const loaded = { error: null, snapshot: { completeness: 'complete', data, fetchedAt: 1, nextPage: null, source: 'network' } }
  client.setQueryData(todosKey, loaded)
  mocks.runGitLabMutation.mockResolvedValue({ error: null, ok: false, status: 'error' })
  render(show({ unread: [] }))
  // The failed pipeline is newer than the MR's own time.
  expect(mocks.markActivityRead).toHaveBeenLastCalledWith({ iid: '3', projectId: '7' }, '2026-10-20T15:00:00Z')
  await pass(1500)
  expect(onRead).not.toHaveBeenCalled()
  const sent = () => mocks.runGitLabMutation.mock.calls.map(([, , action]) => (action as { todoId: string }).todoId)
  expect(sent()).toEqual(['11'])

  // GitLab refused it, so it comes back; it is not sent again by itself.
  await act(async () => { client.setQueryData(todosKey, loaded) })
  await pass(3000)
  expect(sent()).toEqual(['11'])
})
