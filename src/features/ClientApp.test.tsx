import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { focusManager } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'

import * as timings from '../lib/timings/recorder'
import { setLocalePreference } from '../i18n/i18n'
import type { GitLabSession, GitLabSnapshot, MergeRequest } from '../types/gitlab'
import { AutoUpdateSafetyProvider } from './shared/AutoUpdateSafety'
import { ClientScreens } from '../app/screens'
import { reportGitLabConnectivity } from './connectivity'
import { clearComposerBufferStore, createComposerBufferKey, useComposerBuffer } from '../components/useComposerBuffer'
import { scopedKey } from './shared/preferences'

/** The chips that switch the MR list between the reader's own MRs. */
const ownMrs = () => within(screen.getByRole('group', { name: 'よく使う絞り込み' }))
/** Which of the reader's own MRs the list shows; null for the search of every MR. */
function expectOwnMrs(shown: 'レビュー依頼' | '自分のMR' | null) {
  for (const name of ['レビュー依頼', '自分のMR']) expect(ownMrs().getByRole('button', { name })).toHaveAttribute('aria-pressed', String(name === shown))
}

const { accountReset, connection, gitlabQueryMock, invokeMock } = vi.hoisted(() => ({
  /** What ClientScreens gives the connection to run on a logout or an account replacement. */
  accountReset: { current: undefined as (() => void) | undefined },
  connection: {
    session: null as GitLabSession | null,
    status: 'idle',
    error: null,
    connect: vi.fn(),
    disconnect: vi.fn(),
    restore: vi.fn(),
  },
  gitlabQueryMock: vi.fn(),
  invokeMock: vi.fn(),
}))

vi.mock('./connections/ConnectionProvider', () => ({
  ConnectionProvider: ({ children, onAccountReset }: { children: ReactNode; onAccountReset?: () => void }) => {
    accountReset.current = onAccountReset
    return children
  },
}))
vi.mock('./connections/connectionContext', async (importOriginal) => ({ ...await importOriginal<object>(), useConnection: () => connection }))
vi.mock('./shared/useGitLabQuery', async () => {
  const { fakeGitLabQueries } = await import('../test/fakeGitLabQueries')
  const actual = await vi.importActual<typeof import('./shared/useGitLabQuery')>('./shared/useGitLabQuery')
  return { gitLabQueryKey: actual.gitLabQueryKey, heldGitLabRead: actual.heldGitLabRead, prefetchGitLabQuery: vi.fn(), useGitLabQueries: fakeGitLabQueries(gitlabQueryMock), useGitLabQuery: gitlabQueryMock, useRefreshOnceReached: actual.useRefreshOnceReached }
})
vi.mock('@tauri-apps/api/core', () => ({
  // An opened MR lists its unsent line comments; none are saved here.
  invoke: (command: string, ...rest: unknown[]) => command === 'list_local_drafts' ? Promise.resolve([]) : invokeMock(command, ...rest),
  isTauri: () => true,
}))
vi.mock('@tauri-apps/api/window', () => ({ getCurrentWindow: () => ({ destroy: async () => undefined, isMaximized: async () => false, onCloseRequested: async () => () => undefined, onResized: async () => () => undefined }) }))
vi.mock('../lib/localRepository', async () => ({ ...await vi.importActual<typeof import('../lib/localRepository')>('../lib/localRepository'), getLocalScanFolders: async () => [] }))

/** Esc returns an open MR to its list, once the MR shows. */
async function returnToList() {
  await screen.findByRole('tab', { name: '変更' })
  fireEvent.keyDown(window, { key: 'Escape' })
}

/** Back reaches the page after the click, outside act, and the screens follow it in a transition. */
const renderBack = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)))

const sessionFixture: GitLabSession = { id: 'session-1', instanceUrl: 'https://gitlab.com', serverVersion: null, user: { id: '1', name: 'One', username: 'one' } }
const mergeRequestFixture: MergeRequest = {
  author: { id: '2', name: 'Reviewer', username: 'reviewer' },
  description: 'Details for a route restoration test.',
  diffRefs: { baseSha: 'base', headSha: 'head', startSha: 'start' },
  headSha: 'head',
  id: 'mr-7',
  iid: '7',
  projectId: '42',
  sourceBranch: 'feature/search',
  state: 'opened',
  targetBranch: 'main',
  title: 'Add searchable list',
  updatedAt: '2026-09-30T12:00:00.000Z',
  webUrl: 'https://gitlab.com/group/project/-/merge_requests/7',
}

// The screens ClientScreens loads on demand are loaded first, as the app preloads them while idle.
beforeAll(() => Promise.all([import('./mergeRequests/MergeRequestDetail'), import('./mergeRequests/LocalChanges'), import('./projects/CodeBrowser')]), 180_000)

beforeEach(() => {
  window.history.replaceState(null, '', '#client/settings')
  invokeMock.mockReset()
  gitlabQueryMock.mockReset().mockImplementation(() => emptyQueryResult())
  connection.session = sessionFixture
  connection.status = 'connected'
  // Each test opens MRs without the tabs earlier tests left them on.
  localStorage.removeItem(scopedKey({ instanceUrl: sessionFixture.instanceUrl, userId: sessionFixture.user.id }, 'mr-screens'))
})
afterEach(() => window.history.replaceState(null, '', '/'))

function emptyQueryResult() {
  return { data: null, error: null, loading: false, refreshing: false, refresh: vi.fn(), snapshot: null, stale: false }
}

function snapshot<T>(data: T): GitLabSnapshot<T> {
  return { completeness: 'complete', data, fetchedAt: Date.now(), nextPage: null, source: 'network' }
}

function ComposerProbe() {
  const buffer = useComposerBuffer(createComposerBufferKey(connection.session, 'project-1', '7', 'new'))
  return <textarea aria-label="retained body" onChange={(event) => buffer.change(event.target.value)} value={buffer.body} />
}

it('keeps a user MR list and its filters when switching profile tabs and returning from an MR', async () => {
  window.history.replaceState(null, '', '#client/user?username=one&search=searchable')
  invokeMock.mockResolvedValue({ configured: false, version: null, notes: null })
  gitlabQueryMock.mockImplementation((_sessionId: string | null, query: { kind?: string } | null) => {
    const data = query?.kind === 'user' ? sessionFixture.user
      : query?.kind === 'mrs' ? [mergeRequestFixture]
      : query?.kind === 'mr' ? mergeRequestFixture
      : query?.kind === 'userProjects' ? [] : null
    return { ...emptyQueryResult(), data, snapshot: data === null ? null : snapshot(data) }
  })
  render(<ClientScreens colorPreference="dark" onColorPreferenceChange={() => undefined} />)
  expect(await screen.findByRole('tab', { name: '作成したMR' })).toHaveAttribute('aria-selected', 'true')
  expect(gitlabQueryMock).toHaveBeenCalledWith('session-1', expect.objectContaining({ kind: 'mrs', authorId: '1', state: 'all', search: 'searchable' }), expect.anything())
  fireEvent.change(screen.getByRole('combobox', { name: 'MRをタイトル・説明・MR番号で検索' }), { target: { value: 'searchable list' } })
  fireEvent.submit(screen.getByRole('combobox', { name: 'MRをタイトル・説明・MR番号で検索' }).closest('form')!)
  expect(window.location.hash).toContain('#client/user?')
  expect(new URLSearchParams(window.location.hash.split('?')[1]).get('username')).toBe('one')
  fireEvent.click(screen.getByRole('tab', { name: 'プロジェクト' }))
  expect(await screen.findByRole('tab', { name: 'プロジェクト' })).toHaveAttribute('aria-selected', 'true')
  expect(gitlabQueryMock).toHaveBeenCalledWith('session-1', expect.objectContaining({ kind: 'userProjects', userId: '1' }), expect.anything())
  fireEvent.click(screen.getByRole('tab', { name: '作成したMR' }))
  expect(await screen.findByRole('combobox', { name: 'MRをタイトル・説明・MR番号で検索' })).toHaveValue('searchable list')
  fireEvent.click(document.querySelector('[data-screen-active="true"] [data-list-row="true"][data-mr-id="42-7"]')!)
  // The first MR screen of the file renders after its lazily loaded module resolves, in the transition that opened it.
  await act(async () => { await import('./mergeRequests/MergeRequestDetail') })
  expect(await screen.findByRole('heading', { name: 'Add searchable list' })).toBeInTheDocument()
  await returnToList()
  await waitFor(() => expect(window.location.hash).not.toContain('mr='))
  await renderBack()
  expect(screen.getByRole('tab', { name: '作成したMR' })).toBeVisible()
  expect(screen.getByRole('combobox', { name: 'MRをタイトル・説明・MR番号で検索' })).toHaveValue('searchable list')
})

it('shows a missing user without fetching unscoped MRs or projects', () => {
  window.history.replaceState(null, '', '#client/user?username=missing')
  invokeMock.mockResolvedValue({ configured: false, version: null, notes: null })
  gitlabQueryMock.mockImplementation((_sessionId: string | null, query: { kind?: string } | null) => query?.kind === 'user'
    ? { ...emptyQueryResult(), snapshot: snapshot(null) } : emptyQueryResult())
  render(<ClientScreens colorPreference="dark" onColorPreferenceChange={() => undefined} />)
  expect(screen.getByText('ユーザーが見つかりません')).toBeInTheDocument()
  expect(gitlabQueryMock.mock.calls.some(([, query]) => query?.kind === 'userProjects' || query?.kind === 'mrs' && !query.reviewerId && !query.assigneeId && !query.authorId)).toBe(false)
})

it('retains the installation guard when authentication expiry resets the private workspace', async () => {
  let rejectInstall: (reason: Error) => void = () => undefined
  invokeMock.mockImplementation((command: string) => {
    if (command === 'check_app_update') return Promise.resolve({ configured: true, version: '0.2.0', notes: null })
    if (command === 'download_app_update') return Promise.resolve(null)
    if (command === 'install_app_update') return new Promise((_, reject) => { rejectInstall = reject })
    if (command === 'runtime_info') return Promise.resolve({ appVersion: '9.9.9', arch: 'x86_64', os: 'windows' })
    throw new Error(`Unexpected command: ${command}`)
  })
  const app = () => <ClientScreens colorPreference="dark" onColorPreferenceChange={() => undefined} />
  const view = render(app())
  // The sidebar offers the update on every screen; the settings show it too.
  fireEvent.click(await screen.findByRole('button', { name: '再起動して v0.2.0 に更新' }))
  expect(await screen.findByRole('dialog')).toBeInTheDocument()

  connection.session = null
  connection.status = 'idle'
  view.rerender(app())
  expect(screen.getByRole('dialog')).toBeInTheDocument()
  expect(screen.queryByRole('textbox', { name: 'GitLab URL' })).not.toBeInTheDocument()
  expect(invokeMock.mock.calls.filter(([command]) => command === 'check_app_update')).toHaveLength(1)

  await act(async () => rejectInstall(new Error('download failed')))
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  expect(screen.getByRole('textbox', { name: 'GitLab URL' })).toBeInTheDocument()
  expect(within(screen.getByRole('contentinfo')).getByText('download failed')).toBeInTheDocument()
})

it('waits for session restoration before choosing the default route', async () => {
  window.history.replaceState(null, '', '/')
  connection.session = null
  connection.status = 'checking'
  invokeMock.mockResolvedValue({ configured: false, version: null, notes: null })
  const app = () => <ClientScreens colorPreference="dark" onColorPreferenceChange={() => undefined} />
  const view = render(app())

  expect(window.location.hash).toBe('')
  expect(screen.getByText('GitLab接続を確認中…')).toBeInTheDocument()

  connection.session = sessionFixture
  connection.status = 'connected'
  view.rerender(app())

  await waitFor(() => expect(window.location.hash).toBe('#client/mrs'))
  expect(screen.getByRole('button', { name: 'MR一覧' })).toHaveAttribute('aria-current', 'page')
  expectOwnMrs(null)
  expect(screen.queryByRole('button', { name: /UI catalog/u })).not.toBeInTheDocument()
  expect(screen.queryByText('GitLab workspace')).not.toBeInTheDocument()
  expect(screen.queryByText('自分の GitLab 作業を、軽く始める')).not.toBeInTheDocument()
})

it('maps a legacy home URL to the MR search, the first tab by default', async () => {
  window.history.replaceState(null, '', '#client/home')
  invokeMock.mockResolvedValue({ configured: false, version: null, notes: null })
  render(<ClientScreens colorPreference="dark" onColorPreferenceChange={() => undefined} />)

  await waitFor(() => expect(window.location.hash).toBe('#client/mrs'))
  expectOwnMrs(null)
  expect(screen.queryByRole('button', { name: /ホーム/u })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /UI catalog/u })).not.toBeInTheDocument()
})

it('starts the MR list at the first tab in the reader order and searches all MRs with Ctrl+K', async () => {
  localStorage.setItem('gitlab-desktop:device:mr-hub-tab-order', JSON.stringify(['waiting', 'search']))
  try {
    window.history.replaceState(null, '', '#client/home')
    invokeMock.mockResolvedValue({ configured: false, version: null, notes: null })
    render(<ClientScreens colorPreference="dark" onColorPreferenceChange={() => undefined} />)

    await waitFor(() => expect(window.location.hash).toBe('#client/mrs?reviewer=self&state=opened'))
    expectOwnMrs('レビュー依頼')

    // "/" searches the list on screen; Ctrl+K opens the search of all MRs and puts the focus in its field.
    fireEvent.keyDown(window, { key: '/' })
    expect(screen.getByRole('combobox', { name: 'レビュー依頼をタイトル・説明・MR番号で検索' })).toHaveFocus()
    fireEvent.keyDown(window, { ctrlKey: true, key: 'k' })
    await waitFor(() => expect(window.location.hash).toBe('#client/mrs'))
    const search = await screen.findByRole('combobox', { name: 'MRをタイトル・説明・MR番号で検索' })
    // The new list waits out of sight for up to one second. Its search field takes focus on reveal.
    await waitFor(() => expect(search).toHaveFocus())
  } finally {
    localStorage.removeItem('gitlab-desktop:device:mr-hub-tab-order')
  }
})

it.each(['assigned', 'created'])('starts at the reader\'s own MRs when the first former tab was %s', async (tab) => {
  localStorage.setItem('gitlab-desktop:device:mr-hub-tab-order', JSON.stringify([tab, 'search']))
  try {
    window.history.replaceState(null, '', '#client/home')
    invokeMock.mockResolvedValue({ configured: false, version: null, notes: null })
    render(<ClientScreens colorPreference="dark" onColorPreferenceChange={() => undefined} />)
    await waitFor(() => expect(window.location.hash).toBe('#client/mrs?involved=self&state=opened'))
    expectOwnMrs('自分のMR')
  } finally {
    localStorage.removeItem('gitlab-desktop:device:mr-hub-tab-order')
  }
})

it('opens a legacy full-page MR link over the first MR list tab', async () => {
  window.history.replaceState(null, '', '#client/mr?iid=7&projectId=42')
  invokeMock.mockResolvedValue({ configured: false, version: null, notes: null })
  gitlabQueryMock.mockImplementation((_sessionId: string | null, query: { kind?: string } | null) => query?.kind === 'mr'
    ? { ...emptyQueryResult(), data: mergeRequestFixture, snapshot: snapshot(mergeRequestFixture) }
    : emptyQueryResult())
  render(<ClientScreens colorPreference="dark" onColorPreferenceChange={() => undefined} />)

  await waitFor(() => expect(window.location.hash).toBe('#client/mrs?mr=42-7'))
  expect(await screen.findByRole('heading', { name: 'Add searchable list' })).toBeInTheDocument()
  await returnToList()
  await waitFor(() => expect(window.location.hash).toBe('#client/mrs'))
  expectOwnMrs(null)
})

it('keeps the navigation as it is while an MR is open, and remembers one choice', async () => {
  localStorage.removeItem('gitlab-desktop:device:sidebar-collapsed')
  window.history.replaceState(null, '', '#client/mrs?reviewer=self&state=opened&mr=42-7')
  invokeMock.mockResolvedValue({ configured: false, version: null, notes: null })
  gitlabQueryMock.mockImplementation((_sessionId: string | null, query: { kind?: string } | null) => query?.kind === 'mr'
    ? { ...emptyQueryResult(), data: mergeRequestFixture, snapshot: snapshot(mergeRequestFixture) }
    : emptyQueryResult())
  render(<ClientScreens colorPreference="dark" onColorPreferenceChange={() => undefined} />)

  expect(await screen.findByRole('button', { name: 'ナビゲーションを折りたたむ' })).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'ナビゲーションを折りたたむ' }))
  expect(localStorage.getItem('gitlab-desktop:device:sidebar-collapsed')).toBe('true')

  await returnToList()
  await waitFor(() => expect(window.location.hash).toBe('#client/mrs?reviewer=self&state=opened'))
  expect(screen.getByRole('button', { name: 'ナビゲーションを展開' })).toBeInTheDocument()
  localStorage.removeItem('gitlab-desktop:device:sidebar-collapsed')
})

it('shows an open MR in place of the list and returns to the list with Esc', async () => {
  window.history.replaceState(null, '', '#client/mrs?reviewer=self&state=opened&mr=42-7')
  invokeMock.mockResolvedValue({ configured: false, version: null, notes: null })
  gitlabQueryMock.mockImplementation((_sessionId: string | null, query: { kind?: string } | null) => {
    if (query?.kind === 'mrs') return { ...emptyQueryResult(), data: [mergeRequestFixture], snapshot: snapshot([mergeRequestFixture]) }
    if (query?.kind === 'mr') return { ...emptyQueryResult(), data: mergeRequestFixture, snapshot: snapshot(mergeRequestFixture) }
    return emptyQueryResult()
  })
  render(<ClientScreens colorPreference="dark" onColorPreferenceChange={() => undefined} />)

  expect(await screen.findByRole('heading', { name: 'Add searchable list' })).toBeInTheDocument()
  expect(document.querySelector('[data-list-pane]')).not.toBeVisible()
  expect(screen.queryByRole('button', { name: '一覧を隠す' })).not.toBeInTheDocument()

  fireEvent.keyDown(window, { key: 'Escape' })
  await waitFor(() => expect(window.location.hash).toBe('#client/mrs?reviewer=self&state=opened'))
  expect(screen.getByRole('region', { name: '一覧' })).toBeVisible()
  expect(screen.queryByRole('tab', { name: '変更' })).not.toBeInTheDocument()
})

it('moves the focus through the list with J and K without opening an MR', async () => {
  window.history.replaceState(null, '', '#client/mrs?reviewer=self&state=opened')
  invokeMock.mockResolvedValue({ configured: false, version: null, notes: null })
  const second = { ...mergeRequestFixture, id: 'mr-8', iid: '8', title: 'Second request' }
  gitlabQueryMock.mockImplementation((_sessionId: string | null, query: { kind?: string } | null) => query?.kind === 'mrs'
    ? { ...emptyQueryResult(), data: [mergeRequestFixture, second], snapshot: snapshot([mergeRequestFixture, second]) }
    : emptyQueryResult())
  render(<ClientScreens colorPreference="dark" onColorPreferenceChange={() => undefined} />)

  await within(screen.getByRole('region', { name: '一覧' })).findByText('Second request')
  fireEvent.keyDown(window, { key: 'j' })
  fireEvent.keyDown(window, { key: 'j' })
  expect(document.activeElement).toHaveTextContent('Second request')
  fireEvent.keyDown(window, { key: 'k' })
  expect(document.activeElement).toHaveTextContent('Add searchable list')
  expect(window.location.hash).toBe('#client/mrs?reviewer=self&state=opened')

  // An open menu keeps its letter keys.
  const menu = document.body.appendChild(document.createElement('div'))
  menu.setAttribute('role', 'menu')
  const item = menu.appendChild(document.createElement('button'))
  item.setAttribute('role', 'menuitem')
  item.focus()
  fireEvent.keyDown(item, { key: 'j' })
  expect(item).toHaveFocus()
  menu.remove()
})

it('keeps the list mounted and only toggles the selection parameter when opening an MR', async () => {
  window.history.replaceState(null, '', '#client/mrs?reviewer=self&state=opened')
  invokeMock.mockResolvedValue({ configured: false, version: null, notes: null })
  gitlabQueryMock.mockImplementation((_sessionId: string | null, query: { kind?: string } | null) => {
    if (query?.kind === 'mrs') return { ...emptyQueryResult(), data: [mergeRequestFixture], snapshot: snapshot([mergeRequestFixture]) }
    if (query?.kind === 'mr') return { ...emptyQueryResult(), data: mergeRequestFixture, snapshot: snapshot(mergeRequestFixture) }
    return emptyQueryResult()
  })
  render(<ClientScreens colorPreference="dark" onColorPreferenceChange={() => undefined} />)

  fireEvent.change(screen.getByRole('combobox', { name: 'レビュー依頼をタイトル・説明・MR番号で検索' }), { target: { value: 'unsent draft' } })
  fireEvent.click(await within(screen.getByRole('region', { name: '一覧' })).findByText('Add searchable list'))
  await waitFor(() => expect(window.location.hash).toBe('#client/mrs?reviewer=self&state=opened&mr=42-7'))
  await returnToList()
  await waitFor(() => expect(window.location.hash).toBe('#client/mrs?reviewer=self&state=opened'))
  await renderBack()
  expect(screen.getByRole('combobox', { name: 'レビュー依頼をタイトル・説明・MR番号で検索' })).toHaveValue('unsent draft')
})

it('takes the list out of the flow while an MR waits to show, so the MR never lays out narrow beside it', async () => {
  window.history.replaceState(null, '', '#client/mrs?reviewer=self&state=opened')
  invokeMock.mockResolvedValue({ configured: false, version: null, notes: null })
  gitlabQueryMock.mockImplementation((_sessionId: string | null, query: { kind?: string } | null) => {
    if (query?.kind === 'mrs') return { ...emptyQueryResult(), data: [mergeRequestFixture], snapshot: snapshot([mergeRequestFixture]) }
    if (query?.kind === 'mr') return { ...emptyQueryResult(), data: mergeRequestFixture, snapshot: snapshot(mergeRequestFixture) }
    return emptyQueryResult()
  })
  render(<ClientScreens colorPreference="dark" onColorPreferenceChange={() => undefined} />)
  const row = await within(screen.getByRole('region', { name: '一覧' })).findByText('Add searchable list')
  // The MR shows a frame after its reads settle: without frames it stays waiting.
  const frames = vi.spyOn(window, 'requestAnimationFrame').mockImplementation(() => 0)
  fireEvent.click(row)
  await waitFor(() => expect(document.querySelector('[data-list-pane]')).toHaveStyle({ position: 'absolute' }))
  expect(document.querySelector('[data-list-pane]')).toBeVisible()
  frames.mockRestore()
  await waitFor(() => expect(document.querySelector('[data-list-pane]')).not.toBeVisible())
})

it('returns to the list through history, so Back does not reopen the MR', async () => {
  window.history.replaceState(null, '', '#client/mrs?reviewer=self&state=opened')
  invokeMock.mockResolvedValue({ configured: false, version: null, notes: null })
  gitlabQueryMock.mockImplementation((_sessionId: string | null, query: { kind?: string } | null) => {
    if (query?.kind === 'mrs') return { ...emptyQueryResult(), data: [mergeRequestFixture], snapshot: snapshot([mergeRequestFixture]) }
    if (query?.kind === 'mr') return { ...emptyQueryResult(), data: mergeRequestFixture, snapshot: snapshot(mergeRequestFixture) }
    return emptyQueryResult()
  })
  render(<ClientScreens colorPreference="dark" onColorPreferenceChange={() => undefined} />)

  fireEvent.click(await within(screen.getByRole('region', { name: '一覧' })).findByText('Add searchable list'))
  await waitFor(() => expect(window.location.hash).toBe('#client/mrs?reviewer=self&state=opened&mr=42-7'))
  fireEvent.click(await screen.findByRole('tab', { name: '変更' }))
  await waitFor(() => expect(window.location.hash).toBe('#client/mrs?reviewer=self&state=opened&mr=42-7&tab=changes'))
  expect(window.history.state).toMatchObject({ depth: 2, list: '#client/mrs?reviewer=self&state=opened' })
  const entries = window.history.length

  // Two entries back to the list, not a third entry on top of the MR.
  await returnToList()
  await waitFor(() => expect(window.location.hash).toBe('#client/mrs?reviewer=self&state=opened'))
  expect(window.history.length).toBe(entries)
  await renderBack()
  expect(screen.queryByRole('tab', { name: '変更' })).not.toBeInTheDocument()

  // Reached directly, the MR has no list behind it and the list is opened instead.
  act(() => {
    window.history.replaceState(null, '', '#client/mrs?reviewer=self&state=opened&mr=42-7')
    window.dispatchEvent(new PopStateEvent('popstate'))
  })
  expect(await screen.findByRole('tab', { name: '変更' })).toBeInTheDocument()
  fireEvent.keyDown(window, { key: 'Escape' })
  await waitFor(() => expect(window.location.hash).toBe('#client/mrs?reviewer=self&state=opened'))
})

it('starts an MR at its description the first time and in the discussion after that', async () => {
  localStorage.removeItem(scopedKey({ instanceUrl: sessionFixture.instanceUrl, userId: sessionFixture.user.id }, 'personal-workspace'))
  window.history.replaceState(null, '', '#client/mrs?reviewer=self&state=opened&mr=42-7')
  invokeMock.mockResolvedValue({ configured: false, version: null, notes: null })
  gitlabQueryMock.mockImplementation((_sessionId: string | null, query: { kind?: string } | null) => query?.kind === 'mr'
    ? { ...emptyQueryResult(), data: mergeRequestFixture, snapshot: snapshot(mergeRequestFixture) }
    : emptyQueryResult())
  const app = () => <ClientScreens colorPreference="dark" onColorPreferenceChange={() => undefined} />
  const first = render(app())
  expect(await screen.findByRole('tab', { name: /議論/u })).toHaveAttribute('aria-selected', 'true')
  // The description is where the reader is, so nothing offers to pull it down.
  expect(screen.queryByRole('button', { name: '説明' })).not.toBeInTheDocument()
  first.unmount()

  // Without a recorded tab, such as for an MR viewed before tabs were recorded.
  localStorage.removeItem(scopedKey({ instanceUrl: sessionFixture.instanceUrl, userId: sessionFixture.user.id }, 'mr-screens'))
  render(app())
  expect(await screen.findByRole('tab', { name: /議論/u })).toHaveAttribute('aria-selected', 'true')
  expect(screen.getByRole('button', { name: '説明' })).toBeInTheDocument()
  // A tab chosen by hand is named in the location, so Back returns to it.
  fireEvent.click(screen.getByRole('tab', { name: 'パイプライン' }))
  await waitFor(() => expect(window.location.hash).toBe('#client/mrs?reviewer=self&state=opened&mr=42-7&tab=pipelines'))
  expect(screen.getByRole('tab', { name: 'パイプライン' })).toHaveAttribute('aria-selected', 'true')
})

it('opens an MR on the tab it last showed, also from the list and after a restart', async () => {
  window.history.replaceState(null, '', '#client/mrs?reviewer=self&state=opened')
  invokeMock.mockResolvedValue({ configured: false, version: null, notes: null })
  gitlabQueryMock.mockImplementation((_sessionId: string | null, query: { kind?: string } | null) => {
    if (query?.kind === 'mrs') return { ...emptyQueryResult(), data: [mergeRequestFixture], snapshot: snapshot([mergeRequestFixture]) }
    if (query?.kind === 'mr') return { ...emptyQueryResult(), data: mergeRequestFixture, snapshot: snapshot(mergeRequestFixture) }
    return emptyQueryResult()
  })
  const app = () => <ClientScreens colorPreference="dark" onColorPreferenceChange={() => undefined} />
  const first = render(app())
  fireEvent.click(await within(screen.getByRole('region', { name: '一覧' })).findByText('Add searchable list'))
  fireEvent.click(await screen.findByRole('tab', { name: '変更' }))
  await waitFor(() => expect(window.location.hash).toBe('#client/mrs?reviewer=self&state=opened&mr=42-7&tab=changes'))
  await returnToList()
  await waitFor(() => expect(window.location.hash).toBe('#client/mrs?reviewer=self&state=opened'))
  await renderBack()

  // Opened again from the list, the MR names its last tab in the location.
  fireEvent.click(await within(screen.getByRole('region', { name: '一覧' })).findByText('Add searchable list'))
  await waitFor(() => expect(window.location.hash).toBe('#client/mrs?reviewer=self&state=opened&mr=42-7&tab=changes'))
  first.unmount()

  // Reached without a tab, after a restart, it opens on that tab too.
  window.history.replaceState(null, '', '#client/mrs?reviewer=self&state=opened&mr=42-7')
  render(app())
  expect(await screen.findByRole('tab', { name: '変更' })).toHaveAttribute('aria-selected', 'true')
})

it('preserves MR search filters when returning from an opened request', async () => {
  window.history.replaceState(null, '', '#client/mrs?reviewer=self&state=opened&search=needle')
  invokeMock.mockResolvedValue({ configured: false, version: null, notes: null })
  gitlabQueryMock.mockImplementation((_sessionId: string | null, query: { kind?: string } | null) => {
    if (query?.kind === 'mrs') {
      return { ...emptyQueryResult(), data: [mergeRequestFixture], snapshot: snapshot([mergeRequestFixture]) }
    }
    if (query?.kind === 'mr') {
      return { ...emptyQueryResult(), data: mergeRequestFixture, snapshot: snapshot(mergeRequestFixture) }
    }
    return emptyQueryResult()
  })
  const app = () => <ClientScreens colorPreference="dark" onColorPreferenceChange={() => undefined} />
  render(app())

  fireEvent.click(await within(screen.getByRole('region', { name: '一覧' })).findByText('Add searchable list'))
  await returnToList()

  // Returning goes back through history, which completes after the click.
  await waitFor(() => expect(window.location.hash).toBe('#client/mrs?reviewer=self&state=opened&search=needle'))
  await renderBack()
  expect(screen.getByRole('combobox', { name: 'レビュー依頼をタイトル・説明・MR番号で検索' })).toHaveValue('needle')
  expectOwnMrs('レビュー依頼')
})

it.each([
  ['自分のMR', '自分のMR', 'page=1&state=opened&involved=self&orderBy=updated_at&sort=desc', 'involvedUserId'],
] as const)('opens and returns to the %s chip without selecting MR search', async (tab, heading, queryString, queryKey) => {
  invokeMock.mockResolvedValue({ configured: false, version: null, notes: null })
  gitlabQueryMock.mockImplementation((_sessionId: string | null, query: { kind?: string; involvedUserId?: string } | null) => {
    if (query?.kind === 'mrs') {
      return { ...emptyQueryResult(), data: [mergeRequestFixture], snapshot: snapshot([mergeRequestFixture]) }
    }
    if (query?.kind === 'mr') {
      return { ...emptyQueryResult(), data: mergeRequestFixture, snapshot: snapshot(mergeRequestFixture) }
    }
    return emptyQueryResult()
  })
  window.history.replaceState(null, '', '#client/mrs?reviewer=self&state=opened')
  render(<ClientScreens colorPreference="dark" onColorPreferenceChange={() => undefined} />)

  fireEvent.click(ownMrs().getByRole('button', { name: tab }))
  await waitFor(() => expect(window.location.hash).toBe(`#client/mrs?${queryString}`))
  expect(screen.getByRole('heading', { name: heading })).toBeInTheDocument()
  expectOwnMrs(tab)
  expect(gitlabQueryMock.mock.calls.some(([, query]) => query?.[queryKey] === '1')).toBe(true)

  // The list just left stays mounted, hidden, so only the shown one is searched.
  fireEvent.click(await within(screen.getByRole('region', { name: '一覧' })).findByText('Add searchable list'))
  // The open MR is marked by its sidebar tab, not by the list's place.
  expect(screen.getByRole('button', { name: 'MR一覧' })).not.toHaveAttribute('aria-current', 'page')

  await returnToList()
  await waitFor(() => expect(window.location.hash).toBe(`#client/mrs?${queryString}`))
  await renderBack()
  expectOwnMrs(tab)
  expect(screen.getByRole('button', { name: 'MR一覧' })).toHaveAttribute('aria-current', 'page')
})

it('returns to the last MR list tab from the navigation', async () => {
  window.history.replaceState(null, '', '#client/mrs?reviewer=self&state=opened')
  invokeMock.mockResolvedValue({ configured: false, version: null, notes: null })
  render(<ClientScreens colorPreference="dark" onColorPreferenceChange={() => undefined} />)

  fireEvent.click(ownMrs().getByRole('button', { name: '自分のMR' }))
  await waitFor(() => expect(window.location.hash).toBe('#client/mrs?page=1&state=opened&involved=self&orderBy=updated_at&sort=desc'))
  // Projects are a place of their own, without the MR list's chips.
  fireEvent.click(screen.getByRole('button', { name: 'プロジェクト' }))
  await waitFor(() => expect(window.location.hash).toBe('#client/projects'))
  await waitFor(() => expect(screen.queryByRole('group', { name: '自分のMR' })).not.toBeInTheDocument())

  fireEvent.click(screen.getByRole('button', { name: 'MR一覧' }))
  await waitFor(() => expect(window.location.hash).toBe('#client/mrs?page=1&state=opened&involved=self&orderBy=updated_at&sort=desc'))
  expectOwnMrs('自分のMR')
})

it('opens the project screen from an MR', async () => {
  window.history.replaceState(null, '', '#client/mrs?assignee=self&state=opened&mr=42-7')
  invokeMock.mockResolvedValue({ configured: false, version: null, notes: null })
  const withPath = { ...mergeRequestFixture, projectPath: 'group/project' }
  gitlabQueryMock.mockImplementation((_sessionId: string | null, query: { kind?: string } | null) => query?.kind === 'mr'
    ? { ...emptyQueryResult(), data: withPath, snapshot: snapshot(withPath) }
    : emptyQueryResult())
  render(<ClientScreens colorPreference="dark" onColorPreferenceChange={() => undefined} />)

  fireEvent.click(await screen.findByRole('button', { name: 'group/project' }))
  await waitFor(() => expect(window.location.hash).toBe('#client/overview?projectId=42&projectName=group%2Fproject'))
  expect(await screen.findByRole('heading', { name: 'group/projectの概要' })).toBeInTheDocument()
  expect(screen.getByRole('tab', { name: '概要' })).toHaveAttribute('aria-selected', 'true')
  expect(screen.getByRole('button', { name: 'プロジェクト' })).toHaveAttribute('aria-current', 'page')
  await waitFor(() => expect(screen.queryByRole('group', { name: '自分のMR' })).not.toBeInTheDocument())
})

it('switches a project screen between its MRs and branches, and shows the MRs of a branch', async () => {
  window.history.replaceState(null, '', '#client/mrs?projectId=42&projectName=group%2Fproject')
  invokeMock.mockResolvedValue({ configured: false, version: null, notes: null })
  const branch = { commit: null, default: false, merged: false, name: 'feature/search', protected: false, webUrl: '' }
  gitlabQueryMock.mockImplementation((_sessionId: string | null, query: { kind?: string } | null) => query?.kind === 'branches'
    ? { ...emptyQueryResult(), data: [branch], snapshot: snapshot([branch]) }
    : emptyQueryResult())
  render(<ClientScreens colorPreference="dark" onColorPreferenceChange={() => undefined} />)

  expect(screen.getByRole('tab', { name: 'MR' })).toHaveAttribute('aria-selected', 'true')
  fireEvent.click(screen.getByRole('tab', { name: 'ブランチ' }))
  await waitFor(() => expect(window.location.hash).toBe('#client/branches?projectId=42&projectName=group%2Fproject'))
  expect(screen.getByRole('button', { name: 'プロジェクト' })).toHaveAttribute('aria-current', 'page')
  expect(gitlabQueryMock.mock.calls.some(([, query]) => query?.kind === 'branches' && query.projectId === '42')).toBe(true)

  fireEvent.click(await screen.findByRole('button', { name: 'feature/searchのMRを表示' }))
  await waitFor(() => expect(window.location.hash).toBe('#client/mrs?projectId=42&projectName=group%2Fproject&sourceBranch=feature%2Fsearch&state=all'))
  // A list opened for the first time shows a frame later; the branches stay until then.
  await waitFor(() => expect(screen.getByRole('tab', { name: 'MR' })).toHaveAttribute('aria-selected', 'true'))
  expect(screen.getByText('ブランチ: feature/search')).toBeInTheDocument()

  // Choosing MR again returns to all the project's MRs.
  fireEvent.click(screen.getByRole('tab', { name: 'MR' }))
  await waitFor(() => expect(window.location.hash).toBe('#client/mrs?projectId=42&projectName=group%2Fproject'))
  // The same list now renders the URL's new conditions.
  await waitFor(() => expect(screen.queryByText('ブランチ: feature/search')).not.toBeInTheDocument())
})

it('keeps the account, theme and connection in one settings entry', async () => {
  window.history.replaceState(null, '', '#client/mrs?reviewer=self&state=opened')
  invokeMock.mockResolvedValue({ configured: false, version: null, notes: null })
  const onColorPreferenceChange = vi.fn()
  render(<ClientScreens colorPreference="dark" onColorPreferenceChange={onColorPreferenceChange} />)

  expect(screen.queryByRole('button', { name: /モードに切り替え/u })).not.toBeInTheDocument()
  const settings = screen.getByRole('button', { name: '@one · 設定' })
  expect(settings).toHaveTextContent('@one')
  fireEvent.click(settings)
  await waitFor(() => expect(window.location.hash).toBe('#client/settings'))
  expect(screen.getByRole('heading', { name: '設定' })).toBeInTheDocument()

  fireEvent.click(screen.getByRole('button', { name: 'ダーク' }))
  expect(onColorPreferenceChange).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'ライト' }))
  expect(onColorPreferenceChange).toHaveBeenLastCalledWith('light')
  fireEvent.click(screen.getByRole('button', { name: 'システムに合わせる' }))
  expect(onColorPreferenceChange).toHaveBeenLastCalledWith('system')
  expect(screen.getByRole('heading', { name: '自動取得と通知' })).toBeInTheDocument()
  expect(screen.getByRole('heading', { name: 'アプリの更新' })).toBeInTheDocument()
})

it('switches the settings page to the chosen language', async () => {
  window.history.replaceState(null, '', '#client/settings')
  invokeMock.mockResolvedValue({ configured: false, version: null, notes: null })
  render(<ClientScreens colorPreference="dark" onColorPreferenceChange={vi.fn()} />)

  expect(await screen.findByRole('heading', { name: '設定' })).toBeInTheDocument()
  fireEvent.mouseDown(screen.getByRole('combobox', { name: '言語' }))
  // Base UI's Select takes a mouse click only when the press started on the option.
  const option = await screen.findByRole('option', { name: 'English' })
  fireEvent.pointerDown(option)
  fireEvent.click(option)

  expect(await screen.findByRole('heading', { name: 'Settings' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Match system' })).toBeInTheDocument()
  expect(document.documentElement.lang).toBe('en')
  await act(() => setLocalePreference('ja'))
})

it.each(['#client/pinned', '#client/recent'])('starts the MR list for the former list link %s', async (hash) => {
  window.history.replaceState(null, '', hash)
  invokeMock.mockResolvedValue({ configured: false, version: null, notes: null })
  render(<ClientScreens colorPreference="dark" onColorPreferenceChange={() => undefined} />)

  await waitFor(() => expect(window.location.hash).toBe('#client/mrs'))
  expectOwnMrs(null)
})

it('moves back and forward with the mouse side buttons without moving twice', async () => {
  invokeMock.mockResolvedValue({ configured: false, version: null, notes: null })
  const back = vi.spyOn(window.history, 'back').mockImplementation(() => undefined)
  const forward = vi.spyOn(window.history, 'forward').mockImplementation(() => undefined)
  render(<ClientScreens colorPreference="dark" onColorPreferenceChange={() => undefined} />)

  fireEvent.mouseUp(window, { button: 3 })
  await waitFor(() => expect(back).toHaveBeenCalledTimes(1))
  fireEvent.mouseUp(window, { button: 4 })
  await waitFor(() => expect(forward).toHaveBeenCalledTimes(1))

  // The WebView already went back on its own.
  fireEvent.mouseUp(window, { button: 3 })
  fireEvent.popState(window)
  await new Promise((resolve) => globalThis.setTimeout(resolve, 100))
  expect(back).toHaveBeenCalledTimes(1)
})

it('steps through the history with the buttons over the corner, folded or not, and disables the ends', async () => {
  invokeMock.mockResolvedValue({ configured: false, version: null, notes: null })
  const entries = Object.assign(new EventTarget(), { canGoBack: true, canGoForward: false })
  vi.stubGlobal('navigation', entries)
  const back = vi.spyOn(window.history, 'back').mockImplementation(() => undefined)
  const forward = vi.spyOn(window.history, 'forward').mockImplementation(() => undefined)
  try {
    render(<ClientScreens colorPreference="dark" onColorPreferenceChange={() => undefined} />)
    const backButton = screen.getByRole('button', { name: '戻る' })
    const forwardButton = screen.getByRole('button', { name: '進む' })
    expect(forwardButton).toHaveAttribute('aria-disabled', 'true')
    fireEvent.click(forwardButton)
    expect(forward).not.toHaveBeenCalled()
    fireEvent.click(backButton)
    expect(back).toHaveBeenCalledTimes(1)

    backButton.focus()
    Object.assign(entries, { canGoBack: false, canGoForward: true })
    act(() => { entries.dispatchEvent(new Event('currententrychange')) })
    expect(backButton).toHaveAttribute('aria-disabled', 'true')
    expect(backButton).toHaveFocus()

    // The same buttons, not another pair in the folded navigation.
    fireEvent.click(screen.getByRole('button', { name: 'ナビゲーションを折りたたむ' }))
    expect(screen.getByRole('button', { name: '進む' })).toBe(forwardButton)
    fireEvent.click(forwardButton)
    expect(forward).toHaveBeenCalledTimes(1)
  } finally {
    vi.unstubAllGlobals()
    localStorage.removeItem('gitlab-desktop:device:sidebar-collapsed')
  }
})

it('keeps the collapsed navigation controls accessible', () => {
  invokeMock.mockResolvedValue({ configured: false, version: null, notes: null })
  render(<ClientScreens colorPreference="dark" onColorPreferenceChange={() => undefined} />)

  fireEvent.click(screen.getByRole('button', { name: 'ナビゲーションを折りたたむ' }))

  expect(screen.getByRole('button', { name: 'ナビゲーションを展開' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'MR一覧' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'プロジェクト' })).toBeInTheDocument()
})

it('keeps the navigation folded while the notifications are open', async () => {
  invokeMock.mockResolvedValue({ configured: false, version: null, notes: null })
  localStorage.removeItem('gitlab-desktop:device:sidebar-collapsed')
  render(<ClientScreens colorPreference="dark" onColorPreferenceChange={() => undefined} />)
  fireEvent.click(screen.getByRole('button', { name: 'ナビゲーションを折りたたむ' }))
  const aside = screen.getByRole('complementary')
  const peekDelay = () => act(() => new Promise((resolve) => globalThis.setTimeout(resolve, 400)))

  // Resting on the notification button does not unfold the navigation; resting elsewhere in it does.
  fireEvent.mouseOver(screen.getByRole('button', { name: '通知' }))
  await peekDelay()
  expect(within(aside).queryByText('プロジェクト')).not.toBeInTheDocument()
  fireEvent.mouseOver(screen.getByRole('button', { name: 'MR一覧' }))
  await peekDelay()
  expect(within(aside).getByText('プロジェクト')).toBeInTheDocument()

  // Opening the notifications folds it, and the panel's own pointer events (a portal's still
  // reach the navigation) do not unfold it while they are open.
  fireEvent.click(screen.getByRole('button', { name: '通知' }))
  expect(within(aside).queryByText('プロジェクト')).not.toBeInTheDocument()
  fireEvent.mouseOver(screen.getByRole('dialog', { name: '通知' }))
  await peekDelay()
  expect(within(aside).queryByText('プロジェクト')).not.toBeInTheDocument()
  fireEvent.keyDown(screen.getByRole('dialog', { name: '通知' }), { key: 'Escape' })
  await waitFor(() => expect(screen.queryByRole('dialog', { name: '通知' })).not.toBeInTheDocument())
  fireEvent.mouseLeave(aside)
  localStorage.removeItem('gitlab-desktop:device:sidebar-collapsed')
})

it('keeps the peeked navigation expanded after a click anywhere in it', async () => {
  invokeMock.mockResolvedValue({ configured: false, version: null, notes: null })
  localStorage.removeItem('gitlab-desktop:device:sidebar-collapsed')
  onTestFinished(() => localStorage.removeItem('gitlab-desktop:device:sidebar-collapsed'))
  render(<ClientScreens colorPreference="dark" onColorPreferenceChange={() => undefined} />)
  fireEvent.click(screen.getByRole('button', { name: 'ナビゲーションを折りたたむ' }))
  const aside = screen.getByRole('complementary')

  fireEvent.mouseOver(screen.getByRole('button', { name: 'MR一覧' }))
  await act(() => new Promise((resolve) => globalThis.setTimeout(resolve, 400)))
  fireEvent.click(within(aside).getByText('プロジェクト'))

  // Leaving it no longer folds it, and the choice is kept.
  fireEvent.mouseLeave(aside)
  expect(within(aside).getByText('プロジェクト')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'ナビゲーションを折りたたむ' })).toBeInTheDocument()
  expect(localStorage.getItem('gitlab-desktop:device:sidebar-collapsed')).toBe('false')
})

it('keeps places in the navigation, the reader\'s own MRs in chips, and opening by URL beside the title', () => {
  window.history.replaceState(null, '', '#client/mrs?reviewer=self&state=opened')
  invokeMock.mockResolvedValue({ configured: false, version: null, notes: null })
  render(<ClientScreens colorPreference="dark" onColorPreferenceChange={() => undefined} />)

  const navigation = screen.getByRole('navigation', { name: 'GitLab client navigation' })
  expect(within(within(navigation).getAllByRole('list')[0]).getAllByRole('button').map((button) => button.getAttribute('aria-label'))).toEqual(['MR一覧', 'プロジェクト'])
  // Notifications open over the page from their own button, not as a place.
  expect(screen.getByRole('button', { name: '通知' })).toHaveAttribute('aria-haspopup', 'dialog')
  expect(ownMrs().getAllByRole('button').map((chip) => chip.textContent)).toEqual(['レビュー依頼', '自分のMR'])
  expect(within(navigation).queryByRole('button', { name: 'MR検索' })).not.toBeInTheDocument()
  expect(within(navigation).queryByRole('button', { name: 'GitLabのURLから開く' })).not.toBeInTheDocument()

  fireEvent.click(screen.getByRole('button', { name: 'GitLabのURLから開く' }))
  expect(screen.getByRole('dialog', { name: 'GitLabのURLから開く' })).toBeInTheDocument()
})

it('clears in-memory composer buffers after an explicit logout', () => {
  clearComposerBufferStore()
  const probe = render(<AutoUpdateSafetyProvider><ComposerProbe /></AutoUpdateSafetyProvider>)
  fireEvent.change(screen.getByRole('textbox', { name: 'retained body' }), { target: { value: '明示切断前の本文' } })

  invokeMock.mockImplementation((command: string) => {
    if (command === 'check_app_update') return Promise.resolve({ configured: false, version: null, notes: null })
    if (command === 'runtime_info') return Promise.resolve({ appVersion: '9.9.9', arch: 'x86_64', os: 'windows' })
    throw new Error(`Unexpected command: ${command}`)
  })
  render(<ClientScreens colorPreference="dark" onColorPreferenceChange={() => undefined} />)

  act(() => accountReset.current?.())

  expect(screen.getByRole('textbox', { name: 'retained body' })).toHaveValue('')
  fireEvent.change(screen.getByRole('textbox', { name: 'retained body' }), { target: { value: '新しい本文' } })
  expect(screen.getByRole('textbox', { name: 'retained body' })).toHaveValue('新しい本文')
  probe.unmount()
  clearComposerBufferStore()
})

it('removes the record of operation times on a logout or an account replacement', () => {
  const clear = vi.spyOn(timings, 'clearTimings').mockResolvedValue()
  invokeMock.mockImplementation((command: string) => {
    if (command === 'check_app_update') return Promise.resolve({ configured: false, version: null, notes: null })
    if (command === 'runtime_info') return Promise.resolve({ appVersion: '9.9.9', arch: 'x86_64', os: 'windows' })
    throw new Error(`Unexpected command: ${command}`)
  })
  render(<ClientScreens colorPreference="dark" onColorPreferenceChange={() => undefined} />)
  expect(clear).not.toHaveBeenCalled()
  act(() => accountReset.current?.())
  expect(clear).toHaveBeenCalledOnce()
  clear.mockRestore()
})

it('clears in-memory composer buffers after an account replacement', () => {
  clearComposerBufferStore()
  const probe = render(<AutoUpdateSafetyProvider><ComposerProbe /></AutoUpdateSafetyProvider>)
  fireEvent.change(screen.getByRole('textbox', { name: 'retained body' }), { target: { value: '別アカウントへ切り替える本文' } })

  invokeMock.mockImplementation((command: string) => {
    if (command === 'check_app_update') return Promise.resolve({ configured: false, version: null, notes: null })
    if (command === 'runtime_info') return Promise.resolve({ appVersion: '9.9.9', arch: 'x86_64', os: 'windows' })
    throw new Error(`Unexpected command: ${command}`)
  })
  render(<ClientScreens colorPreference="dark" onColorPreferenceChange={() => undefined} />)

  act(() => accountReset.current?.())

  expect(screen.getByRole('textbox', { name: 'retained body' })).toHaveValue('')
  probe.unmount()
  clearComposerBufferStore()
})

it('preserves composer text when same-account reauthentication emits no replacement event', () => {
  clearComposerBufferStore()
  const probe = render(<AutoUpdateSafetyProvider><ComposerProbe /></AutoUpdateSafetyProvider>)
  fireEvent.change(screen.getByRole('textbox', { name: 'retained body' }), { target: { value: '同一アカウントで保持する本文' } })

  connection.session = { ...connection.session!, id: 'session-reauthenticated' }
  probe.rerender(<AutoUpdateSafetyProvider><ComposerProbe /></AutoUpdateSafetyProvider>)

  expect(screen.getByRole('textbox', { name: 'retained body' })).toHaveValue('同一アカウントで保持する本文')
  probe.unmount()
  clearComposerBufferStore()
})

it('leaves Ctrl+K and Esc to the composer and lists the shortcuts with ?', async () => {
  window.history.replaceState(null, '', '#client/mrs?reviewer=self&state=opened&mr=42-7')
  invokeMock.mockResolvedValue({ configured: false, version: null, notes: null })
  gitlabQueryMock.mockImplementation((_sessionId: string | null, query: { kind?: string } | null) => query?.kind === 'mr'
    ? { ...emptyQueryResult(), data: mergeRequestFixture, snapshot: snapshot(mergeRequestFixture) }
    : emptyQueryResult())
  render(<ClientScreens colorPreference="dark" onColorPreferenceChange={() => undefined} />)
  expect(await screen.findByRole('heading', { name: 'Add searchable list' })).toBeInTheDocument()

  const comment = document.createElement('textarea')
  const toolbar = document.createElement('div')
  toolbar.setAttribute('role', 'toolbar')
  const bold = document.createElement('button')
  toolbar.append(bold)
  document.body.append(comment, toolbar)
  try {
    fireEvent.keyDown(comment, { ctrlKey: true, key: 'k' })
    fireEvent.keyDown(bold, { key: 'Escape' })
    await new Promise((resolve) => globalThis.setTimeout(resolve, 20))
    expect(window.location.hash).toBe('#client/mrs?reviewer=self&state=opened&mr=42-7')

    fireEvent.keyDown(comment, { key: '?' })
    expect(screen.queryByRole('dialog', { name: 'キーボードショートカット' })).not.toBeInTheDocument()
    fireEvent.keyDown(window, { key: '?' })
    const dialog = await screen.findByRole('dialog', { name: 'キーボードショートカット' })
    expect(within(dialog).getByText('すべてのMRを検索')).toBeInTheDocument()

    // An open dialog owns the keyboard: nothing moves underneath it or opens over it, and Esc closes only the dialog.
    await waitFor(() => expect(dialog).toContainElement(document.activeElement as HTMLElement))
    fireEvent.keyDown(document.activeElement!, { ctrlKey: true, key: 'k' })
    fireEvent.keyDown(document.activeElement!, { ctrlKey: true, key: 'o' })
    fireEvent.keyDown(document.activeElement!, { key: 'n' })
    await new Promise((resolve) => globalThis.setTimeout(resolve, 20))
    expect(window.location.hash).toBe('#client/mrs?reviewer=self&state=opened&mr=42-7')
    expect(screen.getAllByRole('dialog')).toHaveLength(1)
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'キーボードショートカット' })).not.toBeInTheDocument())
    await new Promise((resolve) => globalThis.setTimeout(resolve, 20))
    expect(window.location.hash).toBe('#client/mrs?reviewer=self&state=opened&mr=42-7')
  } finally {
    comment.remove()
    toolbar.remove()
  }
})

it('returns the focus to the MR row it was opened from', async () => {
  window.history.replaceState(null, '', '#client/mrs?reviewer=self&state=opened')
  invokeMock.mockResolvedValue({ configured: false, version: null, notes: null })
  gitlabQueryMock.mockImplementation((_sessionId: string | null, query: { kind?: string } | null) => {
    if (query?.kind === 'mrs') return { ...emptyQueryResult(), data: [mergeRequestFixture], snapshot: snapshot([mergeRequestFixture]) }
    if (query?.kind === 'mr') return { ...emptyQueryResult(), data: mergeRequestFixture, snapshot: snapshot(mergeRequestFixture) }
    return emptyQueryResult()
  })
  render(<ClientScreens colorPreference="dark" onColorPreferenceChange={() => undefined} />)

  fireEvent.click(await within(screen.getByRole('region', { name: '一覧' })).findByText('Add searchable list'))
  // The list stays under the MR while it fades in, so only the MR's own pane is searched.
  await waitFor(() => expect(within(document.querySelector<HTMLElement>('main[data-screen-active="true"]')!).getByRole('heading', { name: 'Add searchable list' })).toBeInTheDocument())
  fireEvent.keyDown(window, { key: 'Escape' })
  await waitFor(() => expect(window.location.hash).toBe('#client/mrs?reviewer=self&state=opened'))
  await renderBack()
  expect((document.activeElement as HTMLElement | null)?.dataset.mrId).toBe('42-7')
})

it('returns from an MR to the search of all MRs with Ctrl+K, its field taking the focus from the row', async () => {
  window.history.replaceState(null, '', '#client/mrs')
  invokeMock.mockResolvedValue({ configured: false, version: null, notes: null })
  gitlabQueryMock.mockImplementation((_sessionId: string | null, query: { kind?: string } | null) => {
    if (query?.kind === 'mrs') return { ...emptyQueryResult(), data: [mergeRequestFixture], snapshot: snapshot([mergeRequestFixture]) }
    if (query?.kind === 'mr') return { ...emptyQueryResult(), data: mergeRequestFixture, snapshot: snapshot(mergeRequestFixture) }
    return emptyQueryResult()
  })
  render(<ClientScreens colorPreference="dark" onColorPreferenceChange={() => undefined} />)

  fireEvent.click(await within(screen.getByRole('region', { name: '一覧' })).findByText('Add searchable list'))
  await waitFor(() => expect(window.location.hash).toMatch(/mr=42-7/u))
  fireEvent.keyDown(window, { ctrlKey: true, key: 'k' })
  await waitFor(() => expect(window.location.hash).toBe('#client/mrs'))
  await renderBack()
  expect(screen.getByRole('combobox', { name: 'MRをタイトル・説明・MR番号で検索' })).toHaveFocus()
})

it.each([
  ['FORBIDDEN', '権限がありません'],
  ['NOT_FOUND', 'MRが見つかりません'],
  ['NETWORK', 'GitLabに接続できません'],
] as const)('explains an MR that cannot open (%s) and retries it', async (code, title) => {
  window.history.replaceState(null, '', '#client/mrs?reviewer=self&state=opened&mr=42-7')
  invokeMock.mockResolvedValue({ configured: false, version: null, notes: null })
  const refresh = vi.fn()
  gitlabQueryMock.mockImplementation((_sessionId: string | null, query: { kind?: string } | null) => query?.kind === 'mr'
    ? { ...emptyQueryResult(), error: { code, message: 'GitLabの応答' }, refresh }
    : emptyQueryResult())
  render(<ClientScreens colorPreference="dark" onColorPreferenceChange={() => undefined} />)

  const detail = screen.getByRole('main')
  expect(await within(detail).findByText(title)).toBeInTheDocument()
  fireEvent.click(within(detail).getByRole('button', { name: '再試行' }))
  expect(refresh).toHaveBeenCalledTimes(1)
})

it('translates an open MR error when the language changes without a new query result', async () => {
  window.history.replaceState(null, '', '#client/mrs?reviewer=self&state=opened&mr=42-7')
  invokeMock.mockResolvedValue({ configured: false, version: null, notes: null })
  const missing = { ...emptyQueryResult(), error: { code: 'NOT_FOUND', message: 'not found' } }
  gitlabQueryMock.mockImplementation((_sessionId: string | null, query: { kind?: string } | null) => query?.kind === 'mr' ? missing : emptyQueryResult())
  render(<ClientScreens colorPreference="dark" onColorPreferenceChange={() => undefined} />)

  const detail = within(screen.getByRole('main'))
  expect(await detail.findByText('MRが見つかりません')).toBeInTheDocument()
  try {
    await act(() => setLocalePreference('en'))
    expect(detail.getByText('MR not found')).toBeInTheDocument()
    expect(detail.getByText('The MR may have been deleted, or the URL may be wrong.')).toBeInTheDocument()
  } finally {
    await act(() => setLocalePreference('ja'))
  }
})

it('keeps the screen and its URL when the token expires, and offers reconnecting in place', async () => {
  window.history.replaceState(null, '', '#client/mrs?reviewer=self&state=opened&mr=42-7')
  invokeMock.mockResolvedValue({ configured: false, version: null, notes: null })
  connection.session = null
  connection.status = 'disconnected'
  Object.assign(connection, { reauthRequired: { instanceUrl: 'https://gitlab.com', username: 'one' } })
  try {
    render(<ClientScreens colorPreference="dark" onColorPreferenceChange={() => undefined} />)

    expect(screen.getByRole('button', { name: '再接続' })).toBeInTheDocument()
    await new Promise((resolve) => globalThis.setTimeout(resolve, 20))
    expect(window.location.hash).toBe('#client/mrs?reviewer=self&state=opened&mr=42-7')
    expect(screen.getByRole('button', { name: 'MR一覧' })).toBeDisabled()
    expect(screen.getByText(/GitLabのトークンが使えなくなりました/u)).toBeInTheDocument()
  } finally {
    Object.assign(connection, { reauthRequired: null })
  }
})

it('shows the restore state at startup even when the window opens on a screen', () => {
  window.history.replaceState(null, '', '#client/mrs?reviewer=self&state=opened')
  connection.session = null
  connection.status = 'checking'
  invokeMock.mockResolvedValue({ configured: false, version: null, notes: null })
  render(<ClientScreens colorPreference="dark" onColorPreferenceChange={() => undefined} />)

  expect(screen.getByText('GitLab接続を確認中…')).toBeInTheDocument()
  expect(screen.queryByRole('textbox', { name: 'GitLab URL' })).not.toBeInTheDocument()
  expect(window.location.hash).toBe('#client/mrs?reviewer=self&state=opened')
})

it('turns the footer amber while GitLab cannot be reached and quiet again after a success', () => {
  window.history.replaceState(null, '', '#client/mrs?reviewer=self&state=opened')
  invokeMock.mockResolvedValue({ configured: false, version: null, notes: null })
  render(<ClientScreens colorPreference="dark" onColorPreferenceChange={() => undefined} />)
  const footer = screen.getByRole('contentinfo')
  expect(within(footer).getByRole('status')).toBeEmptyDOMElement()

  act(() => reportGitLabConnectivity({ code: 'NETWORK' }, true))
  expect(within(footer).getByText(/GitLabに接続できません · 保存済みデータを表示中/u)).toBeInTheDocument()
  // A denied resource still means GitLab answered; it does not change reachability.
  act(() => reportGitLabConnectivity({ code: 'FORBIDDEN' }))
  expect(within(footer).getByText(/GitLabに接続できません/u)).toBeInTheDocument()
  act(() => reportGitLabConnectivity(null))
  expect(within(footer).getByRole('status')).toBeEmptyDOMElement()
})

it('says the device is offline as soon as it loses the network, and only GitLab is unreachable once it is back', () => {
  window.history.replaceState(null, '', '#client/mrs?reviewer=self&state=opened')
  invokeMock.mockResolvedValue({ configured: false, version: null, notes: null })
  let online = true
  vi.spyOn(window.navigator, 'onLine', 'get').mockImplementation(() => online)
  render(<ClientScreens colorPreference="dark" onColorPreferenceChange={() => undefined} />)
  const footer = screen.getByRole('contentinfo')
  act(() => reportGitLabConnectivity({ code: 'NETWORK' }, true))
  expect(within(footer).getByText(/GitLabに接続できません/u)).toBeInTheDocument()

  online = false
  act(() => { window.dispatchEvent(new Event('offline')) })
  expect(within(footer).getByText(/オフライン · 保存済みデータを表示中/u)).toBeInTheDocument()
  online = true
  act(() => { window.dispatchEvent(new Event('online')) })
  expect(within(footer).getByText(/GitLabに接続できません/u)).toBeInTheDocument()
  act(() => reportGitLabConnectivity(null))
})

it('changes the sidebar width by dragging its edge and keeps it for the next start', () => {
  invokeMock.mockResolvedValue({ configured: false, version: null, notes: null })
  localStorage.removeItem('gitlab-desktop:device:sidebar-collapsed')
  localStorage.removeItem('gitlab-desktop:device:sidebar-width')
  render(<ClientScreens colorPreference="dark" onColorPreferenceChange={() => undefined} />)
  const edge = screen.getByRole('separator', { name: 'サイドバーの幅' })
  expect(edge).toHaveAttribute('aria-valuenow', '208')

  fireEvent.pointerDown(edge, { button: 0, clientX: 208, pointerId: 1 })
  fireEvent.pointerMove(edge, { clientX: 248, pointerId: 1 })
  fireEvent.pointerUp(edge, { pointerId: 1 })
  expect(edge).toHaveAttribute('aria-valuenow', '248')
  expect(localStorage.getItem('gitlab-desktop:device:sidebar-width')).toBe('248')

  // Past the widest width the drag stops at it.
  fireEvent.pointerDown(edge, { button: 0, clientX: 248, pointerId: 1 })
  fireEvent.pointerMove(edge, { clientX: 1000, pointerId: 1 })
  fireEvent.pointerUp(edge, { pointerId: 1 })
  expect(edge).toHaveAttribute('aria-valuenow', '420')
  localStorage.removeItem('gitlab-desktop:device:sidebar-width')
})

it('keeps the MR list mounted when it applies a search itself', async () => {
  window.history.replaceState(null, '', '#client/mrs?reviewer=self&state=opened')
  invokeMock.mockResolvedValue({ configured: false, version: null, notes: null })
  render(<ClientScreens colorPreference="dark" onColorPreferenceChange={() => undefined} />)

  const search = screen.getByRole('combobox', { name: 'レビュー依頼をタイトル・説明・MR番号で検索' })
  fireEvent.change(search, { target: { value: 'needle' } })
  fireEvent.submit(search.closest('form')!)
  await waitFor(() => expect(window.location.hash).toContain('search=needle'))
  expect(screen.getByRole('combobox', { name: 'レビュー依頼をタイトル・説明・MR番号で検索' })).toBe(search)

  // Switching to the reader's other MRs changes one condition in the same list and keeps the text.
  fireEvent.click(ownMrs().getByRole('button', { name: '自分のMR' }))
  await waitFor(() => expect(window.location.hash).toContain('involved=self'))
  expect(window.location.hash).toContain('search=needle')
  expect(window.location.hash).not.toContain('reviewer=')
  expect(screen.getByRole('combobox', { name: '自分のMRをタイトル・説明・MR番号で検索' })).toBe(search)
})

it('shows a list and an MR visited before as they were left, without building them again', async () => {
  window.history.replaceState(null, '', '#client/mrs?reviewer=self&state=opened')
  invokeMock.mockResolvedValue({ configured: false, version: null, notes: null })
  gitlabQueryMock.mockImplementation((_sessionId: string | null, query: { kind?: string } | null) => {
    if (query?.kind === 'mrs') return { ...emptyQueryResult(), data: [mergeRequestFixture], snapshot: snapshot([mergeRequestFixture]) }
    if (query?.kind === 'mr') return { ...emptyQueryResult(), data: mergeRequestFixture, snapshot: snapshot(mergeRequestFixture) }
    return emptyQueryResult()
  })
  render(<ClientScreens colorPreference="dark" onColorPreferenceChange={() => undefined} />)

  // Text typed but not applied survives a visit to another place.
  const search = screen.getByRole('combobox', { name: 'レビュー依頼をタイトル・説明・MR番号で検索' })
  fireEvent.change(search, { target: { value: 'typed' } })
  fireEvent.click(screen.getByRole('button', { name: /設定$/u }))
  await waitFor(() => expect(window.location.hash).toBe('#client/settings'))
  expect(search).not.toBeVisible()
  fireEvent.click(screen.getByRole('button', { name: 'MR一覧' }))
  await waitFor(() => expect(window.location.hash).toBe('#client/mrs?reviewer=self&state=opened'))
  expect(screen.getByRole('combobox', { name: 'レビュー依頼をタイトル・説明・MR番号で検索' })).toBe(search)
  expect(search).toHaveValue('typed')

  // An MR opened again is the same rendered page.
  fireEvent.click(await within(screen.getByRole('region', { name: '一覧' })).findByText('Add searchable list'))
  const heading = await screen.findByRole('heading', { level: 1, name: 'Add searchable list' })
  await returnToList()
  await waitFor(() => expect(heading).not.toBeVisible())
  fireEvent.click(within(screen.getByRole('region', { name: '一覧' })).getByText('Add searchable list'))
  await waitFor(() => expect(heading).toBeVisible())
  expect(screen.getByRole('heading', { level: 1, name: 'Add searchable list' })).toBe(heading)
})

it('tells the queries when the window regains focus from another app without a visibility change', () => {
  const listener = vi.fn()
  const unsubscribe = focusManager.subscribe(listener)
  window.dispatchEvent(new Event('focus'))
  unsubscribe()
  expect(listener).toHaveBeenCalledTimes(1)
})

describe('going back in the changes of an MR', () => {
  const changes = '#client/mrs?reviewer=self&state=opened&mr=42-7&tab=changes'
  const file = (path: string, line: string) => ({ collapsed: false, deletedFile: false, diff: `@@ -1 +1 @@\n-old\n+${line}\n`, newFile: false, newPath: path, oldPath: path, renamedFile: false, tooLarge: false })
  const commit = { authorName: 'One', createdAt: '2026-09-30T12:00:00.000Z', id: 'c'.repeat(40), message: 'Second commit', parentIds: ['b'.repeat(40)], title: 'Second commit' }
  const head = { ...commit, id: 'head', message: 'Head commit', parentIds: [commit.id], title: 'Head commit' }
  const step = async (direction: '戻る' | '進む') => {
    fireEvent.click(screen.getByRole('button', { name: direction }))
    await renderBack()
  }
  // The screen takes clicks once it has faded in.
  const nextFile = async () => fireEvent.click(await screen.findByRole('button', { name: '次のファイル' }))

  beforeEach(() => {
    invokeMock.mockResolvedValue({ configured: false, version: null, notes: null })
    const answers: Record<string, unknown> = {
      commitDiff: [file('src/a.txt', 'a in the commit')],
      diffs: [file('src/a.txt', 'line of a'), file('src/b.txt', 'line of b'), file('src/c.txt', 'line of c')],
      mr: mergeRequestFixture, commits: [head, commit], mrs: [mergeRequestFixture],
    }
    const results = new Map(Object.entries(answers).map(([kind, data]) => [kind, { ...emptyQueryResult(), data, snapshot: snapshot(data) }]))
    const empty = emptyQueryResult()
    gitlabQueryMock.mockImplementation((_sessionId: string | null, query: { kind?: string } | null) => results.get(query?.kind ?? '') ?? empty)
  })

  it('returns to each file shown before it leaves the tab, and forward again', async () => {
    window.history.replaceState(null, '', '#client/mrs?reviewer=self&state=opened&mr=42-7&tab=discussion')
    render(<ClientScreens colorPreference="dark" onColorPreferenceChange={() => undefined} />)
    const tab = await screen.findByRole('tab', { name: '変更' })
    fireEvent.click(tab)
    expect(await screen.findByText('line of a')).toBeInTheDocument()
    await nextFile()
    expect(await screen.findByText('line of b')).toBeInTheDocument()
    fireEvent.keyDown(document.body, { key: ']' })
    expect(await screen.findByText('line of c')).toBeInTheDocument()

    await step('戻る')
    expect(await screen.findByText('line of b')).toBeInTheDocument()
    await step('戻る')
    expect(await screen.findByText('line of a')).toBeInTheDocument()
    expect(window.location.hash).toBe(changes)
    await step('進む')
    expect(await screen.findByText('line of b')).toBeInTheDocument()
    await step('戻る')
    await step('戻る')
    await waitFor(() => expect(window.location.hash).toMatch(/tab=discussion/u))
    // The tab comes back with the file its entry had.
    await step('進む')
    expect(await screen.findByText('line of a')).toBeInTheDocument()
  })

  it('adds no step for showing the whole of the file on screen', async () => {
    window.history.replaceState(null, '', changes)
    render(<ClientScreens colorPreference="dark" onColorPreferenceChange={() => undefined} />)
    expect(await screen.findByText('line of a')).toBeInTheDocument()
    const entries = window.history.length
    fireEvent.click(await screen.findByRole('button', { name: 'ファイル全体' }))
    await renderBack()
    expect(window.history.length).toBe(entries)
  })

  it('returns from a commit to the file and the range shown before', async () => {
    window.history.replaceState(null, '', changes)
    render(<ClientScreens colorPreference="dark" onColorPreferenceChange={() => undefined} />)
    expect(await screen.findByText('line of a')).toBeInTheDocument()
    fireEvent.click(await screen.findByRole('button', { name: /Second commit/u }))
    expect(await screen.findByText('a in the commit')).toBeInTheDocument()
    await step('戻る')
    expect(await screen.findByText('line of a')).toBeInTheDocument()
  })

  it('still returns to the list with Esc from any file', async () => {
    window.history.replaceState(null, '', '#client/mrs?reviewer=self&state=opened')
    render(<ClientScreens colorPreference="dark" onColorPreferenceChange={() => undefined} />)
    fireEvent.click(await within(screen.getByRole('region', { name: '一覧' })).findByText('Add searchable list'))
    fireEvent.click(await screen.findByRole('tab', { name: '変更' }))
    expect(await screen.findByText('line of a')).toBeInTheDocument()
    await nextFile()
    expect(await screen.findByText('line of b')).toBeInTheDocument()
    await nextFile()
    expect(await screen.findByText('line of c')).toBeInTheDocument()
    fireEvent.keyDown(window, { key: 'Escape' })
    await waitFor(() => expect(window.location.hash).toBe('#client/mrs?reviewer=self&state=opened'))
  })
})
