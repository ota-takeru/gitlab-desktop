import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render as renderAlone, screen, waitFor, within } from '@testing-library/react'
import type { ReactElement } from 'react'
import { beforeEach, expect, it, vi } from 'vitest'

import type { GitLabSession, MrApprovalsQuery } from '../../types/gitlab'
import { preferenceScope, scopedKey } from '../shared/preferences'
import { openWorkspaceTab, readWorkspace } from '../shared/personalWorkspace'
import { MergeRequestTabs } from './MergeRequestTabs'

vi.mock('../connections/connectionContext', () => ({
  useConnection: () => ({ session: sessionFixture }),
}))

const { queryGitLabMock } = vi.hoisted(() => ({ queryGitLabMock: vi.fn() }))
vi.mock('../../lib/gitlab', async (importOriginal) => ({ ...await importOriginal<object>(), cancelGitLabRequest: vi.fn(), queryGitLab: queryGitLabMock }))

const sessionFixture: GitLabSession = {
  id: 'session-1',
  instanceUrl: 'https://gitlab.example',
  serverVersion: null,
  user: { id: '42', name: 'Reviewer', username: 'reviewer' },
}
const scope = preferenceScope(sessionFixture.instanceUrl, sessionFixture.user.id)

let queryClient: QueryClient
function render(ui: ReactElement) {
  return renderAlone(ui, { wrapper: ({ children }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider> })
}

/** GitLab's answer: who approved each MR, by `projectPath!iid`; an MR left out was not returned. */
let approvers: Record<string, string[]>
interface Read { mode: string; query: MrApprovalsQuery }
const answer = ({ mode, query }: Read) => Promise.resolve(mode === 'cache' ? null : {
  completeness: 'complete',
  data: query.items.map((item) => ({ ...item, approvedBy: approvers[`${item.projectPath}!${item.iid}`] ?? null })),
  fetchedAt: 1,
  nextPage: null,
  source: 'network',
})
const networkReads = () => queryGitLabMock.mock.calls.map(([read]) => read as Read).filter((read) => read.mode === 'network').map((read) => read.query)

function storeOpenTabs(tabs: Array<{ iid: string; state?: string }>) {
  localStorage.setItem(scopedKey(scope, 'personal-workspace'), JSON.stringify({
    pinned: tabs.slice(20).map(({ iid }) => ({ projectId: '7', iid })),
    open: tabs.slice(0, 20).map(({ iid }) => ({ projectId: '7', iid })),
    tabs: Object.fromEntries(tabs.map(({ iid, state = 'opened' }) => [`7:${iid}`, { projectPath: 'team/app', state, title: `題名${iid}` }])),
  }))
}
const tabOf = (iid: string) => screen.getByRole('button', { name: new RegExp(`!${iid}（|!${iid}$`, 'u') })

beforeEach(() => {
  approvers = {}
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  queryGitLabMock.mockReset()
  queryGitLabMock.mockImplementation(answer)
  localStorage.clear()
  localStorage.setItem(scopedKey(scope, 'personal-workspace'), JSON.stringify({
    pinned: [{ projectId: '7', iid: '1' }],
    open: [{ projectId: '7', iid: '2' }, { projectId: '7', iid: '3' }],
    tabs: { '7:1': { projectPath: 'team/app', state: 'opened', title: '固定したMRの題名' }, '7:2': { projectPath: 'team/app', state: 'merged', title: '開いているMRの題名' } },
  }))
})

it('lists pinned tabs above open tabs with the remembered titles', () => {
  render(<MergeRequestTabs collapsed={false} onOpen={vi.fn()} selected={null} />)

  expect(within(screen.getByRole('list', { name: '固定したMR' })).getByText('固定したMRの題名')).toBeInTheDocument()
  const open = screen.getByRole('list', { name: '開いているMR' })
  expect(within(open).getByText('開いているMRの題名')).toBeInTheDocument()
  // A tab without a remembered title still shows which MR it is.
  expect(within(open).getByText('!3')).toBeInTheDocument()
})

it('shows Draft as an icon under the title instead of the title prefix', () => {
  localStorage.setItem(scopedKey(scope, 'personal-workspace'), JSON.stringify({
    pinned: [],
    open: [{ projectId: '7', iid: '5' }, { projectId: '7', iid: '6' }],
    tabs: { '7:5': { projectPath: 'team/app', state: 'opened', title: 'Draft: 準備中の題名' }, '7:6': { projectPath: 'team/app', state: 'opened', title: '題名 Draft: を含む' } },
  }))
  render(<MergeRequestTabs collapsed={false} onOpen={vi.fn()} selected={null} />)

  const draft = screen.getByRole('button', { name: '準備中の題名 Draft app !5（team/app）' })
  expect(within(draft).getByText('準備中の題名')).toBeInTheDocument()
  expect(within(draft).getByLabelText('Draft')).toBeInTheDocument()
  // Only a prefix makes an MR a draft.
  const ready = screen.getByRole('button', { name: '題名 Draft: を含む app !6（team/app）' })
  expect(within(ready).queryByLabelText('Draft')).not.toBeInTheDocument()
})

it('pins and unpins in the sidebar, keeping an unpinned MR as an open tab', () => {
  render(<MergeRequestTabs collapsed={false} onOpen={vi.fn()} selected={null} />)

  fireEvent.click(screen.getByRole('button', { name: '!2をサイドバーに固定' }))
  expect(readWorkspace(scope).pinned.map((ref) => ref.iid)).toEqual(['2', '1'])
  expect(readWorkspace(scope).open.map((ref) => ref.iid)).toEqual(['3'])

  fireEvent.click(screen.getByRole('button', { name: '!1の固定を外す' }))
  expect(readWorkspace(scope).pinned.map((ref) => ref.iid)).toEqual(['2'])
  expect(readWorkspace(scope).open.map((ref) => ref.iid)).toEqual(['1', '3'])
})

it('closing the shown tab returns to the MR shown before it, also a pinned one', () => {
  const store = (recent: string[]) => {
    localStorage.setItem(scopedKey(scope, 'personal-workspace'), JSON.stringify({
      pinned: [{ projectId: '7', iid: '1' }],
      open: ['5', '4', '3', '2'].map((iid) => ({ projectId: '7', iid })),
      recent: recent.map((iid) => ({ projectId: '7', iid })),
    }))
  }
  const closeShown = (iid: string) => {
    const onOpen = vi.fn()
    const view = render(<MergeRequestTabs collapsed={false} onOpen={onOpen} selected={{ projectId: '7', iid }} />)
    fireEvent.click(screen.getByRole('button', { name: `!${iid}を閉じる` }))
    view.unmount()
    return onOpen.mock.calls
  }

  // !5 was opened from !2, below its neighbour !4. The MR shown in between, !9, has no tab any more.
  store(['5', '9', '2', '4'])
  expect(closeShown('5')).toEqual([[{ projectId: '7', iid: '2' }]])
  store(['5', '1', '2'])
  expect(closeShown('5')).toEqual([[{ projectId: '7', iid: '1' }]])
})

it('closing a tab that is not shown stays on the shown MR', () => {
  const onOpen = vi.fn()
  render(<MergeRequestTabs collapsed={false} onOpen={onOpen} selected={{ projectId: '7', iid: '2' }} />)

  fireEvent.click(screen.getByRole('button', { name: '!3を閉じる' }))
  expect(onOpen).not.toHaveBeenCalled()
  expect(readWorkspace(scope).open.map((ref) => ref.iid)).toEqual(['2'])
})

it('closing the shown tab opens its neighbour when no other tab was shown before', () => {
  const onOpen = vi.fn()
  render(<MergeRequestTabs collapsed={false} onOpen={onOpen} selected={{ projectId: '7', iid: '2' }} />)

  fireEvent.click(screen.getByRole('button', { name: '!2を閉じる' }))
  expect(onOpen).toHaveBeenCalledWith({ projectId: '7', iid: '3' })
  expect(readWorkspace(scope).open.map((ref) => ref.iid)).toEqual(['3'])
})

it('adds an opened MR as the newest tab only when it has no tab yet', () => {
  openWorkspaceTab(scope, { projectId: '7', iid: '9' })
  openWorkspaceTab(scope, { projectId: '7', iid: '3' })
  openWorkspaceTab(scope, { projectId: '7', iid: '1' })
  expect(readWorkspace(scope).open.map((ref) => ref.iid)).toEqual(['9', '2', '3'])
  expect(readWorkspace(scope).pinned.map((ref) => ref.iid)).toEqual(['1'])
})

it('reorders tabs within their section with Alt and the arrow keys', () => {
  render(<MergeRequestTabs collapsed={false} onOpen={vi.fn()} selected={null} />)

  fireEvent.keyDown(screen.getByRole('button', { name: '開いているMRの題名 app !2（team/app）' }), { altKey: true, key: 'ArrowDown' })
  expect(readWorkspace(scope).open.map((ref) => ref.iid)).toEqual(['3', '2'])
  // Pinned tabs stay where they are.
  expect(readWorkspace(scope).pinned.map((ref) => ref.iid)).toEqual(['1'])
})

it('keeps the focused tab focused when the sidebar folds or unfolds', () => {
  const view = render(<MergeRequestTabs collapsed={false} onOpen={vi.fn()} selected={null} />)
  const tab = within(screen.getByRole('list', { name: '開いているMR' })).getByRole('button', { name: /開いているMRの題名/u })
  tab.focus()

  view.rerender(<MergeRequestTabs collapsed onOpen={vi.fn()} selected={null} />)
  expect(within(screen.getByRole('list', { name: '開いているMR' })).getByRole('button', { name: /開いているMRの題名/u })).toBe(tab)
  expect(tab).toHaveFocus()
  view.rerender(<MergeRequestTabs collapsed={false} onOpen={vi.fn()} selected={null} />)
  expect(tab).toHaveFocus()
})

it('marks approved MRs, by you or by others, from one read of the open MRs', async () => {
  storeOpenTabs([{ iid: '11' }, { iid: '12' }, { iid: '13' }, { iid: '14' }, { iid: '15', state: 'merged' }])
  approvers = { 'team/app!11': ['9', '42'], 'team/app!12': ['9'], 'team/app!13': [], 'team/app!15': ['9'] }
  render(<MergeRequestTabs collapsed={false} onOpen={vi.fn()} selected={null} />)

  expect(await within(tabOf('11')).findByLabelText('自分を含む2人が承認済み')).toBeInTheDocument()
  expect(within(tabOf('12')).getByLabelText('1人が承認済み')).toBeInTheDocument()
  // Without a mark, the description still tells an MR nobody approved from one GitLab did not answer for.
  expect(within(tabOf('13')).queryByLabelText(/承認/u)).not.toBeInTheDocument()
  expect(tabOf('13')).toHaveAttribute('aria-description', '未承認, Alt+↑/↓で並べ替え')
  expect(within(tabOf('14')).queryByLabelText(/承認/u)).not.toBeInTheDocument()
  expect(tabOf('14')).toHaveAttribute('aria-description', '承認状態を確認できません, Alt+↑/↓で並べ替え')
  // A merged MR is done with approval, so it is neither asked for nor marked.
  expect(tabOf('15')).toHaveAttribute('aria-description', 'Alt+↑/↓で並べ替え')
  expect(networkReads()).toEqual([{ items: ['11', '12', '13', '14'].map((iid) => ({ iid, projectPath: 'team/app' })), kind: 'mrApprovals' }])
})

it('shows the approval in place of the open state while the sidebar is folded', async () => {
  storeOpenTabs([{ iid: '11' }, { iid: '12' }])
  approvers = { 'team/app!11': ['42'], 'team/app!12': [] }
  render(<MergeRequestTabs collapsed onOpen={vi.fn()} selected={null} />)

  const icons = (iid: string) => within(tabOf(iid)).getAllByRole('img').map((icon) => icon.getAttribute('aria-label'))
  await waitFor(() => expect(icons('11')).toEqual(['自分を含む1人が承認済み']))
  expect(icons('12')).toEqual(['Open'])
})

it('says the approvals are unknown when they cannot be read', async () => {
  storeOpenTabs([{ iid: '11' }])
  queryGitLabMock.mockImplementation(({ mode }: Read) => mode === 'cache' ? Promise.resolve(null) : Promise.reject(Object.assign(new Error('offline'), { code: 'NETWORK_ERROR' })))
  render(<MergeRequestTabs collapsed onOpen={vi.fn()} selected={null} />)

  expect(tabOf('11')).toHaveAttribute('aria-description', '承認状態を確認中')
  await waitFor(() => expect(tabOf('11')).toHaveAttribute('aria-description', '承認状態を確認できません'))
})

it('keeps the marks while the approvals are read again for a newly opened MR', async () => {
  storeOpenTabs([{ iid: '11' }])
  approvers = { 'team/app!11': ['9'] }
  render(<MergeRequestTabs collapsed={false} onOpen={vi.fn()} selected={null} />)
  await within(tabOf('11')).findByLabelText('1人が承認済み')

  queryGitLabMock.mockImplementation(({ mode }: Read) => mode === 'cache' ? Promise.resolve(null) : new Promise(() => undefined))
  act(() => {
    storeOpenTabs([{ iid: '12' }, { iid: '11' }])
    globalThis.dispatchEvent(new Event('gitlab-workspace-preferences-change'))
  })
  await waitFor(() => expect(tabOf('12')).toHaveAttribute('aria-description', '承認状態を確認中, Alt+↑/↓で並べ替え'))
  await waitFor(() => expect(networkReads()).toHaveLength(2))
  expect(within(tabOf('11')).getByLabelText('1人が承認済み')).toBeInTheDocument()
})

it('asks for at most 30 MRs at once', async () => {
  storeOpenTabs(Array.from({ length: 31 }, (_, index) => ({ iid: String(index + 101) })))
  approvers = { 'team/app!131': ['9'] }
  render(<MergeRequestTabs collapsed={false} onOpen={vi.fn()} selected={null} />)

  expect(await within(tabOf('131')).findByLabelText('1人が承認済み')).toBeInTheDocument()
  expect(networkReads().map((query) => query.items.length)).toEqual([30, 1])
})
