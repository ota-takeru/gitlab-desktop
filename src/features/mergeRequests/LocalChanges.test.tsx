import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useState } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { GitLabCommandError } from '../../types/gitlab'

const mocks = vi.hoisted(() => ({
  findLocalRepository: vi.fn(),
  findOwnLocalRepositories: vi.fn(),
  getLocalChanges: vi.fn(),
  getLocalFile: vi.fn(),
  getLocalRepository: vi.fn(),
  getLocalScanFolders: vi.fn(),
  getLocalStatus: vi.fn(),
  linkLocalRepository: vi.fn(),
  pickLocalRepositoryFolder: vi.fn(),
  setLocalScanFolders: vi.fn(),
  unlinkLocalRepository: vi.fn(),
}))
vi.mock('../../lib/localRepository', async () => ({ ...await vi.importActual<typeof import('../../lib/localRepository')>('../../lib/localRepository'), ...mocks }))

import { summarizeLocalStatus, type LocalStatus } from '../../lib/localRepository'
import { scopedKey } from '../shared/preferences'
import { ConnectionContext, type ConnectionContextValue } from '../connections/connectionContext'
import { LocalChanges, LocalStatusBadge } from './LocalChanges'
import { localChangesQuery, prefetchLocalChanges } from './localChangesQuery'

const changes = { aheadCount: 0, behindCount: 0, branch: 'feature', comparedSha: 'a'.repeat(40), containsMrHead: true, diffs: [{ collapsed: false, deletedFile: false, diff: '@@ -1 +1,2 @@\n one\n+two\n', newFile: false, newPath: 'a.txt', oldPath: 'a.txt', renamedFile: false, tooLarge: false }], localHead: 'b'.repeat(40), rebase: null, repositoryPath: 'C:/repos/app', truncated: false, untrackedCount: 0, untrackedIncluded: 0, untrackedMore: false, updatedAt: null }

function renderLocal(projectPath: string | null = 'group/app') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(<QueryClientProvider client={client}><LocalChanges headSha={'a'.repeat(40)} onSelectFile={vi.fn()} projectId="7" projectPath={projectPath} selectedFile={null} sessionId="s1" sourceBranch="feature" userId="u1" /></QueryClientProvider>)
}

describe('LocalChanges', () => {
  beforeEach(() => {
    Object.values(mocks).forEach((mock) => mock.mockReset())
    mocks.getLocalFile.mockResolvedValue({ content: 'one\ntwo\n' })
    mocks.findLocalRepository.mockResolvedValue({ declined: false, repository: null })
    mocks.getLocalScanFolders.mockResolvedValue([])
  })

  it('shares an in-flight prefetch with the view and ignores unlinked repositories', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const target = { sessionId: 's1', projectId: '7', headSha: 'a'.repeat(40), sourceBranch: 'feature' }
    prefetchLocalChanges(client, target)
    expect(mocks.getLocalChanges).not.toHaveBeenCalled()
    client.setQueryData(['localRepository', 's1', '7'], { path: 'C:/repos/app', projectPath: 'group/app' })
    let finish!: (value: typeof changes) => void
    mocks.getLocalChanges.mockImplementation(() => new Promise(resolve => { finish = resolve }))
    prefetchLocalChanges(client, target)
    prefetchLocalChanges(client, target)
    expect(mocks.getLocalChanges).toHaveBeenCalledTimes(1)
    const view = render(<QueryClientProvider client={client}><LocalChanges headSha={target.headSha} onSelectFile={vi.fn()} projectId="7" projectPath="group/app" selectedFile={null} sessionId="s1" sourceBranch="feature" userId="u1" /></QueryClientProvider>)
    expect(mocks.getLocalChanges).toHaveBeenCalledTimes(1)
    await act(async () => { finish(changes) })
    expect(await screen.findByText('two')).toBeInTheDocument()
    expect(client.getQueryData(localChangesQuery(target, 'C:/repos/app').queryKey)).toEqual(changes)
    view.unmount()
    client.clear()
  })

  it('shows confirmed paths from a prefetch, selects a file and retains it when the diff arrives', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const target = { sessionId: 's1', projectId: '7', headSha: 'a'.repeat(40), sourceBranch: 'feature' }
    client.setQueryData(['localRepository', 's1', '7'], { path: 'C:/repos/app', projectPath: 'group/app' })
    let publish!: (paths: string[]) => void
    let finish!: (value: typeof changes) => void
    mocks.getLocalChanges.mockImplementation((_session, _project, _head, _branch, _from, _scope, _force, onPreview) => {
      publish = onPreview
      return new Promise(resolve => { finish = resolve })
    })
    prefetchLocalChanges(client, target)
    publish(['a.txt', 'src/b.txt'])
    function View() {
      const [selected, select] = useState<string | null>(null)
      return <LocalChanges headSha={target.headSha} onSelectFile={select} projectId="7" projectPath="group/app" selectedFile={selected} sessionId="s1" sourceBranch="feature" userId="u1" />
    }
    render(<QueryClientProvider client={client}><View /></QueryClientProvider>)
    expect(await screen.findByText(/確認できたファイルを表示中/u)).toBeInTheDocument()
    const button = screen.getByRole('button', { name: 'src/b.txt' })
    button.focus()
    fireEvent.click(button)
    expect(button).toHaveAttribute('aria-current', 'true')
    expect(screen.getByText('src/b.txt')).toBeInTheDocument()
    await act(async () => { finish({ ...changes, diffs: [...changes.diffs, { ...changes.diffs[0], newPath: 'src/b.txt', oldPath: 'src/b.txt' }] }) })
    await waitFor(() => expect(screen.queryByText(/確認できたファイルを表示中/u)).not.toBeInTheDocument())
    expect(screen.getByRole('button', { name: /src\/b\.txt/u })).toHaveAttribute('aria-current', 'true')
    client.clear()
  })

  it('keeps previews scoped to the request and removes them on failure', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const target = { sessionId: 's1', projectId: '7', headSha: 'a'.repeat(40), sourceBranch: 'feature' }
    client.setQueryData(['localRepository', 's1', '7'], { path: 'C:/repos/app', projectPath: 'group/app' })
    let publish!: (paths: string[]) => void
    let reject!: (reason: Error) => void
    mocks.getLocalChanges.mockImplementation((_session, _project, _head, _branch, _from, _scope, _force, onPreview) => {
      publish = onPreview
      return new Promise((_, fail) => { reject = fail })
    })
    prefetchLocalChanges(client, target)
    const view = render(<QueryClientProvider client={client}><LocalChanges headSha={target.headSha} onSelectFile={vi.fn()} projectId="7" projectPath="group/app" selectedFile={null} sessionId="s1" sourceBranch="feature" userId="u1" /></QueryClientProvider>)
    await act(async () => { publish(['private.txt']) })
    expect(await screen.findByRole('button', { name: 'private.txt' })).toBeInTheDocument()
    view.rerender(<QueryClientProvider client={client}><LocalChanges headSha={target.headSha} onSelectFile={vi.fn()} projectId="7" projectPath="group/app" selectedFile={null} sessionId="s2" sourceBranch="feature" userId="u2" /></QueryClientProvider>)
    expect(screen.queryByRole('button', { name: 'private.txt' })).not.toBeInTheDocument()
    await act(async () => { reject(new Error('failed')) })
    expect(client.getQueryData([...localChangesQuery(target, 'C:/repos/app').queryKey, 'preview'])).toBeUndefined()
    client.clear()
  })

  it('links a folder through the native check and then reads its changes', async () => {
    mocks.getLocalRepository.mockResolvedValue(null)
    mocks.linkLocalRepository.mockResolvedValue({ path: 'C:/repos/app', projectPath: 'group/app' })
    mocks.getLocalChanges.mockResolvedValue(changes)
    renderLocal()

    const field = await screen.findByRole('textbox', { name: 'ローカルリポジトリのフォルダ' })
    expect(screen.getByRole('button', { name: '紐付ける' })).toBeDisabled()
    fireEvent.change(field, { target: { value: '"C:\\repos\\app"' } })
    fireEvent.click(screen.getByRole('button', { name: '紐付ける' }))

    expect(await screen.findByText('two')).toBeInTheDocument()
    expect(mocks.linkLocalRepository).toHaveBeenCalledWith('s1', '7', 'group/app', '"C:\\repos\\app"')
    expect(mocks.getLocalChanges).toHaveBeenCalledWith('s1', '7', 'a'.repeat(40), 'feature', undefined, 'all', false, expect.any(Function))
    expect(screen.getByText('C:/repos/app')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /行目にコメント/u })).not.toBeInTheDocument()
  })

  it('shows why a folder cannot be linked and keeps the typed path', async () => {
    mocks.getLocalRepository.mockResolvedValue(null)
    mocks.linkLocalRepository.mockRejectedValue(new GitLabCommandError({ code: 'INVALID_INPUT', message: 'このフォルダのgitリモートは group/app を指していません。' }))
    renderLocal()

    fireEvent.change(await screen.findByRole('textbox', { name: 'ローカルリポジトリのフォルダ' }), { target: { value: 'C:\\other' } })
    fireEvent.click(screen.getByRole('button', { name: '紐付ける' }))

    expect(await screen.findByText('このフォルダのgitリモートは group/app を指していません。')).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'ローカルリポジトリのフォルダ' })).toHaveValue('C:\\other')
    expect(mocks.getLocalChanges).not.toHaveBeenCalled()
  })

  it('shows when the local work was last changed', async () => {
    const updatedAt = Date.parse('2026-01-02T03:04:05Z')
    mocks.getLocalRepository.mockResolvedValue({ path: 'C:/repos/app', projectPath: 'group/app' })
    mocks.getLocalChanges.mockResolvedValue({ ...changes, updatedAt })
    renderLocal()

    const time = await screen.findByText(/^最終更新 /u)
    expect(time).toHaveAttribute('datetime', new Date(updatedAt).toISOString())
  })

  it('shows no last-changed time when the read has none', async () => {
    mocks.getLocalRepository.mockResolvedValue({ path: 'C:/repos/app', projectPath: 'group/app' })
    mocks.getLocalChanges.mockResolvedValue(changes)
    renderLocal()

    expect(await screen.findByText('two')).toBeInTheDocument()
    expect(screen.queryByText(/^最終更新 /u)).not.toBeInTheDocument()
  })

  it('cannot link without the project path from GitLab', async () => {
    mocks.getLocalRepository.mockResolvedValue(null)
    renderLocal(null)
    expect(await screen.findByText(/プロジェクトのパスを返さなかった/u)).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'ローカルリポジトリのフォルダ' })).toBeDisabled()
  })

  it('says when the clone does not contain the MR head, and when nothing differs', async () => {
    mocks.getLocalRepository.mockResolvedValue({ path: 'C:/repos/app', projectPath: 'group/app' })
    mocks.getLocalChanges.mockResolvedValue({ ...changes, branch: null, containsMrHead: false, diffs: [], untrackedCount: 3, untrackedMore: true })
    renderLocal()

    expect(await screen.findByText(/ローカルのHEADはMRの最新コミット aaaaaaaa を含んでいません/u)).toBeInTheDocument()
    expect(screen.getByText('MRの最新コミットとローカルの作業ツリーに差分はありません。')).toBeInTheDocument()
    expect(screen.getByText(/未追跡のファイルのうち3件以上は/u)).toBeInTheDocument()
    expect(screen.getByText('（detached HEAD）')).toBeInTheDocument()
  })

  it('shows a missing MR head as an error and reads again on request', async () => {
    mocks.getLocalRepository.mockResolvedValue({ path: 'C:/repos/app', projectPath: 'group/app' })
    mocks.getLocalChanges.mockRejectedValueOnce(new GitLabCommandError({ code: 'NOT_FOUND', message: 'MRの最新コミット aaaaaaaa がローカルにありません。git fetchしてから再読み込みしてください。' })).mockResolvedValue(changes)
    renderLocal()

    expect(await screen.findByText(/git fetchしてから再読み込みしてください/u)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'ローカルの変更を読み直す' }))
    expect(await screen.findByText('two')).toBeInTheDocument()
    expect(mocks.getLocalChanges).toHaveBeenLastCalledWith('s1', '7', 'a'.repeat(40), 'feature', undefined, 'all', true, expect.any(Function))
    expect(screen.queryByText(/git fetchしてから/u)).not.toBeInTheDocument()
    fireEvent.focus(window)
    await waitFor(() => expect(mocks.getLocalChanges).toHaveBeenLastCalledWith('s1', '7', 'a'.repeat(40), 'feature', undefined, 'all', false))
  })

  it('warns when the clone is on another branch that contains the MR head', async () => {
    mocks.getLocalRepository.mockResolvedValue({ path: 'C:/repos/app', projectPath: 'group/app' })
    mocks.getLocalChanges.mockResolvedValue({ ...changes, aheadCount: 2, branch: 'stacked' })
    renderLocal()

    expect(await screen.findByText('ローカルではMRのソースブランチ feature ではなく stacked をcheckoutしています。ここの差分には、このMR以外の変更が含まれることがあります。')).toBeInTheDocument()
    // Its commits are not counted as the MR's unpushed work.
    expect(screen.queryByText(/未push/u)).not.toBeInTheDocument()
  })

  it('names the git worktree read instead of the linked folder', async () => {
    mocks.getLocalRepository.mockResolvedValue({ path: 'C:/repos/app', projectPath: 'group/app' })
    mocks.getLocalChanges.mockResolvedValue({ ...changes, repositoryPath: 'C:/repos/app-feature' })
    renderLocal()

    expect(await screen.findByText('C:/repos/app-feature')).toBeInTheDocument()
    expect(screen.queryByText('C:/repos/app')).not.toBeInTheDocument()
  })

  it('links the folder chosen in the system picker', async () => {
    mocks.getLocalRepository.mockResolvedValue(null)
    mocks.pickLocalRepositoryFolder.mockResolvedValue('C:\\repos\\app')
    mocks.linkLocalRepository.mockResolvedValue({ path: 'C:/repos/app', projectPath: 'group/app' })
    mocks.getLocalChanges.mockResolvedValue(changes)
    renderLocal()

    fireEvent.click(await screen.findByRole('button', { name: 'フォルダを選択…' }))

    expect(await screen.findByText('two')).toBeInTheDocument()
    expect(mocks.linkLocalRepository).toHaveBeenCalledWith('s1', '7', 'group/app', 'C:\\repos\\app')
  })

  it('links nothing when the picker is cancelled', async () => {
    mocks.getLocalRepository.mockResolvedValue(null)
    mocks.pickLocalRepositoryFolder.mockResolvedValue(null)
    renderLocal()

    fireEvent.click(await screen.findByRole('button', { name: 'フォルダを選択…' }))
    await waitFor(() => expect(mocks.pickLocalRepositoryFolder).toHaveBeenCalled())
    expect(mocks.linkLocalRepository).not.toHaveBeenCalled()
    expect(screen.getByRole('textbox', { name: 'ローカルリポジトリのフォルダ' })).toHaveValue('')
  })

  it('includes untracked files as new files and shows the whole file from the working tree', async () => {
    mocks.getLocalRepository.mockResolvedValue({ path: 'C:/repos/app', projectPath: 'group/app' })
    mocks.getLocalChanges.mockResolvedValue({ ...changes, diffs: [{ ...changes.diffs[0], diff: '@@ -0,0 +1 @@\n+memo\n', newFile: true, newPath: 'memo.txt', oldPath: 'memo.txt', untracked: true }], untrackedCount: 1, untrackedIncluded: 1 })
    mocks.getLocalFile.mockResolvedValue({ content: 'memo\nsecond line of the file\n' })
    renderLocal()

    expect(await screen.findByText(/未追跡1件を含む/u)).toBeInTheDocument()
    // The file list marks it as untracked, not as a committed new file.
    expect(document.querySelector('[data-kind="U"]')).toBeInTheDocument()
    expect(screen.queryByText('A')).not.toBeInTheDocument()
    expect(screen.queryByText(/上限を超えたため/u)).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'ファイル全体' }))

    expect(await screen.findByText('second line of the file')).toBeInTheDocument()
    expect(mocks.getLocalFile).toHaveBeenCalledWith('s1', '7', 'memo.txt', 'feature', undefined)
  })

  it('keeps the whole-file view when another file is selected', async () => {
    mocks.getLocalRepository.mockResolvedValue({ path: 'C:/repos/app', projectPath: 'group/app' })
    mocks.getLocalChanges.mockResolvedValue({ ...changes, diffs: [changes.diffs[0], { ...changes.diffs[0], newPath: 'b.txt', oldPath: 'b.txt' }] })
    mocks.getLocalFile.mockImplementation((_session: string, _project: string, path: string) => Promise.resolve({ content: `one\nbody of ${path}\n` }))
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const view = (selectedFile: string) => <QueryClientProvider client={client}><LocalChanges headSha={'a'.repeat(40)} onSelectFile={vi.fn()} projectId="7" projectPath="group/app" selectedFile={selectedFile} sessionId="s1" sourceBranch="feature" userId="u1" /></QueryClientProvider>
    const { rerender } = render(view('a.txt'))
    fireEvent.click(await screen.findByRole('button', { name: 'ファイル全体' }))
    expect(await screen.findByText('body of a.txt')).toBeInTheDocument()

    rerender(view('b.txt'))
    expect(await screen.findByText('body of b.txt')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'ファイル全体' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('keeps showing the whole file while it is read again with the changes', async () => {
    mocks.getLocalRepository.mockResolvedValue({ path: 'C:/repos/app', projectPath: 'group/app' })
    mocks.getLocalChanges.mockResolvedValue(changes)
    mocks.getLocalFile.mockResolvedValue({ content: 'one\nfirst body\n' })
    renderLocal()
    fireEvent.click(await screen.findByRole('button', { name: 'ファイル全体' }))
    expect(await screen.findByText('first body')).toBeInTheDocument()

    let finish: (value: { content: string }) => void = () => undefined
    mocks.getLocalFile.mockReturnValue(new Promise((resolve) => { finish = resolve }))
    fireEvent.focus(window)
    await waitFor(() => expect(mocks.getLocalFile).toHaveBeenCalledTimes(2))
    expect(screen.getByText('first body')).toBeInTheDocument()
    expect(screen.queryByText('ファイル全体を読み込み中…')).not.toBeInTheDocument()

    finish({ content: 'one\nsecond body\n' })
    expect(await screen.findByText('second body')).toBeInTheDocument()
    expect(mocks.getLocalFile).toHaveBeenCalledTimes(2)
  })

  it('says when the whole file cannot be read', async () => {
    mocks.getLocalRepository.mockResolvedValue({ path: 'C:/repos/app', projectPath: 'group/app' })
    mocks.getLocalChanges.mockResolvedValue(changes)
    mocks.getLocalFile.mockRejectedValue(new GitLabCommandError({ code: 'TOO_LARGE', message: '1MiBを超えるファイルは表示できません。' }))
    renderLocal()

    fireEvent.click(await screen.findByRole('button', { name: 'ファイル全体' }))
    expect(await screen.findByText('ファイル全体を読めませんでした: 1MiBを超えるファイルは表示できません。')).toBeInTheDocument()
  })

  it('reads once more when the window regains focus during a read', async () => {
    mocks.getLocalRepository.mockResolvedValue({ path: 'C:/repos/app', projectPath: 'group/app' })
    let finish!: (value: typeof changes) => void
    mocks.getLocalChanges.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve })).mockResolvedValue({ ...changes, diffs: [{ ...changes.diffs[0], diff: '@@ -1 +1,2 @@\n one\n+edited meanwhile\n' }] })
    renderLocal()
    await waitFor(() => expect(mocks.getLocalChanges).toHaveBeenCalledTimes(1))
    fireEvent.focus(window)
    fireEvent.focus(window)
    expect(mocks.getLocalChanges).toHaveBeenCalledTimes(1)
    await act(async () => { finish(changes) })
    expect(await screen.findByText('edited meanwhile')).toBeInTheDocument()
    expect(mocks.getLocalChanges).toHaveBeenCalledTimes(2)
  })

  it('says that the histories diverged after an amend, with both counts', async () => {
    mocks.getLocalRepository.mockResolvedValue({ path: 'C:/repos/app', projectPath: 'group/app' })
    mocks.getLocalChanges.mockResolvedValue({ ...changes, aheadCount: 2, behindCount: 1, containsMrHead: false })
    renderLocal()

    expect(await screen.findByText(/^ローカルとMRの履歴が分かれています（ローカルだけに2コミット、MRだけに1コミット）/u)).toBeInTheDocument()
    expect(screen.queryByText(/を含んでいません/u)).not.toBeInTheDocument()
  })

  it('names a rebase under way and marks the files in conflict', async () => {
    mocks.getLocalRepository.mockResolvedValue({ path: 'C:/repos/app', projectPath: 'group/app' })
    mocks.getLocalChanges.mockResolvedValue({ ...changes, aheadCount: 2, behindCount: 1, containsMrHead: false, diffs: [{ ...changes.diffs[0], conflicted: true }, { ...changes.diffs[0], newPath: 'b.txt', oldPath: 'b.txt' }], rebase: { step: 1, total: 4 } })
    renderLocal()

    expect(await screen.findByText(/^rebaseの途中です（1\/4）/u)).toBeInTheDocument()
    expect(screen.queryByText(/履歴が分かれています/u)).not.toBeInTheDocument()
    expect(screen.getByText('コンフリクトが解決されていないファイルが1件あります。')).toBeInTheDocument()
    expect(screen.getByText('このファイルには、解決されていないコンフリクトがあります。')).toBeInTheDocument()
    expect(document.querySelectorAll('[data-kind="!"]')).toHaveLength(1)
    // The mark is also in the row's name.
    expect(screen.getByRole('button', { name: /^a\.txt.*コンフリクト/u })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^b\.txt.*コンフリクト/u })).not.toBeInTheDocument()
  })

  it.each([
    ['binary', 'バイナリファイルのため、差分を行では表示できません。'],
    ['mode', 'ファイルのモード（実行権限など）だけが変わりました。内容は同じです。'],
    ['empty', 'ファイルが空のため、表示する行がありません。'],
    ['moved', '名前か場所だけが変わりました。内容は同じです。'],
    ['encoding', '文字コードだけが変わりました。文字は同じです。'],
  ])('says why a file has no lines: %s', async (note, text) => {
    mocks.getLocalRepository.mockResolvedValue({ path: 'C:/repos/app', projectPath: 'group/app' })
    mocks.getLocalChanges.mockResolvedValue({ ...changes, diffs: [{ ...changes.diffs[0], diff: '', note }] })
    renderLocal()

    expect(await screen.findByText(text)).toBeInTheDocument()
    expect(screen.queryByText('表示できる差分がありません。')).not.toBeInTheDocument()
  })

  it.each(['docs/moved.md', 'docs/moved.html'])('says why a file that opens rendered has no lines: %s', async (path) => {
    mocks.getLocalRepository.mockResolvedValue({ path: 'C:/repos/app', projectPath: 'group/app' })
    mocks.getLocalFile.mockResolvedValue({ content: '# Title\n' })
    mocks.getLocalChanges.mockResolvedValue({ ...changes, diffs: [{ ...changes.diffs[0], diff: '', newPath: path, note: 'moved', oldPath: 'old.md', renamedFile: true }] })
    renderLocal()

    expect(await screen.findByText('名前か場所だけが変わりました。内容は同じです。')).toBeInTheDocument()
  })

  it('says beside the lines that only their endings changed', async () => {
    mocks.getLocalRepository.mockResolvedValue({ path: 'C:/repos/app', projectPath: 'group/app' })
    mocks.getLocalChanges.mockResolvedValue({ ...changes, diffs: [{ ...changes.diffs[0], diff: '@@ -1 +1 @@\n-one\n+one\r\n', note: 'lineEndings' }] })
    renderLocal()

    expect(await screen.findByText('改行コードだけが変わりました。行の文字は同じです。')).toBeInTheDocument()
    expect(screen.getAllByText('one')).toHaveLength(2)
  })

  it('shows the whole file of one local commit as that commit has it', async () => {
    const commit = 'c'.repeat(40)
    mocks.getLocalRepository.mockResolvedValue({ path: 'C:/repos/app', projectPath: 'group/app' })
    mocks.getLocalChanges.mockResolvedValue({ ...changes, localCommits: [{ committedAt: 0, sha: commit, title: 'one commit' }] })
    mocks.getLocalFile.mockResolvedValue({ content: 'one\ntwo\nthree, in the commit\n' })
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const view = (scope: { commit: string } | 'all') => <QueryClientProvider client={client}><LocalChanges headSha={'a'.repeat(40)} onSelectFile={vi.fn()} projectId="7" projectPath="group/app" scope={scope} selectedFile={null} sessionId="s1" sourceBranch="feature" userId="u1" /></QueryClientProvider>
    render(view({ commit }))
    fireEvent.click(await screen.findByRole('button', { name: 'ファイル全体' }))

    expect(await screen.findByText('three, in the commit')).toBeInTheDocument()
    expect(mocks.getLocalFile).toHaveBeenCalledWith('s1', '7', 'a.txt', 'feature', commit)
  })

  it('says that a file is deleted in the commit, not in the working tree', async () => {
    mocks.getLocalRepository.mockResolvedValue({ path: 'C:/repos/app', projectPath: 'group/app' })
    mocks.getLocalChanges.mockResolvedValue({ ...changes, diffs: [{ ...changes.diffs[0], deletedFile: true, diff: '@@ -1 +0,0 @@\n-one\n' }] })
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(<QueryClientProvider client={client}><LocalChanges headSha={'a'.repeat(40)} onSelectFile={vi.fn()} projectId="7" projectPath="group/app" scope={{ commit: 'c'.repeat(40) }} selectedFile={null} sessionId="s1" sourceBranch="feature" userId="u1" view="file" /></QueryClientProvider>)

    expect(await screen.findByText('このファイルはこのコミットで削除されています。')).toBeInTheDocument()
    expect(mocks.getLocalFile).not.toHaveBeenCalled()
  })

  it('unlinks the folder and returns to the link form with focus in the folder field', async () => {
    mocks.getLocalRepository.mockResolvedValue({ path: 'C:/repos/app', projectPath: 'group/app' })
    mocks.getLocalChanges.mockResolvedValue(changes)
    mocks.unlinkLocalRepository.mockResolvedValue(undefined)
    renderLocal()

    await screen.findByText('two')
    fireEvent.click(await screen.findByRole('button', { name: '紐付けを解除' }))
    await waitFor(() => expect(mocks.unlinkLocalRepository).toHaveBeenCalledWith('s1', '7'))
    expect(await screen.findByRole('textbox', { name: 'ローカルリポジトリのフォルダ' })).toHaveFocus()
  })

  it('moves focus to the refresh button once a folder is linked', async () => {
    mocks.getLocalRepository.mockResolvedValue(null)
    mocks.linkLocalRepository.mockResolvedValue({ path: 'C:/repos/app', projectPath: 'group/app' })
    mocks.getLocalChanges.mockResolvedValue(changes)
    renderLocal()

    fireEvent.change(await screen.findByRole('textbox', { name: 'ローカルリポジトリのフォルダ' }), { target: { value: 'C:\\repos\\app' } })
    fireEvent.click(screen.getByRole('button', { name: '紐付ける' }))

    await waitFor(() => expect(screen.getByRole('button', { name: 'ローカルの変更を読み直す' })).toHaveFocus())
  })

  it('shows the last diff at once when the view opens again, while it is read again', async () => {
    mocks.getLocalRepository.mockResolvedValue({ path: 'C:/repos/app', projectPath: 'group/app' })
    mocks.getLocalChanges.mockResolvedValueOnce(changes).mockImplementationOnce(() => new Promise(() => undefined))
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const view = <QueryClientProvider client={client}><LocalChanges headSha={'a'.repeat(40)} onSelectFile={vi.fn()} projectId="7" projectPath="group/app" selectedFile={null} sessionId="s1" sourceBranch="feature" userId="u1" /></QueryClientProvider>
    const first = render(view)
    expect(await screen.findByText('two')).toBeInTheDocument()
    first.unmount()
    // The view is closed for a moment, long enough for a discarded result to go.
    await act(() => new Promise((resolve) => { setTimeout(resolve, 20) }))

    render(view)
    expect(screen.getByText('two')).toBeInTheDocument()
    expect(await screen.findByText('読み直し中…')).toBeInTheDocument()
    expect(mocks.getLocalChanges).toHaveBeenCalledTimes(2)
    expect(screen.queryByText('ローカルの変更を読み込み中…')).not.toBeInTheDocument()
  })

  it('keeps the last diff when reading again fails, and says so', async () => {
    mocks.getLocalRepository.mockResolvedValue({ path: 'C:/repos/app', projectPath: 'group/app' })
    let rejectRead: (error: unknown) => void = () => undefined
    mocks.getLocalChanges.mockResolvedValueOnce(changes).mockImplementationOnce(() => new Promise((_, reject) => { rejectRead = reject }))
    renderLocal()

    expect(await screen.findByText('two')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'ローカルの変更を読み直す' }))
    expect(await screen.findByText('読み直し中…')).toBeInTheDocument()
    expect(screen.getByText('two')).toBeInTheDocument()

    rejectRead(new GitLabCommandError({ code: 'TIMEOUT', message: 'ローカルリポジトリの読み取りがタイムアウトしました。' }))
    expect(await screen.findByText('前回読み取った差分を表示中です。読み直しに失敗しました: ローカルリポジトリの読み取りがタイムアウトしました。')).toBeInTheDocument()
    expect(screen.getByText('two')).toBeInTheDocument()
    expect(screen.queryByText(/^ローカルの変更を読めませんでした/u)).not.toBeInTheDocument()
  })
})

describe('files viewed in local changes', () => {
  const account = { instanceUrl: 'https://gitlab.example.com', userId: 'u1' }
  const connection = { session: { id: 's1', instanceUrl: account.instanceUrl } } as unknown as ConnectionContextValue
  const file = { ...changes.diffs[0], newPath: 'b.txt', oldPath: 'b.txt' }
  const open = (scope: 'all' | 'uncommitted' = 'all') => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    return render(<ConnectionContext.Provider value={connection}><QueryClientProvider client={client}><LocalChanges headSha={'a'.repeat(40)} onSelectFile={vi.fn()} projectId="7" projectPath="group/app" scope={scope} selectedFile="a.txt" sessionId="s1" sourceBranch="feature" userId="u1" /></QueryClientProvider></ConnectionContext.Provider>)
  }
  const marked = () => screen.findByRole('button', { name: '確認済み' })
  const unmarked = () => screen.findByRole('button', { name: '確認済みにする' })

  beforeEach(() => {
    localStorage.clear()
    Object.values(mocks).forEach((mock) => mock.mockReset())
    mocks.getLocalRepository.mockResolvedValue({ path: 'C:/repos/app', projectPath: 'group/app' })
    mocks.getLocalFile.mockResolvedValue({ content: 'one\ntwo\n' })
    mocks.getLocalChanges.mockResolvedValue({ ...changes, diffs: [changes.diffs[0], file] })
  })

  it('keeps the marks for each work tree and part of the work, apart from those of the MR', async () => {
    const first = open()
    fireEvent.click(await unmarked())
    expect(await marked()).toBeInTheDocument()
    expect(localStorage.getItem(scopedKey(account, 'reviewed-files'))).toBeNull()
    first.unmount()

    const again = open()
    expect(await marked()).toBeInTheDocument()
    again.unmount()

    const uncommitted = open('uncommitted')
    expect(await unmarked()).toBeInTheDocument()
    uncommitted.unmount()

    mocks.getLocalChanges.mockResolvedValue({ ...changes, repositoryPath: 'C:/repos/app-feature' })
    open()
    expect(await unmarked()).toBeInTheDocument()
  })

  it('takes a mark back when the file changes, also one without lines', async () => {
    const binary = { ...changes.diffs[0], contentId: '1..2', diff: '', note: 'binary' }
    mocks.getLocalChanges.mockResolvedValue({ ...changes, diffs: [binary, file] })
    const first = open()
    fireEvent.click(await unmarked())
    expect(await marked()).toBeInTheDocument()
    first.unmount()

    mocks.getLocalChanges.mockResolvedValue({ ...changes, diffs: [{ ...binary, contentId: '1..3' }, file] })
    open()
    expect(await unmarked()).toBeInTheDocument()
  })
})

describe('local changes found without opening the view', () => {
  const status: LocalStatus = { aheadCount: 0, behindCount: 0, branch: 'feature', changedCount: 0, conflictCount: 0, containsMrHead: true, countMore: false, localHead: 'b'.repeat(40), mrHeadPresent: true, rebase: null, untrackedCount: 0 }

  beforeEach(() => {
    Object.values(mocks).forEach((mock) => mock.mockReset())
    mocks.findLocalRepository.mockResolvedValue({ declined: false, repository: null })
    mocks.getLocalScanFolders.mockResolvedValue([])
  })

  function renderBadge() {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(<QueryClientProvider client={client}><button type="button">ローカルの変更<LocalStatusBadge headSha={'a'.repeat(40)} projectId="7" projectPath="group/app" sessionId="s1" sourceBranch="feature" /></button></QueryClientProvider>)
  }

  it('names unpushed work, and what keeps the clone from matching the MR', () => {
    expect(summarizeLocalStatus({ ...status, aheadCount: 2, changedCount: 1, untrackedCount: 2 }, 'feature')).toEqual({ label: '未コミット3 · 未push2', tone: 'changes' })
    expect(summarizeLocalStatus({ ...status, changedCount: 300, countMore: true }, 'feature').label).toBe('未コミット300+')
    expect(summarizeLocalStatus(status, 'feature')).toEqual({ label: '変更なし', tone: 'quiet' })
    // Work on another branch is not this MR's.
    expect(summarizeLocalStatus({ ...status, branch: 'main', changedCount: 4, containsMrHead: false }, 'feature')).toEqual({ label: '別ブランチ', tone: 'quiet' })
    expect(summarizeLocalStatus({ ...status, aheadCount: null, changedCount: 1, containsMrHead: false, mrHeadPresent: false }, 'feature')).toEqual({ label: '未コミット1 · 未fetch', tone: 'changes' })
    expect(summarizeLocalStatus({ ...status, behindCount: 3, containsMrHead: false }, 'feature')).toEqual({ label: '要pull', tone: 'warning' })
    // After an amend or a rebase both sides have commits of their own, which a pull would only mix.
    expect(summarizeLocalStatus({ ...status, aheadCount: 2, behindCount: 1, containsMrHead: false }, 'feature')).toEqual({ label: '分岐（ローカル2・MR1）', tone: 'warning' })
    // A rebase under way leaves the MR head out until it ends, so nothing is said to be pulled.
    expect(summarizeLocalStatus({ ...status, aheadCount: 2, behindCount: 1, changedCount: 3, conflictCount: 2, containsMrHead: false, rebase: { step: 1, total: 4 } }, 'feature')).toEqual({ label: 'コンフリクト2 · rebase中 · 未コミット3', tone: 'warning' })
    // A branch made from the MR head contains it too, but its commits and edits are not this MR's.
    expect(summarizeLocalStatus({ ...status, aheadCount: 2, branch: 'stacked', changedCount: 1 }, 'feature')).toEqual({ label: '別ブランチ', tone: 'quiet' })
    // A detached HEAD on the MR head, as after checking out its commit, is still read as the MR's.
    expect(summarizeLocalStatus({ ...status, branch: null, changedCount: 1 }, 'feature')).toEqual({ label: '未コミット1', tone: 'changes' })
  })

  it('reads the linked clone at once and again when the window regains focus', async () => {
    mocks.getLocalRepository.mockResolvedValue({ path: 'C:/repos/app', projectPath: 'group/app' })
    mocks.getLocalStatus.mockResolvedValueOnce({ ...status, changedCount: 1 }).mockResolvedValueOnce({ ...status, aheadCount: 1, changedCount: 2 })
    renderBadge()

    expect(await screen.findByRole('button', { name: 'ローカルの変更未コミット1' })).toBeInTheDocument()
    expect(mocks.getLocalStatus).toHaveBeenCalledWith('s1', '7', 'a'.repeat(40), 'feature')
    fireEvent.focus(window)
    expect(await screen.findByRole('button', { name: 'ローカルの変更未コミット2 · 未push1' })).toBeInTheDocument()
    expect(mocks.findLocalRepository).not.toHaveBeenCalled()
  })

  it('reads once more when the window regains focus during a read', async () => {
    mocks.getLocalRepository.mockResolvedValue({ path: 'C:/repos/app', projectPath: 'group/app' })
    let finish!: (value: LocalStatus) => void
    mocks.getLocalStatus.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve })).mockResolvedValue({ ...status, changedCount: 2 })
    renderBadge()
    await waitFor(() => expect(mocks.getLocalStatus).toHaveBeenCalledTimes(1))
    fireEvent.focus(window)
    fireEvent.focus(window)
    // Another git process would only slow down the one that is running.
    expect(mocks.getLocalStatus).toHaveBeenCalledTimes(1)
    await act(async () => { finish({ ...status, changedCount: 1 }) })
    expect(await screen.findByRole('button', { name: 'ローカルの変更未コミット2' })).toBeInTheDocument()
    expect(mocks.getLocalStatus).toHaveBeenCalledTimes(2)
  })

  it('looks for an unlinked clone below the scan folders and shows nothing when none is found', async () => {
    mocks.getLocalRepository.mockResolvedValue(null)
    renderBadge()

    await waitFor(() => expect(mocks.findLocalRepository).toHaveBeenCalledWith('s1', '7', 'group/app', false))
    expect(screen.getByRole('button', { name: 'ローカルの変更' })).toBeInTheDocument()
    expect(mocks.getLocalStatus).not.toHaveBeenCalled()
  })

  it('says when the clone cannot be read', async () => {
    mocks.getLocalRepository.mockResolvedValue({ path: 'C:/repos/app', projectPath: 'group/app' })
    mocks.getLocalStatus.mockRejectedValue(new GitLabCommandError({ code: 'NOT_FOUND', message: '紐付けたローカルリポジトリのフォルダが見つかりません。' }))
    renderBadge()
    expect(await screen.findByRole('button', { name: 'ローカルの変更読み取れません' })).toBeInTheDocument()
  })

  it('links the clone found after a scan folder is added', async () => {
    mocks.getLocalRepository.mockResolvedValue(null)
    mocks.pickLocalRepositoryFolder.mockResolvedValue('C:\\src')
    mocks.setLocalScanFolders.mockImplementation(async (_session: string, folders: string[]) => folders)
    mocks.getLocalChanges.mockResolvedValue({ ...changes, repositoryPath: 'C:/src/app' })
    renderLocal()

    const section = await screen.findByRole('region', { name: 'cloneを探すフォルダ' })
    mocks.findLocalRepository.mockResolvedValue({ declined: false, repository: { path: 'C:/src/app', projectPath: 'group/app' } })
    await waitFor(() => expect(within(section).getByRole('button', { name: '探すフォルダを追加…' })).toBeEnabled())
    fireEvent.click(within(section).getByRole('button', { name: '探すフォルダを追加…' }))

    expect(await screen.findByText('two')).toBeInTheDocument()
    expect(mocks.setLocalScanFolders).toHaveBeenCalledWith('s1', ['C:\\src'])
    expect(screen.getByText('C:/src/app')).toBeInTheDocument()
    expect(mocks.linkLocalRepository).not.toHaveBeenCalled()
  })

  it('says when the scan folders hold no clone of the project', async () => {
    mocks.getLocalRepository.mockResolvedValue(null)
    mocks.getLocalScanFolders.mockResolvedValue(['C:\\src'])
    renderLocal()

    expect(await screen.findByText('登録したフォルダに group/app のcloneは見つかりませんでした。')).toBeInTheDocument()
    expect(screen.getByText('C:\\src')).toBeInTheDocument()
  })

  it('searches again for the project when asked, even one the user unlinked', async () => {
    mocks.getLocalRepository.mockResolvedValue(null)
    mocks.getLocalScanFolders.mockResolvedValue(['C:\\src'])
    mocks.findLocalRepository.mockResolvedValue({ declined: true, repository: null })
    mocks.getLocalChanges.mockResolvedValue(changes)
    renderLocal()

    expect(await screen.findByText('group/app は紐付けを解除したため自動では紐付けません。「このプロジェクトを探す」で探せます。')).toBeInTheDocument()
    mocks.findLocalRepository.mockResolvedValue({ declined: false, repository: { path: 'C:/src/app', projectPath: 'group/app' } })
    fireEvent.click(screen.getByRole('button', { name: 'このプロジェクトを探す' }))

    expect(await screen.findByText('two')).toBeInTheDocument()
    expect(mocks.findLocalRepository).toHaveBeenLastCalledWith('s1', '7', 'group/app', true)
  })

  it("searches for the projects of the user's own MRs at once and lists what was found", async () => {
    mocks.getLocalRepository.mockResolvedValue(null)
    mocks.getLocalScanFolders.mockResolvedValue(['C:\\src'])
    mocks.findOwnLocalRepositories.mockResolvedValue([
      { error: null, projectId: '8', projectPath: 'group/api', result: { declined: false, repository: { path: 'C:/src/api', projectPath: 'group/api' } } },
      { error: null, projectId: '9', projectPath: 'group/web', result: { declined: false, repository: null } },
      { error: null, projectId: '10', projectPath: 'group/old', result: { declined: true, repository: null } },
    ])
    renderLocal()

    const section = await screen.findByRole('region', { name: 'cloneを探すフォルダ' })
    await waitFor(() => expect(within(section).getByRole('button', { name: '自分のMRのプロジェクトをまとめて探す' })).toBeEnabled())
    fireEvent.click(within(section).getByRole('button', { name: '自分のMRのプロジェクトをまとめて探す' }))

    const results = await screen.findByRole('region', { name: '自分のMRのプロジェクトを探した結果' })
    expect(mocks.findOwnLocalRepositories).toHaveBeenCalledWith('s1', 'u1')
    expect(within(results).getByText('自分が作成者または担当者のオープンなMRの3プロジェクトを探し、1件が紐付いています。')).toBeInTheDocument()
    expect(within(results).getByText('C:/src/api')).toBeInTheDocument()
    expect(within(results).getByText('見つかりませんでした')).toBeInTheDocument()
    expect(within(results).getByText('紐付けを解除したため紐付けていません')).toBeInTheDocument()
  })
})

describe('Markdown in local changes', () => {
  it('opens a Markdown change-only preview first and keeps source and whole-file options', async () => {
    const markdownDiff = { ...changes.diffs[0], oldPath: 'docs/guide.md', newPath: 'docs/guide.md', diff: '@@ -1,1 +1,1 @@\n-# Before\n+# Local heading\n' }
    mocks.getLocalRepository.mockResolvedValue({ path: 'C:/repos/app', projectPath: 'group/app' })
    mocks.getLocalChanges.mockResolvedValue({ ...changes, diffs: [markdownDiff] })
    mocks.getLocalFile.mockResolvedValue({ content: '# Local heading\n\nDocument body' })
    renderLocal()
    const preview = await screen.findByRole('region', { name: 'Markdown差分プレビュー' })
    expect(within(preview).getByRole('heading', { name: 'Local heading' })).toBeInTheDocument()
    expect(within(preview).getByRole('heading', { name: 'Before' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '差分' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.queryByText('Document body')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Markdown差分のソースを表示' }))
    expect(screen.getAllByTestId('diff-line')).toHaveLength(2)
    fireEvent.click(screen.getByRole('button', { name: 'ファイル全体' }))
    expect(screen.getByRole('button', { name: 'ファイル全体' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByText('Document body')).toBeInTheDocument()
  })
})
