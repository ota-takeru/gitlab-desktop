import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'

import type { GitLabBranch, GitLabSession } from '../../types/gitlab'
import { BranchList } from './BranchList'
import { currentHash, navigate } from '../../app/router/navigation'
import { parseLocation } from '../../app/router/location'

const { openGitLabUrlMock, queryMock } = vi.hoisted(() => ({ openGitLabUrlMock: vi.fn(), queryMock: vi.fn() }))

vi.mock('../connections/connectionContext', () => ({
  useConnection: () => ({ session: sessionFixture }),
}))
vi.mock('../shared/useGitLabQuery', () => ({ useGitLabQuery: queryMock }))
vi.mock('../../lib/gitlab', async (importOriginal) => ({ ...await importOriginal<object>(), openGitLabUrl: openGitLabUrlMock }))

const sessionFixture: GitLabSession = { id: 'session-1', instanceUrl: 'https://gitlab.example', serverVersion: null, user: { id: '42', name: 'Reviewer', username: 'reviewer' } }
const feature: GitLabBranch = {
  commit: { authorName: 'Alice', committedDate: '2026-10-09T00:00:00.000Z', id: 'abc123', shortId: 'abc1', title: 'Add search' },
  default: false,
  merged: true,
  name: 'feature/search',
  protected: false,
  webUrl: 'https://gitlab.example/group/project/-/tree/feature/search',
}
const main: GitLabBranch = { commit: null, default: true, merged: false, name: 'main', protected: true, webUrl: '' }

function result(data: GitLabBranch[] | null, extra: object = {}) {
  return { data, error: null, loading: false, refreshing: false, refresh: vi.fn(), snapshot: data ? { completeness: 'complete', data, fetchedAt: 1, nextPage: null, source: 'network' } : null, stale: false, ...extra }
}

beforeEach(() => {
  navigate(parseLocation('#client/branches?projectId=7'), { replace: true })
  queryMock.mockReset().mockReturnValue(result([feature, main]))
  openGitLabUrlMock.mockReset().mockResolvedValue(undefined)
})

it('lists branches with their state and latest commit, and searches by name', () => {
  render(<BranchList onShowMergeRequests={vi.fn()} projectId="7" projectName="group/project" />)

  expect(queryMock).toHaveBeenLastCalledWith('session-1', { kind: 'branches', page: 1, projectId: '7', search: '' }, { keepPrevious: true })
  expect(screen.getByRole('heading', { name: 'group/projectのブランチ' })).toBeInTheDocument()
  expect(screen.getByText('2件取得')).toBeInTheDocument()
  expect(screen.getByLabelText('マージ済み')).toBeInTheDocument()
  expect(screen.getByLabelText('デフォルト')).toBeInTheDocument()
  expect(screen.getByLabelText('保護')).toBeInTheDocument()
  expect(screen.getByText(/Add search · Alice/u)).toBeInTheDocument()

  fireEvent.change(screen.getByRole('textbox', { name: 'ブランチを検索' }), { target: { value: ' feat ' } })
  fireEvent.click(screen.getByRole('button', { name: '検索' }))
  expect(queryMock).toHaveBeenLastCalledWith('session-1', { kind: 'branches', page: 1, projectId: '7', search: 'feat' }, { keepPrevious: true })
})

it('opens the MRs of a branch from its row and the branch on GitLab from its action', async () => {
  const onShowMergeRequests = vi.fn()
  render(<BranchList onShowMergeRequests={onShowMergeRequests} projectId="7" projectName="group/project" />)

  fireEvent.click(screen.getByRole('button', { name: 'feature/searchをGitLabで開く' }))
  await waitFor(() => expect(openGitLabUrlMock).toHaveBeenCalledWith('session-1', feature.webUrl))
  expect(onShowMergeRequests).not.toHaveBeenCalled()
  expect(screen.queryByRole('button', { name: 'mainをGitLabで開く' })).not.toBeInTheDocument()

  fireEvent.click(screen.getByRole('button', { name: 'feature/searchのMRを表示' }))
  expect(onShowMergeRequests).toHaveBeenCalledWith('feature/search')
})

it('tells an empty project from an unmatched search, and shows a failed fetch with retry', () => {
  queryMock.mockReturnValue(result([]))
  const view = render(<BranchList onShowMergeRequests={vi.fn()} projectId="7" projectName="group/project" />)
  expect(screen.getByText('ブランチはありません')).toBeInTheDocument()

  fireEvent.change(screen.getByRole('textbox', { name: 'ブランチを検索' }), { target: { value: 'nothing' } })
  fireEvent.click(screen.getByRole('button', { name: '検索' }))
  expect(screen.getByText('一致するブランチがありません')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: '検索をクリア' }))
  expect(screen.getByText('ブランチはありません')).toBeInTheDocument()

  view.unmount()
  queryMock.mockReturnValue(result(null, { error: { code: 'NETWORK', message: '接続できません' } }))
  render(<BranchList onShowMergeRequests={vi.fn()} projectId="7" projectName="group/project" />)
  expect(screen.getByText('接続できません')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: '再試行' })).toBeInTheDocument()
})

it('keeps the search of each project when its branches are opened again', () => {
  const view = render(<BranchList onShowMergeRequests={vi.fn()} projectId="7" projectName="group/project" />)
  fireEvent.change(screen.getByRole('textbox', { name: 'ブランチを検索' }), { target: { value: 'feat' } })
  fireEvent.click(screen.getByRole('button', { name: '検索' }))
  view.unmount()

  const first = currentHash()
  navigate(parseLocation('#client/branches?projectId=8'))
  const other = render(<BranchList onShowMergeRequests={vi.fn()} projectId="8" projectName="group/other" />)
  expect(screen.getByRole('textbox', { name: 'ブランチを検索' })).toHaveValue('')
  other.unmount()
  navigate(parseLocation(first))

  render(<BranchList onShowMergeRequests={vi.fn()} projectId="7" projectName="group/project" />)
  expect(screen.getByRole('textbox', { name: 'ブランチを検索' })).toHaveValue('feat')
  expect(queryMock).toHaveBeenLastCalledWith('session-1', { kind: 'branches', page: 1, projectId: '7', search: 'feat' }, { keepPrevious: true })
})

it('offers a branch\'s history as a row action, apart from its MRs', () => {
  const onShowHistory = vi.fn()
  const onShowMergeRequests = vi.fn()
  render(<BranchList onShowHistory={onShowHistory} onShowMergeRequests={onShowMergeRequests} projectId="7" projectName="group/project" />)

  fireEvent.click(screen.getByRole('button', { name: 'feature/searchの変更履歴を表示' }))
  expect(onShowHistory).toHaveBeenCalledWith('feature/search')
  expect(onShowMergeRequests).not.toHaveBeenCalled()
})

it('accepts history changes for this project only and never changes the URL under an MR', () => {
  render(<BranchList onShowMergeRequests={vi.fn()} projectId="7" projectName="group/project" />)
  const field = screen.getByRole('textbox', { name: 'ブランチを検索' })
  act(() => { navigate(parseLocation('#client/branches?projectId=7&page=4&search=release')) })
  expect(field).toHaveValue('release')
  expect(queryMock).toHaveBeenLastCalledWith('session-1', { kind: 'branches', page: 4, projectId: '7', search: 'release' }, { keepPrevious: true })
  act(() => { navigate(parseLocation('#client/branches?projectId=8&search=unrelated')) })
  expect(field).toHaveValue('release')
  act(() => { navigate(parseLocation('#client/branches?projectId=7&mr=7-1')) })
  fireEvent.change(field, { target: { value: 'wrong' } })
  expect(currentHash()).toBe('#client/branches?projectId=7&mr=7-1')
})

it('keeps saved branches and their timestamp through a failed refresh and lets the reader retry', () => {
  const saved = result([feature], { stale: true })
  const list = () => <BranchList onShowMergeRequests={vi.fn()} projectId="7" projectName="group/project" />
  queryMock.mockReturnValue({ ...saved, refreshing: true })
  const { rerender } = render(list())
  const stamp = screen.getByText(/1件取得 · 保存済み · /u).textContent!.split(' · 更新中')[0]
  expect(screen.getByRole('button', { name: '更新' })).toBeDisabled()
  queryMock.mockReturnValue({ ...saved, error: new Error('offline') })
  rerender(list())
  expect(screen.getByText(stamp)).toBeInTheDocument()
  expect(screen.getByText(/更新に失敗しました: offline/u)).toBeInTheDocument()
  expect(screen.getByText(/Add search · Alice/u)).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: '更新' }))
  expect(saved.refresh).toHaveBeenCalledTimes(1)
  queryMock.mockReturnValue(result([main]))
  rerender(list())
  expect(screen.queryByText(/offline/u)).toBeNull()
  expect(screen.queryByText(stamp)).toBeNull()
  expect(screen.getByText('main')).toBeInTheDocument()
})
