import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, expect, it, onTestFinished, vi } from 'vitest'

import { tokens } from '../../tokens'
import type { GitLabSession, GitLabTodo, MergeRequest, Note } from '../../types/gitlab'
import { markActivityRead, startActivity } from '../shared/personalWorkspace'
import { clearPreferences, preferenceScope } from '../shared/preferences'
import { mergeRequestActivity } from './activityFeed'
import { forgetActivity, publishActivity } from './activityStore'
import { MarkNotificationReadButton, NotificationNavItem } from './NotificationPanel'

const { gitlabQueryMock, mutationKeys, queryMock, runDetailedMock } = vi.hoisted(() => ({ gitlabQueryMock: vi.fn(), mutationKeys: [] as string[], queryMock: vi.fn(), runDetailedMock: vi.fn() }))

vi.mock('../connections/connectionContext', () => ({ useConnection: () => ({ session: sessionFixture }) }))
vi.mock('../shared/useGitLabQuery', async (importOriginal) => ({
  ...await importOriginal<typeof import('../shared/useGitLabQuery')>(),
  useGitLabQuery: queryMock,
  useGitLabQueries: (sessionId: string, reads: { query: unknown }[]) => reads.map(({ query }) => queryMock(sessionId, query)),
}))
vi.mock('../../lib/gitlab', async (importOriginal) => ({ ...await importOriginal<typeof import('../../lib/gitlab')>(), queryGitLab: gitlabQueryMock }))
vi.mock('../shared/useGitLabMutation', () => ({
  runGitLabMutation: (_sessionId: string, resourceKey: string, action: unknown) => {
    mutationKeys.push(resourceKey)
    return runDetailedMock(action)
  },
  useGitLabMutation: () => ({ isLocked: false, isPending: false }),
}))

const sessionFixture: GitLabSession = { id: 'session-1', instanceUrl: 'https://gitlab.example', serverVersion: null, user: { id: '42', name: 'Reviewer', username: 'reviewer' } }

const hoursAgo = (hours: number) => new Date(Date.now() - hours * 60 * 60_000).toISOString()
const scope = preferenceScope(sessionFixture.instanceUrl, sessionFixture.user.id)

function todo(overrides: Partial<GitLabTodo>): GitLabTodo {
  return { actionName: 'mentioned', author: { id: '9', name: '作者', username: 'author' }, body: '', createdAt: '2026-10-09T00:00:00.000Z', id: '1', iid: '3', projectId: '77', projectName: 'Desktop', title: 'Review me', webUrl: '', ...overrides }
}

function result(data: GitLabTodo[], overrides: object = {}) {
  return { data, error: null, loading: false, previous: false, refresh: vi.fn(), refreshing: false, snapshot: { completeness: 'complete', data, fetchedAt: 1, nextPage: null, source: 'network' }, stale: false, ...overrides }
}

function renderWithClient(node: ReactNode, client = new QueryClient()) {
  return { client, ...render(<QueryClientProvider client={client}>{node}</QueryClientProvider>) }
}

const mentionUrl = (iid: string, noteId: string) => `https://gitlab.example/group/desktop/-/merge_requests/${iid}#note_${noteId}`
function note(id: string, body: string, createdAt: string, overrides: Partial<Note> = {}): Note {
  return { author: { id: '9', name: '作者', username: 'author' }, body, createdAt, id, position: null, resolvable: false, resolved: false, system: false, ...overrides }
}
/** The events the monitor found on an MR of the user's own, or on `mergeRequest`. */
function publish(iid: string, notes: Note[], mergeRequest: Partial<MergeRequest> = {}) {
  publishActivity('session-1', `77:${iid}`, mergeRequestActivity({ author: sessionFixture.user, iid, projectId: '77', projectPath: 'group/desktop', title: `MR ${iid}`, ...mergeRequest } as MergeRequest, notes, sessionFixture.user))
  onTestFinished(() => forgetActivity('session-1', `77:${iid}`))
}
const panel = () => within(screen.getByRole('dialog', { name: '通知' }))
const cardsOf = (list: string) => within(panel().getByRole('list', { name: list })).getAllByRole('listitem')
const showUnread = () => fireEvent.click(panel().getByRole('button', { name: '未読' }))
const sentTodos = () => runDetailedMock.mock.calls.map(([action]) => (action as { todoId: string }).todoId)

afterEach(() => { vi.unstubAllGlobals() })

beforeEach(() => {
  clearPreferences(scope)
  startActivity(scope, Date.now() - 24 * 60 * 60_000)
  queryMock.mockReset()
  gitlabQueryMock.mockReset()
  runDetailedMock.mockReset()
  mutationKeys.length = 0
})

it('counts the MRs with something for the user in the bell and opens them as a stack', () => {
  queryMock.mockReturnValue(result([
    todo({ body: '@reviewer ここを見てください' }),
    todo({ actionName: 'build_failed', id: '2', iid: '4', title: 'Broken' }),
    todo({ actionName: 'assigned', id: '3', iid: '5', title: 'Assigned' }),
    todo({ actionName: 'review_requested', createdAt: hoursAgo(1), id: '4', iid: '6', title: 'Requested' }),
    // Its To-Do stays until the MR closes, so after two weeks it is left to the MR list.
    todo({ actionName: 'review_requested', createdAt: hoursAgo(15 * 24), id: '5', iid: '7', title: 'Requested long ago' }),
  ]))
  renderWithClient(<NotificationNavItem collapsed={false} navigationWidth={52} onOpen={vi.fn()} />)

  // The count is inside the bell; the button's name says it.
  const button = screen.getByRole('button', { name: '通知 3件' })
  expect(button).toHaveAttribute('aria-expanded', 'false')
  fireEvent.click(button)
  expect(button).toHaveAttribute('aria-expanded', 'true')

  const cards = cardsOf('通知')
  expect(cards.map((card) => within(card).getAllByRole('button')[0].textContent)).toEqual([
    expect.stringContaining('Requested'),
    expect.stringContaining('Review me'),
    expect.stringContaining('Broken'),
  ])
  expect(within(cards[0]).getByText('作者: レビュー依頼')).toBeInTheDocument()
  // A mention quotes its comment; a blocking event stands out by colour as well as shape. The theme's colours are not
  // loaded here, so the error colour is set by hand.
  document.documentElement.style.setProperty('--error', tokens.light.error)
  onTestFinished(() => { document.documentElement.style.removeProperty('--error') })
  expect(within(cards[1]).getByText('作者: メンション')).toBeInTheDocument()
  expect(within(cards[1]).getByText('@reviewer ここを見てください')).toBeInTheDocument()
  // The icon only repeats the words beside it, so it is not read out.
  expect(within(cards[2]).getByRole('img', { hidden: true, name: 'CI失敗' })).toHaveStyle({ color: tokens.light.error })
  expect(screen.queryByText('Assigned')).not.toBeInTheDocument()
  expect(screen.queryByText('Requested long ago')).not.toBeInTheDocument()
})

it('says when more notifications exist than the first page holds', () => {
  queryMock.mockReturnValue(result([todo({})], { snapshot: { completeness: 'complete', data: [], fetchedAt: 1, nextPage: 2, source: 'network' } }))
  renderWithClient(<NotificationNavItem collapsed navigationWidth={52} onOpen={vi.fn()} />)

  expect(screen.getByRole('button', { name: '通知 1件以上' })).toBeInTheDocument()
})

it('opens a card at what it says and marks its To-Do done against that MR, and closes the stack', async () => {
  const todos = [todo({ actionName: 'build_failed' }), todo({ id: '2', iid: '4', title: 'Other' })]
  const snapshot = { completeness: 'complete', data: todos, fetchedAt: 1, nextPage: null, source: 'network' }
  queryMock.mockReturnValue(result(todos, { snapshot }))
  runDetailedMock.mockResolvedValue({ error: null, ok: true, status: 'success' })
  const client = new QueryClient()
  const key = ['gitlab', 'session-1', { kind: 'todos', page: 1 }]
  client.setQueryData(key, { error: null, snapshot })
  const onOpen = vi.fn()
  renderWithClient(<NotificationNavItem collapsed={false} navigationWidth={52} onOpen={onOpen} />, client)

  fireEvent.click(screen.getByRole('button', { name: '通知 2件' }))
  fireEvent.click(within(cardsOf('通知')[0]).getAllByRole('button')[0])

  expect(onOpen).toHaveBeenCalledWith({ iid: '3', projectId: '77' }, { tab: 'pipelines' })
  expect(runDetailedMock).toHaveBeenCalledWith({ iid: '3', kind: 'markTodoDone', projectId: '77', todoId: '1' })
  // The write is recorded against the notification's MR, like the MR view's own writes.
  expect(mutationKeys).toEqual([JSON.stringify({ iid: '3', projectId: '77' })])
  await waitFor(() => expect(screen.queryByRole('dialog', { name: '通知' })).not.toBeInTheDocument())
  await waitFor(() => expect((client.getQueryData(key) as { snapshot: { data: GitLabTodo[] } }).snapshot.data.map((item) => item.id)).toEqual(['2']))
})

it('opens at the comments without reading them, as each is read where it is shown', () => {
  publish('5', [note('87', 'Looks good', hoursAgo(2)), note('88', 'One more thing', hoursAgo(1)), note('86', 'approved this merge request', hoursAgo(3), { system: true })])
  queryMock.mockReturnValue(result([]))
  const onOpen = vi.fn()
  renderWithClient(<NotificationNavItem collapsed={false} navigationWidth={52} onOpen={onOpen} />)
  fireEvent.click(screen.getByRole('button', { name: '通知 1件' }))
  const [card] = cardsOf('通知')
  expect(within(card).getByText('作者がレビュー（コメント2件・承認）')).toBeInTheDocument()
  // It quotes and opens the oldest of them, so the newer ones follow below it.
  expect(within(card).getByText('Looks good')).toBeInTheDocument()

  fireEvent.click(within(card).getAllByRole('button')[0])
  expect(onOpen).toHaveBeenCalledWith({ iid: '5', projectId: '77' }, { noteId: '87', tab: 'discussion' })
  // The approval, which the MR's page says, is read; the comments are not yet.
  fireEvent.click(screen.getByRole('button', { name: '通知 1件' }))
  expect(within(cardsOf('通知')[0]).getByText('作者: コメント2件')).toBeInTheDocument()
})

it('reads a card from its button without opening the MR, and moves the focus to the next one', async () => {
  const mention = todo({ body: '@reviewer look', createdAt: hoursAgo(1), iid: '5', webUrl: mentionUrl('5', '88') })
  const todos = [mention, todo({ id: '2', iid: '4', title: 'Other' })]
  queryMock.mockReturnValue(result(todos))
  publish('5', [note('87', 'Looks good', hoursAgo(2)), note('88', '@reviewer look', hoursAgo(1)), note('86', 'added 1 commit', hoursAgo(3), { system: true })])
  runDetailedMock.mockResolvedValue({ error: null, ok: true, status: 'success' })
  const onOpen = vi.fn()
  renderWithClient(<NotificationNavItem collapsed={false} navigationWidth={52} onOpen={onOpen} />)
  fireEvent.click(screen.getByRole('button', { name: '通知 2件' }))
  showUnread()

  fireEvent.click(within(cardsOf('通知')[0]).getByRole('button', { name: '!5 の通知を既読にする' }))
  expect(cardsOf('通知').map((card) => within(card).getAllByRole('button')[0].textContent)).toEqual([expect.stringContaining('Other')])
  expect(within(cardsOf('通知')[0]).getAllByRole('button')[0]).toHaveFocus()
  expect(onOpen).not.toHaveBeenCalled()
  await waitFor(() => expect(sentTodos()).toEqual(['1']))
  expect(screen.getByRole('button', { name: '通知 1件' })).toBeInTheDocument()

  // At the end of the list, where no card is left, the focus stays in the panel.
  queryMock.mockReturnValue(result([]))
  fireEvent.click(within(cardsOf('通知')[0]).getByRole('button', { name: '!4 の通知を既読にする' }))
  expect(screen.getByRole('dialog', { name: '通知' })).toContainElement(document.activeElement as HTMLElement)
})

it('lists what is not for the user apart, without counting it', () => {
  publish('5', [note('86', 'approved this merge request', hoursAgo(3), { system: true }), note('87', 'Coverage 80%', hoursAgo(2), { author: { id: '8', name: 'CI', username: 'ci-bot' } })])
  publish('6', [note('90', 'To the author', hoursAgo(1))], { author: { id: '9', name: '作者', username: 'author' } })
  queryMock.mockReturnValue(result([todo({})]))
  renderWithClient(<NotificationNavItem collapsed={false} navigationWidth={52} onOpen={vi.fn()} />)

  fireEvent.click(screen.getByRole('button', { name: '通知 1件' }))
  // Among all it comes in its place in time, and only the count at "Unread" says how many are for the user.
  expect(panel().getByText('未読 1件')).toBeInTheDocument()
  expect(cardsOf('通知')).toHaveLength(3)
  showUnread()
  expect(panel().getByRole('button', { name: '未読' })).toHaveTextContent('未読1')
  expect(cardsOf('通知')).toHaveLength(1)
  const quiet = cardsOf('そのほかの動き')
  expect(quiet.map((card) => within(card).getAllByRole('button')[0].textContent)).toEqual([expect.stringContaining('作者: コメント1件'), expect.stringContaining('CI: コメント1件作者: 承認')])
})

it('leaves out a To-Do whose comment or MR was read here, and shows it as read among all', () => {
  queryMock.mockImplementation((_sessionId: string, query: { done?: true } | null) => result(query?.done ? [] : [todo({ actionName: 'review_requested', createdAt: hoursAgo(2), title: 'Requested' })]))
  renderWithClient(<NotificationNavItem collapsed={false} navigationWidth={52} onOpen={vi.fn()} />)
  expect(screen.getByRole('button', { name: '通知 1件' })).toBeInTheDocument()

  act(() => markActivityRead(scope, { iid: '3', projectId: '77' }, hoursAgo(1)))
  fireEvent.click(screen.getByRole('button', { name: '通知' }))
  expect(within(cardsOf('通知')[0]).getByText('Requested')).toBeInTheDocument()
  expect(within(cardsOf('通知')[0]).getAllByRole('button')).toHaveLength(1)
  showUnread()
  expect(screen.getByText('未読の通知はありません')).toBeInTheDocument()
  expect(runDetailedMock).not.toHaveBeenCalled()
})

it('reads every page of notifications, at most four at a time, leaving out what is not a notification', async () => {
  queryMock.mockReturnValue(result([todo({})], { snapshot: { completeness: 'complete', data: [], fetchedAt: 1, nextPage: 2, source: 'network' } }))
  const pages: Record<number, GitLabTodo[]> = {
    1: [todo({}), todo({ actionName: 'assigned', id: '2', iid: '4' }), todo({ actionName: 'build_failed', id: '3', iid: '5' })],
    2: [4, 5, 6, 7].map((id) => todo({ id: String(id), iid: String(id + 10) })),
  }
  gitlabQueryMock.mockImplementation(async ({ query }: { query: { page: number } }) => ({ completeness: 'complete', data: pages[query.page], fetchedAt: 1, nextPage: query.page === 1 ? 2 : null, source: 'network' }))
  const finish: Array<() => void> = []
  runDetailedMock.mockImplementation(() => new Promise((resolve) => { finish.push(() => resolve({ error: null, ok: true, status: 'success' })) }))
  renderWithClient(<NotificationNavItem collapsed={false} navigationWidth={52} onOpen={vi.fn()} />)

  fireEvent.click(screen.getByRole('button', { name: '通知 1件以上' }))
  fireEvent.click(screen.getByRole('button', { name: 'すべて既読' }))

  expect(await screen.findByRole('button', { name: '既読にしています… 0/6' })).toBeDisabled()
  expect(gitlabQueryMock.mock.calls.map(([input]) => (input as { mode: string; query: { page: number } }).query.page)).toEqual([1, 2])
  expect(gitlabQueryMock.mock.calls.every(([input]) => (input as { mode: string }).mode === 'network')).toBe(true)
  expect(runDetailedMock).toHaveBeenCalledTimes(4)
  while (finish.length) finish.shift()!()
  await waitFor(() => expect(runDetailedMock).toHaveBeenCalledTimes(6))
  while (finish.length) finish.shift()!()
  await waitFor(() => expect(screen.getByRole('button', { name: 'すべて既読' })).toBeEnabled())
  expect(runDetailedMock.mock.calls.map(([action]) => (action as { todoId: string }).todoId).sort()).toEqual(['1', '3', '4', '5', '6', '7'])
})

it('loads the next page as the stack is scrolled to its end, showing a notification once when pages shift', async () => {
  const pages: Record<number, { data: GitLabTodo[]; nextPage: number | null }> = {
    1: { data: [todo({})], nextPage: 2 },
    // The first one again (pages moved after a read elsewhere) and a new one.
    2: { data: [todo({}), todo({ actionName: 'build_failed', id: '2', iid: '4', title: 'Second page' })], nextPage: null },
  }
  // One object per page, as the cached hook gives the same result until the page changes.
  const results = Object.fromEntries(Object.entries(pages).map(([page, { data, nextPage }]) => [page, result(data, { snapshot: { completeness: 'complete', data, fetchedAt: 1, nextPage, source: 'network' } })]))
  queryMock.mockImplementation((_sessionId: string, query: { page: number } | null) => results[query?.page ?? 1])
  // The end of the stack comes into view as soon as it is watched.
  const observed: Element[] = []
  vi.stubGlobal('IntersectionObserver', class {
    constructor(private readonly callback: IntersectionObserverCallback) {}
    observe(target: Element) { observed.push(target); this.callback([{ isIntersecting: true, target } as IntersectionObserverEntry], this as unknown as IntersectionObserver) }
    disconnect() {}
  })
  renderWithClient(<NotificationNavItem collapsed={false} navigationWidth={52} onOpen={vi.fn()} />)

  fireEvent.click(screen.getByRole('button', { name: '通知 1件以上' }))

  expect(await screen.findByText('Second page')).toBeInTheDocument()
  expect(queryMock.mock.calls.some(([, query]) => (query as { page: number } | null)?.page === 2)).toBe(true)
  expect(within(screen.getByRole('list', { name: '通知' })).getAllByRole('listitem')).toHaveLength(2)
  expect(screen.getByText('すべて表示しました')).toBeInTheDocument()
  expect(observed.length).toBeGreaterThan(0)
})

it('offers the next page from a button where scrolling cannot be watched', async () => {
  vi.stubGlobal('IntersectionObserver', undefined)
  const first = result([todo({})], { snapshot: { completeness: 'complete', data: [], fetchedAt: 1, nextPage: 2, source: 'network' } })
  const second = result([todo({ id: '2', iid: '4', title: 'Second page' })])
  queryMock.mockImplementation((_sessionId: string, query: { page: number } | null) => query?.page === 2 ? second : first)
  renderWithClient(<NotificationNavItem collapsed={false} navigationWidth={52} onOpen={vi.fn()} />)

  fireEvent.click(screen.getByRole('button', { name: '通知 1件以上' }))
  expect(screen.queryByText('Second page')).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'さらに読み込む' }))
  expect(await screen.findByText('Second page')).toBeInTheDocument()
})

it('shows one MR as one card with a line each, at most three', () => {
  const by = (id: string, name: string) => ({ id, name, username: `user${id}` })
  const todos = [todo({ body: '最新のコメント', id: '9' }), todo({ actionName: 'build_failed', id: '2', iid: '4', title: 'Other' }), todo({ actionName: 'directly_addressed', body: '最初のコメント', id: '1' }),
    todo({ actionName: 'unmergeable', id: '3' }), todo({ actionName: 'review_requested', author: by('10', '佐藤'), createdAt: hoursAgo(1), id: '4' }), todo({ actionName: 'approval_required', author: by('11', '田中'), id: '5' })]
  queryMock.mockReturnValue(result(todos))
  renderWithClient(<NotificationNavItem collapsed={false} navigationWidth={52} onOpen={vi.fn()} />)

  fireEvent.click(screen.getByRole('button', { name: '通知 2件' }))
  const cards = cardsOf('通知')
  expect(cards).toHaveLength(2)
  for (const text of ['作者: メンション2件', '最初のコメント', 'マージ不可', '佐藤: レビュー依頼', 'ほか1件']) expect(within(cards[0]).getByText(text)).toBeInTheDocument()
  expect(within(cards[0]).queryByText('田中: 承認依頼')).not.toBeInTheDocument()
  expect(within(cards[1]).queryByText(/^ほか/u)).not.toBeInTheDocument()
})

it('offers a retry when saved notifications could not be refreshed', () => {
  const refresh = vi.fn()
  queryMock.mockReturnValue(result([todo({})], { error: { code: 'NETWORK', message: '接続できません' }, refresh, snapshot: { completeness: 'complete', data: [], fetchedAt: 1, nextPage: null, source: 'cache' }, stale: true }))
  renderWithClient(<NotificationNavItem collapsed={false} navigationWidth={52} onOpen={vi.fn()} />)

  fireEvent.click(screen.getByRole('button', { name: '通知 1件' }))
  expect(screen.getByText('保存済みの通知を表示中です。更新に失敗しました: 接続できません')).toBeInTheDocument()
  expect(screen.getByText(/^保存済み · /u)).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: '再試行' }))
  expect(refresh).toHaveBeenCalled()
})

it('shows an empty stack truthfully', () => {
  queryMock.mockReturnValue(result([todo({ actionName: 'assigned' })]))
  renderWithClient(<NotificationNavItem collapsed={false} navigationWidth={52} onOpen={vi.fn()} />)

  fireEvent.click(screen.getByRole('button', { name: '通知' }))
  expect(screen.getByText('通知はありません')).toBeInTheDocument()
})

it('shows everything first and the unread ones on request, and opens a read one without another read', () => {
  const read = todo({ id: '8', iid: '9', title: 'Already read' })
  queryMock.mockImplementation((_sessionId: string, query: { done?: true } | null) => result(query?.done ? [read] : []))
  const onOpen = vi.fn()
  renderWithClient(<NotificationNavItem collapsed={false} navigationWidth={52} onOpen={onOpen} />)
  fireEvent.click(screen.getByRole('button', { name: '通知' }))
  expect(panel().getByRole('button', { name: 'すべて' })).toHaveAttribute('aria-pressed', 'true')
  expect(queryMock).toHaveBeenCalledWith('session-1', { kind: 'todos', page: 1, done: true })
  expect(screen.getByText('未読 0件')).toBeInTheDocument()
  expect(panel().getByRole('button', { name: '未読' }).textContent).toBe('未読')
  expect(screen.getByRole('button', { name: 'すべて既読' })).toBeDisabled()

  showUnread()
  expect(screen.getByText('未読の通知はありません')).toBeInTheDocument()
  fireEvent.click(panel().getByRole('button', { name: 'すべて' }))
  fireEvent.click(screen.getByText('Already read'))
  expect(onOpen).toHaveBeenCalledWith({ iid: '9', projectId: '77' }, {})
  expect(runDetailedMock).not.toHaveBeenCalled()
})

it('keeps a card in its place among all as it is read, with the focus on it', () => {
  publish('5', [note('87', 'Looks good', hoursAgo(1))])
  publish('6', [note('88', 'Please check', hoursAgo(2))])
  queryMock.mockReturnValue(result([]))
  renderWithClient(<NotificationNavItem collapsed={false} navigationWidth={52} onOpen={vi.fn()} />)
  fireEvent.click(screen.getByRole('button', { name: '通知 2件' }))
  const titles = () => cardsOf('通知').map((card) => within(card).getByText(/^MR \d$/u).textContent)
  expect(titles()).toEqual(['MR 5', 'MR 6'])
  expect(within(cardsOf('通知')[0]).getByRole('img', { name: '未読' })).toBeInTheDocument()

  fireEvent.click(within(cardsOf('通知')[0]).getByRole('button', { name: '!5 の通知を既読にする' }))
  expect(titles()).toEqual(['MR 5', 'MR 6'])
  const [card] = cardsOf('通知')
  expect(within(card).queryByRole('img', { name: '未読' })).not.toBeInTheDocument()
  expect(within(card).getAllByRole('button')).toHaveLength(1)
  expect(within(card).getByRole('button')).toHaveFocus()
  expect(screen.getByRole('button', { name: '通知 1件' })).toBeInTheDocument()
})

it('shows one card for an MR with read and unread ones, the unread first', () => {
  const read = todo({ actionName: 'build_failed', createdAt: hoursAgo(1), id: '8', iid: '5' })
  publish('5', [note('87', 'Looks good', hoursAgo(2))])
  queryMock.mockImplementation((_sessionId: string, query: { done?: true } | null) => result(query?.done ? [read] : []))
  renderWithClient(<NotificationNavItem collapsed={false} navigationWidth={52} onOpen={vi.fn()} />)
  fireEvent.click(screen.getByRole('button', { name: '通知 1件' }))
  const cards = cardsOf('通知')
  expect(cards).toHaveLength(1)
  expect(cards[0].textContent).toMatch(/作者: コメント1件.*CI失敗/u)
  showUnread()
  expect(within(cardsOf('通知')[0]).queryByText('CI失敗')).not.toBeInTheDocument()
})

it('has a comment unread among all too while the bell counts it, though its To-Do was done elsewhere', () => {
  publish('5', [note('87', 'To the @team', hoursAgo(2))])
  const done = todo({ createdAt: hoursAgo(2), id: '8', iid: '5', webUrl: mentionUrl('5', '87') })
  queryMock.mockImplementation((_sessionId: string, query: { done?: true } | null) => result(query?.done ? [done] : []))
  renderWithClient(<NotificationNavItem collapsed={false} navigationWidth={52} onOpen={vi.fn()} />)
  fireEvent.click(screen.getByRole('button', { name: '通知 1件' }))
  expect(within(cardsOf('通知')[0]).getByRole('img', { name: '未読' })).toBeInTheDocument()
  expect(within(cardsOf('通知')[0]).queryByText('作者: メンション')).not.toBeInTheDocument()
})

it('loads on in the list that reaches back least, so no card comes in above one already shown', () => {
  vi.stubGlobal('IntersectionObserver', undefined)
  const read = (id: string, hours: number) => todo({ actionName: 'build_failed', createdAt: hoursAgo(hours), id, iid: id, title: `Read ${id}` })
  const more = { snapshot: { completeness: 'complete', data: [], fetchedAt: 1, nextPage: 2, source: 'network' } }
  const pages = { first: result([read('11', 1), read('12', 3)], more), pending: result([todo({ createdAt: hoursAgo(2), iid: '2', title: 'Unread 2' }), todo({ createdAt: hoursAgo(9), id: '3', iid: '3', title: 'Unread 9' })]), second: result([read('13', 5)]) }
  queryMock.mockImplementation((_sessionId: string, query: { done?: true; page: number } | null) => !query?.done ? pages.pending : query.page === 2 ? pages.second : pages.first)
  renderWithClient(<NotificationNavItem collapsed={false} navigationWidth={52} onOpen={vi.fn()} />)
  fireEvent.click(screen.getByRole('button', { name: '通知 2件' }))
  const titles = () => cardsOf('通知').map((card) => within(card).getByText(/^(?:Read|Unread) \d+$/u).textContent)
  expect(titles()).toEqual(['Read 11', 'Unread 2', 'Read 12'])
  // The one not reached yet is counted all the same.
  expect(screen.getByText('未読 2件')).toBeInTheDocument()

  fireEvent.click(screen.getByRole('button', { name: 'さらに読み込む' }))
  expect(titles()).toEqual(['Read 11', 'Unread 2', 'Read 12', 'Read 13', 'Unread 9'])
  expect(screen.getByText('すべて表示しました')).toBeInTheDocument()
})

it('shows the unread ones when the read ones cannot be had, and says so', () => {
  const failed = { ...result([], { error: { code: 'NETWORK', message: '接続できません' }, snapshot: null }), data: null }
  queryMock.mockImplementation((_sessionId: string, query: { done?: true } | null) => query?.done ? failed : result([todo({})]))
  renderWithClient(<NotificationNavItem collapsed={false} navigationWidth={52} onOpen={vi.fn()} />)
  fireEvent.click(screen.getByRole('button', { name: '通知 1件' }))
  expect(screen.getByText('既読の通知を取得できませんでした: 接続できません')).toBeInTheDocument()
  expect(cardsOf('通知')).toHaveLength(1)
  fireEvent.click(screen.getByRole('button', { name: '再試行' }))
  expect(failed.refresh).toHaveBeenCalled()
})

it('leaves a comment that mentions the user to its To-Do, also once that is done', () => {
  publish('5', [note('88', '@reviewer please check', hoursAgo(1)), note('85', 'added 2 commits', hoursAgo(48), { system: true })])
  queryMock.mockReturnValue(result([todo({ body: '@reviewer please check', createdAt: hoursAgo(1), iid: '5', webUrl: mentionUrl('5', '88') })]))
  const { client, rerender } = renderWithClient(<NotificationNavItem collapsed={false} navigationWidth={52} onOpen={vi.fn()} />)
  // The push came before events were followed.
  fireEvent.click(screen.getByRole('button', { name: '通知 1件' }))
  expect(within(cardsOf('通知')[0]).getByText('作者: メンション')).toBeInTheDocument()
  expect(panel().queryByRole('list', { name: 'そのほかの動き' })).not.toBeInTheDocument()

  queryMock.mockReturnValue(result([]))
  rerender(<QueryClientProvider client={client}><NotificationNavItem collapsed={false} navigationWidth={52} onOpen={vi.fn()} /></QueryClientProvider>)
  expect(screen.getByRole('button', { name: '通知' })).toBeInTheDocument()
})

it('offers the MR\'s own button while a comment is unread, and reads all that is left with it', async () => {
  const client = new QueryClient()
  const key = ['gitlab', 'session-1', { kind: 'todos', page: 1 }]
  const data = [todo({ actionName: 'build_failed', id: '1' }), todo({ id: '2' }), todo({ id: '3', iid: '4' })]
  client.setQueryData(key, { error: null, snapshot: { completeness: 'complete', data, fetchedAt: 1, nextPage: null, source: 'network' } })
  publish('3', [note('87', 'Looks good', hoursAgo(2))])
  runDetailedMock.mockResolvedValue({ error: null, ok: true, status: 'success' })
  // The MR of the third To-Do has no unread comment: what it has is read as the MR shows, so no button comes and goes.
  renderWithClient(<><MarkNotificationReadButton iid="3" projectId="77" /><MarkNotificationReadButton iid="4" projectId="77" /></>, client)

  fireEvent.click(screen.getByRole('button', { name: '通知を既読にする' }))
  await waitFor(() => expect(sentTodos()).toEqual(['1', '2']))
  expect(screen.queryByRole('button', { name: '通知を既読にする' })).not.toBeInTheDocument()
})
