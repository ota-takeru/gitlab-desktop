import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'

import { setLocalePreference } from '../../i18n/i18n'
import type { GitLabBranch, GitLabSession, TreeEntry } from '../../types/gitlab'
import { CodeBrowser } from './CodeBrowser'

const { queryMock } = vi.hoisted(() => ({ queryMock: vi.fn() }))

vi.mock('../connections/connectionContext', () => ({
  useConnection: () => ({ session: sessionFixture }),
}))
vi.mock('../shared/useGitLabQuery', () => ({ useGitLabQuery: queryMock }))

const sessionFixture: GitLabSession = { id: 'session-1', instanceUrl: 'https://gitlab.example', serverVersion: null, user: { id: '42', name: 'Reviewer', username: 'reviewer' } }
const blobSha = 'b'.repeat(40)
const entries: TreeEntry[] = [
  { id: blobSha, name: 'README.md', path: 'docs/README.md', type: 'blob' },
  { id: 'a'.repeat(40), name: 'api', path: 'docs/api', type: 'tree' },
  { id: 'c'.repeat(40), name: 'vendor', path: 'docs/vendor', type: 'commit' },
]
const branches: GitLabBranch[] = [
  { commit: null, default: false, merged: false, name: 'feature/x', protected: false, webUrl: '' },
  { commit: null, default: true, merged: false, name: 'main', protected: true, webUrl: '' },
]
const fileContent = { content: 'line one\nline two\n' }
const headSha = 'd'.repeat(40)

function result(data: unknown, extra: object = {}) {
  return { data, error: null, loading: false, previous: false, refreshing: false, refresh: vi.fn(), snapshot: data ? { completeness: 'complete', data, fetchedAt: 1, nextPage: null, source: 'network' } : null, stale: false, ...extra }
}

beforeEach(() => {
  queryMock.mockReset().mockImplementation((_sessionId: string, query: { kind: string } | null) => {
    if (query?.kind === 'tree') return result(entries)
    if (query?.kind === 'branches') return result(branches)
    if (query?.kind === 'repositoryCommits') return result([{ id: headSha }])
    if (query?.kind === 'file' || query?.kind === 'blob') return result(fileContent)
    return result(null)
  })
})

it('lists a folder with folders first and opens folders, files and the parent folder', () => {
  const onNavigate = vi.fn()
  render(<CodeBrowser location={{ path: 'docs', ref: 'feature/x' }} onNavigate={onNavigate} projectId="7" projectName="group/project" />)

  expect(queryMock).toHaveBeenCalledWith('session-1', { kind: 'tree', page: 1, path: 'docs', projectId: '7', ref: 'feature/x' }, { keepPrevious: true })
  const rows = within(screen.getByRole('list', { name: 'ファイル' })).getAllByRole('listitem').map((row) => row.textContent)
  expect(rows).toEqual(['..', 'api', 'README.md', 'vendorサブモジュール'])

  fireEvent.click(screen.getByRole('button', { name: 'api' }))
  expect(onNavigate).toHaveBeenLastCalledWith({ path: 'docs/api', ref: 'feature/x' })
  fireEvent.click(screen.getByRole('button', { name: 'README.md' }))
  expect(onNavigate).toHaveBeenLastCalledWith({ file: { path: 'docs/README.md', sha: blobSha }, path: 'docs', ref: 'feature/x' })
  fireEvent.click(screen.getByRole('button', { name: '上のフォルダへ' }))
  expect(onNavigate).toHaveBeenLastCalledWith({ path: '', ref: 'feature/x' })
  // A submodule points at another repository, so it does not open.
  expect(screen.getByText('vendor').closest('button')).toBeDisabled()
})

it("shows a file at the branch's latest commit with line numbers, and fetches no folder meanwhile", () => {
  render(<CodeBrowser location={{ file: { path: 'docs/README.md', sha: blobSha }, path: 'docs' }} onNavigate={vi.fn()} projectId="7" projectName="group/project" />)

  expect(queryMock).toHaveBeenCalledWith('session-1', { kind: 'file', path: 'docs/README.md', projectId: '7', sha: headSha }, { keepPrevious: expect.any(Function) as unknown })
  expect(queryMock).not.toHaveBeenCalledWith('session-1', expect.objectContaining({ kind: 'blob' }), expect.anything())
  expect(queryMock).not.toHaveBeenCalledWith('session-1', expect.objectContaining({ kind: 'tree' }), expect.anything())
  expect(screen.getByRole('button', { name: 'Markdownのソースを表示' })).toBeInTheDocument()
  expect(screen.queryByTestId('file-line')).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Markdownのソースを表示' }))
  expect(screen.getAllByTestId('file-line').map((line) => line.textContent)).toEqual(['1line one', '2line two'])
  expect(within(screen.getByRole('navigation', { name: '場所' })).getByText('README.md')).toBeInTheDocument()
})

it('reads the branch again on a refresh, so a newer version of the file replaces the one on screen', () => {
  const refreshHead = vi.fn()
  let head = { ...result([{ id: headSha }]), refresh: refreshHead }
  let file = result(fileContent)
  queryMock.mockImplementation((_sessionId: string, query: { kind: string } | null) => query?.kind === 'repositoryCommits' ? head : query?.kind === 'file' ? file : result(query?.kind === 'branches' ? branches : null))
  const view = () => <CodeBrowser location={{ file: { path: 'src/a.ts', sha: blobSha }, path: 'src' }} onNavigate={vi.fn()} projectId="7" projectName="group/project" />
  const { rerender } = render(view())
  fireEvent.click(screen.getByRole('button', { name: '更新' }))
  expect(refreshHead).toHaveBeenCalledTimes(1)

  // The version on screen stays while the newer one is read, but another file's never stands in for it.
  const newer = 'e'.repeat(40)
  head = { ...result([{ id: newer }]), refresh: refreshHead }
  file = result(fileContent, { previous: true })
  rerender(view())
  expect(screen.getAllByTestId('file-line')).toHaveLength(2)
  const read = queryMock.mock.calls.filter(([, query]) => (query as { kind: string } | null)?.kind === 'file').at(-1)!
  expect(read[1]).toEqual({ kind: 'file', path: 'src/a.ts', projectId: '7', sha: newer })
  const { keepPrevious } = read[2] as { keepPrevious: (previous: object) => boolean }
  expect(keepPrevious({ kind: 'file', path: 'src/a.ts', projectId: '7', sha: headSha })).toBe(true)
  expect(keepPrevious({ kind: 'file', path: 'src/b.ts', projectId: '7', sha: headSha })).toBe(false)

  file = result({ content: 'only line\n' })
  rerender(view())
  expect(screen.getAllByTestId('file-line').map((line) => line.textContent)).toEqual(['1only line'])
})

it('shows the version the folder listed when the latest commit cannot be read', () => {
  queryMock.mockImplementation((_sessionId: string, query: { kind: string } | null) => query?.kind === 'repositoryCommits'
    ? result(null, { error: { code: 'FORBIDDEN', message: 'no' } })
    : result(query?.kind === 'blob' ? fileContent : query?.kind === 'branches' ? branches : null))
  render(<CodeBrowser location={{ file: { path: 'src/a.ts', sha: blobSha }, path: 'src' }} onNavigate={vi.fn()} projectId="7" projectName="group/project" />)

  expect(queryMock).toHaveBeenCalledWith('session-1', { kind: 'blob', projectId: '7', sha: blobSha }, expect.anything())
  expect(screen.getAllByTestId('file-line')).toHaveLength(2)
  expect(screen.queryByRole('button', { name: 'Blame' })).toBeNull()
})

it('finds a branch that is not among the most recently updated ones by its name', async () => {
  const onNavigate = vi.fn()
  queryMock.mockImplementation((_sessionId: string, query: { kind: string; search?: string } | null) => {
    if (query?.kind === 'tree') return result(entries)
    if (query?.kind === 'branches') return result(query.search === 'old' ? [{ ...branches[0], name: 'release/old' }] : branches)
    return result(null)
  })
  render(<CodeBrowser location={{ path: '' }} onNavigate={onNavigate} projectId="7" projectName="group/project" />)

  fireEvent.click(screen.getByRole('combobox', { name: 'ブランチ' }))
  fireEvent.change(await screen.findByRole('combobox', { name: 'ブランチを検索' }), { target: { value: 'old' } })
  fireEvent.click(await screen.findByRole('option', { name: 'release/old' }))
  expect(onNavigate).toHaveBeenLastCalledWith({ path: '', ref: 'release/old' })
})

it('chooses with Enter only from the branches found for the text in the search', async () => {
  const onNavigate = vi.fn()
  queryMock.mockImplementation((_sessionId: string, query: { kind: string; search?: string } | null) => {
    if (query?.kind === 'tree') return result(entries)
    if (query?.kind === 'branches') return result(query.search ? [{ ...branches[0], default: false, name: `found/${query.search}` }] : branches)
    return result(null)
  })
  render(<CodeBrowser location={{ path: '' }} onNavigate={onNavigate} projectId="7" projectName="group/project" />)

  fireEvent.click(screen.getByRole('combobox', { name: 'ブランチ' }))
  const search = await screen.findByRole('combobox', { name: 'ブランチを検索' })
  const type = (value: string) => fireEvent.input(search, { inputType: 'insertText', target: { value } })
  type('v1')
  await waitFor(() => expect(screen.getByRole('option', { name: 'found/v1' })).toHaveAttribute('data-highlighted'))
  type('v12')
  expect(screen.queryByRole('option')).toBeNull()
  fireEvent.keyDown(search, { key: 'Enter' })
  expect(onNavigate).not.toHaveBeenCalled()

  await waitFor(() => expect(screen.getByRole('option', { name: 'found/v12' })).toHaveAttribute('data-highlighted'))
  fireEvent.keyDown(search, { key: 'Enter' })
  expect(onNavigate).toHaveBeenLastCalledWith({ path: '', ref: 'found/v12' })
})

it('names the default branch and starts at the top of the repository when another branch is chosen', async () => {
  const onNavigate = vi.fn()
  render(<CodeBrowser location={{ path: 'docs' }} onNavigate={onNavigate} projectId="7" projectName="group/project" />)

  expect(queryMock).toHaveBeenCalledWith('session-1', { kind: 'tree', page: 1, path: 'docs', projectId: '7' }, { keepPrevious: true })
  const branch = screen.getByRole('combobox', { name: 'ブランチ' })
  expect(branch).toHaveTextContent('main（デフォルト）')
  fireEvent.click(branch)
  fireEvent.click(await screen.findByRole('option', { name: 'feature/x' }))
  expect(onNavigate).toHaveBeenLastCalledWith({ path: '', ref: 'feature/x' })
})

it('explains a missing folder in the current language instead of showing an empty one', async () => {
  const error = { code: 'NOT_FOUND', message: 'not found' }
  queryMock.mockImplementation((_sessionId: string, query: { kind: string } | null) => query?.kind === 'tree'
    ? result(null, { error })
    : result(query?.kind === 'branches' ? branches : null))
  render(<CodeBrowser location={{ path: 'gone', ref: 'feature/x' }} onNavigate={vi.fn()} projectId="7" projectName="group/project" />)

  expect(screen.getByRole('alert')).toHaveTextContent('フォルダが見つかりません')
  try {
    await act(() => setLocalePreference('en'))
    expect(screen.getByRole('alert')).toHaveTextContent('Folder not found')
  } finally {
    await act(() => setLocalePreference('ja'))
  }
})

it('leads from a folder or a file to its history, but not from the top of the repository', () => {
  const onShowHistory = vi.fn()
  const { rerender } = render(<CodeBrowser location={{ path: '' }} onNavigate={vi.fn()} onShowHistory={onShowHistory} projectId="7" projectName="group/project" />)
  expect(screen.queryByRole('button', { name: 'このフォルダーの履歴' })).toBeNull()

  rerender(<CodeBrowser location={{ path: 'docs' }} onNavigate={vi.fn()} onShowHistory={onShowHistory} projectId="7" projectName="group/project" />)
  fireEvent.click(screen.getByRole('button', { name: 'このフォルダーの履歴' }))
  expect(onShowHistory).toHaveBeenLastCalledWith('docs')

  rerender(<CodeBrowser location={{ file: { path: 'docs/README.md', sha: blobSha }, path: 'docs' }} onNavigate={vi.fn()} onShowHistory={onShowHistory} projectId="7" projectName="group/project" />)
  fireEvent.click(screen.getByRole('button', { name: 'このファイルの履歴' }))
  expect(onShowHistory).toHaveBeenLastCalledWith('docs/README.md')
})

it('shows the origin of lines beside the file, and closes it with Esc', () => {
  const head = result([{ id: headSha }])
  const file = result(fileContent)
  const blame = result([{ authorName: 'Alice', commitId: 'e'.repeat(40), committedAt: '2026-09-01T10:00:00Z', lines: ['line one', 'line two'], title: 'Add a' }])
  const none = result(null)
  queryMock.mockImplementation((_sessionId: string, query: { kind: string } | null) => query?.kind === 'repositoryCommits' ? head : query?.kind === 'file' ? file : query?.kind === 'blame' ? blame : none)
  render(<CodeBrowser location={{ file: { path: 'src/a.ts', sha: blobSha }, path: 'src' }} onNavigate={vi.fn()} projectId="7" projectName="group/project" />)
  const panel = () => screen.queryByRole('region', { name: '2行目の経緯' })
  fireEvent.click(screen.getByRole('button', { name: 'Blame' }))
  fireEvent.click(screen.getByRole('button', { name: /^2行目のBlame/u }))
  expect(panel()).toBeVisible()
  expect(screen.getAllByTestId('file-line')[0]).toBeVisible()
  fireEvent.keyDown(document.body, { key: 'Escape' })
  expect(panel()).not.toBeInTheDocument()
  expect(screen.getAllByTestId('file-line')[0]).toBeVisible()

  // The line number does the same with Blame off.
  fireEvent.click(screen.getByRole('button', { name: 'Blame' }))
  expect(screen.queryByRole('button', { name: /のBlame:/u })).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: '2行目の経緯' }), { detail: 1 })
  expect(panel()).toBeVisible()
})
