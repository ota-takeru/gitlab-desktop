import { fireEvent, render, screen, within } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import { useState } from 'react'

import { MarkdownLinkProvider } from '../../components/MarkdownLinks'
import { ScrollContext } from '../../ui/useScrollElement'
import { FullFileView } from './FullFileView'
import { parseDiff } from './diffParser'
import { BlameCell, BlameProvider } from './BlamePanel'
import { openGitLabUrl } from '../../lib/gitlab'

const { queryMock } = vi.hoisted(() => ({ queryMock: vi.fn() }))
vi.mock('../shared/useGitLabQuery', () => ({ useGitLabQuery: queryMock }))
vi.mock('../../lib/gitlab', () => ({ commitUrl: (projectUrl: string, sha: string) => `${projectUrl}/-/commit/${sha}`, openGitLabUrl: vi.fn() }))

const newSha = 'a'.repeat(40)
const oldSha = 'b'.repeat(40)
const block = (sha: string, lines = ['one', 'two', 'three']) => ({ authorName: 'Alice', commitId: sha, committedAt: '2026-09-01T10:00:00Z', lines, title: 'Introduce a' })

type Query = { kind: string; sha?: string; path?: string; startLine?: number; endLine?: number } | null

beforeEach(() => {
  // One result per query, as React Query keeps it, so a re-render sees the same data.
  const stored = new Map<string, unknown>()
  queryMock.mockReset().mockImplementation((_session: string, query: Query) => {
    const key = JSON.stringify(query)
    if (!stored.has(key)) stored.set(key, answer(query))
    return stored.get(key)
  })
})

function answer(query: Query) {
  // A long file is blamed in full, one window at a time; short ones have three lines.
  if (query?.kind === 'blame' && query.path === 'src/long.ts') return { data: [block(newSha, Array.from({ length: query.endLine! - query.startLine! + 1 }, (_, index) => `line ${query.startLine! + index}`))], error: null, loading: false }
  if (query?.kind === 'blame') return { data: [block(query.sha === oldSha ? oldSha : newSha)], error: null, loading: false }
  if (query?.kind === 'commitMergeRequests') return {
    data: [{ iid: '12', projectId: '7', state: 'merged', title: 'Introduce a', webUrl: 'https://gitlab.example/x/-/merge_requests/12' }],
    error: null, loading: false,
  }
  return { data: null, error: null, loading: false }
}

it('shows attribution beside code only once, and loads the related MRs only after selecting a commit', () => {
  render(<BlameProvider beforeSha={oldSha} newPath="src/test.ts" oldPath="src/test.ts" projectId="7" sessionId="session1" sha={newSha}>
    <BlameCell line={1} side="new" /><code>only code</code>
    <BlameCell line={1} side="old" />
  </BlameProvider>)
  expect(screen.getAllByText('only code')).toHaveLength(1)
  expect(queryMock).toHaveBeenCalledWith('session1', expect.objectContaining({ kind: 'blame', path: 'src/test.ts', sha: newSha, startLine: 1, endLine: 80 }))
  expect(queryMock).toHaveBeenCalledWith('session1', expect.objectContaining({ kind: 'blame', sha: oldSha, startLine: 1, endLine: 80 }))
  expect(queryMock.mock.calls.some(([, query]) => query?.kind === 'commitMergeRequests')).toBe(false)

  fireEvent.click(screen.getByRole('button', { name: /1行のBlame: aaaaaaaa/ }))
  expect(screen.getByRole('dialog', { name: 'Blameのコミット詳細' })).toBeInTheDocument()
  expect(queryMock).toHaveBeenCalledWith('session1', { kind: 'commitMergeRequests', projectId: '7', sha: newSha })
  expect(screen.getByRole('button', { name: /!12 Introduce a/ })).toBeInTheDocument()
})

it('never attributes removed code to the new revision when its old SHA is unknown', () => {
  render(<BlameProvider newPath="new.ts" oldPath="old.ts" projectId="7" sessionId="session1" sha={newSha}>
    <BlameCell line={17} side="old" />
  </BlameProvider>)
  expect(screen.getByLabelText('このリビジョンの変更前の履歴はありません')).toBeInTheDocument()
  expect(queryMock.mock.calls.some(([, query]) => query?.kind === 'blame')).toBe(false)
})

it('annotates rendered Markdown blocks with Blame and keeps the original text once', () => {
  const body = '# Introduction\n\nA **rich** paragraph.\n\n- First item\n- Second item'
  render(<BlameProvider newPath="docs/guide.md" oldPath="docs/guide.md" projectId="7" sessionId="session1" sha={newSha}>
    <FullFileView blameEnabled content={body} language="markdown" loading={false} path="docs/guide.md" targetLine={3} />
  </BlameProvider>)

  expect(queryMock).toHaveBeenCalledWith('session1', expect.objectContaining({ kind: 'blame', path: 'docs/guide.md', sha: newSha, startLine: 1, endLine: 80 }))
  const preview = screen.getByLabelText('Markdownプレビュー')
  const markers = preview.querySelectorAll('[data-review-blame-line]')
  expect(markers.length).toBeGreaterThanOrEqual(3)
  expect(within(preview).getAllByText('Introduction')).toHaveLength(1)
  expect(within(preview).getByText('rich')).toBeInTheDocument()
  expect(within(preview).getByText('First item')).toBeInTheDocument()
  expect(within(preview).getByRole('button', { name: /1行のBlame:/u })).toBeInTheDocument()
  expect(queryMock.mock.calls.some(([, query]) => query?.kind === 'commitMergeRequests')).toBe(false)

  // Switching to source mode preserves line attribution and does not
  // fetch associated MRs before opening a commit.
  fireEvent.click(screen.getByRole('button', { name: 'Markdownのソースを表示' }))
  const line = screen.getAllByTestId('file-line')[0]
  expect(within(line).getByRole('button', { name: /1行のBlame:/u })).toBeInTheDocument()
  expect(screen.getAllByTestId('file-line')).toHaveLength(6)

  fireEvent.click(within(line).getByRole('button', { name: /1行のBlame:/u }))
  expect(screen.getByRole('dialog', { name: 'Blameのコミット詳細' })).toBeInTheDocument()
  expect(queryMock).toHaveBeenCalledWith('session1', { kind: 'commitMergeRequests', projectId: '7', sha: newSha })
})

it('blames each block of an added part of a Markdown file, and the first line of a removed one', () => {
  const parsed = parseDiff('@@ -1,3 +1,5 @@\n # Guide\n \n-Old text.\n+New text.\n+\n+- added\n', 'docs/guide.md', 'docs/guide.md')
  render(<BlameProvider newPath="docs/guide.md" oldPath="docs/guide.md" projectId="7" sessionId="session1" sha={newSha}>
    <FullFileView blameEnabled content={'# Guide\n\nNew text.\n\n- added\n'} diffLines={parsed.lines} language="markdown" loading={false} path="docs/guide.md" />
  </BlameProvider>)
  const added = screen.getByRole('region', { name: '追加 3〜5行' })
  expect([...added.querySelectorAll<HTMLElement>('[data-review-blame-line]')].map((row) => row.dataset.reviewBlameLine)).toEqual(['3', '5'])
  expect(added.querySelectorAll('[data-blame-cell]')).toHaveLength(2)
  expect(within(added).getByRole('button', { name: /3行のBlame/u })).toBeInTheDocument()
  expect(within(screen.getByRole('region', { name: '削除 3行' })).getByLabelText('このリビジョンの変更前の履歴はありません')).toBeInTheDocument()
})

it('blames every line in the page of a long file, reading only their windows, a few at a time', () => {
  const content = Array.from({ length: 1250 }, (_, index) => `line ${index + 1}`).join('\n')
  const host = document.createElement('div')
  document.body.append(host)
  render(<ScrollContext value={{ current: host }}><BlameProvider newPath="src/long.ts" oldPath="src/long.ts" projectId="7" sessionId="session1" sha={newSha}>
    <FullFileView blameEnabled content={content} language="typescript" loading={false} path="src/long.ts" targetLine={1201} />
  </BlameProvider></ScrollContext>, { container: host })
  // In pieces of 50 lines, the first pieces (lines 1-150) and the last two, around line 1201 (1151-1250), are in the page.
  const row = (line: number) => screen.getAllByTestId('file-line').find((candidate) => candidate.dataset.fileLine === String(line))
  expect(row(1150)).toBeUndefined()
  // No line waits for a click: the windows of the lines in the page are all read, and every line names its commit.
  for (const startLine of [1, 81, 1121, 1201]) {
    expect(queryMock).toHaveBeenCalledWith('session1', expect.objectContaining({ kind: 'blame', path: 'src/long.ts', sha: newSha, startLine, endLine: startLine + 79 }))
  }
  // The lines between are not in the page, so their windows are not read.
  expect(queryMock).not.toHaveBeenCalledWith('session1', expect.objectContaining({ kind: 'blame', startLine: 961 }))
  expect(within(row(1)!).getByRole('button', { name: /1行のBlame: aaaaaaaa/u })).toBeInTheDocument()
  expect(within(row(1151)!).getByRole('button', { name: /1151行のBlame: aaaaaaaa/u })).toBeInTheDocument()
  expect(within(row(1250)!).getByRole('button', { name: /1250行のBlame: aaaaaaaa/u })).toBeInTheDocument()
  host.remove()
})

it('leaves Markdown rendering and source mode free of Blame in standalone code browsing', () => {
  const body = '# Heading\n\nBody'
  render(<FullFileView content={body} language="markdown" loading={false} path="README.md" />)
  expect(screen.queryByLabelText(/行のBlame/u)).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Markdownのソースを表示' }))
  expect(screen.queryByRole('button', { name: /行のBlame/u })).not.toBeInTheDocument()
})

it('keeps full-file source mode mounted while Blame is toggled on and off', () => {
  function Harness() {
    const [enabled, setEnabled] = useState(false)
    return <BlameProvider enabled={enabled} newPath="docs/file.md" oldPath="docs/file.md" projectId="7" sessionId="session1" sha={newSha}>
      <button onClick={() => setEnabled((current) => !current)} type="button">Blame切替</button>
      <FullFileView blameEnabled={enabled} content={'# Heading\n\nBody text'} language="markdown" loading={false} path="docs/file.md" />
    </BlameProvider>
  }
  render(<Harness />)
  fireEvent.click(screen.getByRole('button', { name: 'Markdownのソースを表示' }))
  expect(screen.getAllByTestId('file-line')).toHaveLength(3)
  expect(queryMock.mock.calls.some(([, query]) => query?.kind === 'blame')).toBe(false)

  fireEvent.click(screen.getByRole('button', { name: 'Blame切替' }))
  expect(screen.getByRole('button', { name: 'Markdownをレンダリング' })).toBeInTheDocument()
  expect(screen.getAllByTestId('file-line')).toHaveLength(3)
  expect(screen.getByRole('button', { name: /1行のBlame:/u })).toBeInTheDocument()
  expect(queryMock).toHaveBeenCalledWith('session1', expect.objectContaining({ kind: 'blame', sha: newSha, startLine: 1, endLine: 80 }))

  fireEvent.click(screen.getByRole('button', { name: 'Blame切替' }))
  expect(screen.getAllByTestId('file-line')).toHaveLength(3)
  expect(screen.queryByRole('button', { name: /行のBlame/u })).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Markdownをレンダリング' })).toBeInTheDocument()
})

it('opens the history of the clicked line, of its commit\'s lines, or of the chosen lines, at the revision of their side', () => {
  const onHistory = vi.fn()
  const view = (selectedLines?: { side: 'old' | 'new'; range: { start: number; end: number } }) => <BlameProvider beforeSha={oldSha} newPath="new.ts" oldPath="old.ts" onHistory={onHistory} projectId="7" projectUrl="https://gitlab.example/x" selectedLines={selectedLines} sessionId="session1" sha={newSha}>
    <BlameCell line={2} side="old" />
  </BlameProvider>
  const { rerender } = render(view())
  fireEvent.click(screen.getByRole('button', { name: /2行のBlame: bbbbbbbb/ }))
  expect(screen.getByRole('button', { name: 'GitLabでコミットを開く' })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /選択中/ })).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'このコミットの1〜3行' }))
  expect(onHistory).toHaveBeenLastCalledWith({ path: 'old.ts', range: { start: 1, end: 3 }, sha: oldSha })

  fireEvent.click(screen.getByRole('button', { name: /2行のBlame: bbbbbbbb/ }))
  fireEvent.click(screen.getByRole('button', { name: '2行だけ' }))
  expect(onHistory).toHaveBeenLastCalledWith({ path: 'old.ts', range: { start: 2, end: 2 }, sha: oldSha })

  rerender(view({ range: { end: 9, start: 2 }, side: 'old' }))
  fireEvent.click(screen.getByRole('button', { name: /2行のBlame: bbbbbbbb/ }))
  fireEvent.click(screen.getByRole('button', { name: '選択中の2〜9行' }))
  expect(onHistory).toHaveBeenLastCalledWith({ path: 'old.ts', range: { start: 2, end: 9 }, sha: oldSha })
})

it('shows the commit in the app where links open in place, and closes the popover', () => {
  const open = vi.fn()
  render(<MarkdownLinkProvider open={open}>
    <BlameProvider beforeSha={oldSha} newPath="new.ts" oldPath="old.ts" projectId="7" projectUrl="https://gitlab.example/x" sessionId="session1" sha={newSha}>
      <BlameCell line={2} side="old" />
    </BlameProvider>
  </MarkdownLinkProvider>)
  fireEvent.click(screen.getByRole('button', { name: /2行のBlame: bbbbbbbb/ }))
  fireEvent.click(screen.getByRole('button', { name: 'コミットを表示' }))
  expect(open).toHaveBeenCalledWith(`https://gitlab.example/x/-/commit/${oldSha}`)
  expect(screen.queryByRole('dialog', { name: 'Blameのコミット詳細' })).not.toBeInTheDocument()

  // A related MR opens in the app as the commit does, not in the browser.
  fireEvent.click(screen.getByRole('button', { name: /2行のBlame: bbbbbbbb/ }))
  fireEvent.click(screen.getByRole('button', { name: /!12 Introduce a/ }))
  expect(open).toHaveBeenLastCalledWith('https://gitlab.example/x/-/merge_requests/12')
  expect(openGitLabUrl).not.toHaveBeenCalled()
  expect(screen.queryByRole('dialog', { name: 'Blameのコミット詳細' })).not.toBeInTheDocument()
})

it('blames each removed line of a whole file at the version before the change', () => {
  const parsed = parseDiff('@@ -1,4 +1,3 @@\n one\n-old two\n-old three\n+two\n four\n', 'a.ts', 'a.ts')
  render(<BlameProvider beforeSha={oldSha} newPath="a.ts" oldPath="a.ts" projectId="7" sessionId="session1" sha={newSha}>
    <FullFileView blameEnabled content={'one\ntwo\nfour\n'} diffLines={parsed.lines} language="typescript" loading={false} path="a.ts" />
  </BlameProvider>)
  expect(screen.getByRole('button', { name: /^2行のBlame: bbbbbbbb/ })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: /^3行のBlame: bbbbbbbb/ })).toBeInTheDocument()
  // Each line is a row, level with its blame.
  expect([...screen.getByTestId('file-deletion').querySelectorAll('pre')].map((line) => line.textContent)).toEqual(['old two', 'old three'])
})

it('names the commit on every line, and marks only where a run starts', () => {
  render(<BlameProvider newPath="new.ts" oldPath="new.ts" projectId="7" sessionId="session1" sha={newSha}>
    <BlameCell line={2} side="new" />
    <BlameCell line={1} side="new" />
  </BlameProvider>)
  // A row inside a run still shows the commit, so a hunk starting mid-run is readable.
  const inside = screen.getByRole('button', { name: /2行のBlame: aaaaaaaa/ })
  expect(inside).toHaveTextContent('aaaaaaaaAlice')
  expect(inside).toHaveAttribute('data-continued', 'true')
  expect(screen.getByRole('button', { name: /1行のBlame: aaaaaaaa/ })).not.toHaveAttribute('data-continued')
})
