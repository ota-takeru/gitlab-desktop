import { fireEvent, render, screen, within } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import { useState, type ReactNode } from 'react'

import { ScrollContext } from '../../ui/useScrollElement'
import { FullFileView } from './FullFileView'
import { parseDiff } from './diffParser'
import { BlameCell, BlameProvider } from './BlamePanel'
import { LineOriginLayout } from './LineOriginPanel'

const { queryMock } = vi.hoisted(() => ({ queryMock: vi.fn() }))
vi.mock('../shared/useGitLabQuery', () => ({ useGitLabQuery: queryMock }))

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
  return { data: null, error: null, loading: false }
}

it('shows attribution beside code only once, and asks for the origin of the line chosen', () => {
  const onPick = vi.fn()
  render(<LineOriginLayout marked={null} onPick={onPick} panel={null} sides="both"><BlameProvider beforeSha={oldSha} newPath="src/test.ts" oldPath="src/test.ts" projectId="7" sessionId="session1" sha={newSha}>
    <BlameCell line={1} side="new" /><code>only code</code>
    <BlameCell line={1} side="old" />
  </BlameProvider></LineOriginLayout>)
  expect(screen.getAllByText('only code')).toHaveLength(1)
  expect(queryMock).toHaveBeenCalledWith('session1', expect.objectContaining({ kind: 'blame', path: 'src/test.ts', sha: newSha, startLine: 1, endLine: 80 }))
  expect(queryMock).toHaveBeenCalledWith('session1', expect.objectContaining({ kind: 'blame', sha: oldSha, startLine: 1, endLine: 80 }))

  const button = screen.getByRole('button', { name: /1行目のBlame: bbbbbbbb/ })
  fireEvent.click(button, { detail: 1 })
  expect(onPick).toHaveBeenLastCalledWith({ byKeyboard: false, line: 1, opener: button, range: undefined, side: 'old' })
  fireEvent.click(button)
  expect(onPick).toHaveBeenLastCalledWith({ byKeyboard: true, line: 1, opener: button, range: undefined, side: 'old' })
  // The column reads only blame, whatever is chosen in it.
  expect(queryMock.mock.calls.every(([, query]) => query.kind === 'blame')).toBe(true)
})

it('marks the lines whose origin is shown, on their side only', () => {
  render(<LineOriginLayout marked={{ range: { end: 2, start: 1 }, side: 'old' }} onPick={vi.fn()} panel={null} sides="both"><BlameProvider beforeSha={oldSha} newPath="a.ts" oldPath="a.ts" projectId="7" sessionId="session1" sha={newSha}>
    {[1, 2, 3].map((line) => <BlameCell key={line} line={line} side="old" />)}
    <BlameCell line={1} side="new" />
  </BlameProvider></LineOriginLayout>)
  expect(screen.getAllByRole('button').filter((button) => button.getAttribute('aria-current')).map((button) => button.getAttribute('aria-label'))).toEqual(['1行目のBlame: bbbbbbbb Alice', '2行目のBlame: bbbbbbbb Alice'])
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
  expect(within(preview).getByRole('button', { name: /1行目のBlame:/u })).toBeInTheDocument()

  // Switching to source mode preserves line attribution.
  fireEvent.click(screen.getByRole('button', { name: 'Markdownのソースを表示' }))
  const line = screen.getAllByTestId('file-line')[0]
  expect(within(line).getByRole('button', { name: /1行目のBlame:/u })).toBeInTheDocument()
  expect(screen.getAllByTestId('file-line')).toHaveLength(6)
})

it('blames each block of an added part of a Markdown file, and the first line of a removed one', () => {
  const parsed = parseDiff('@@ -1,3 +1,5 @@\n # Guide\n \n-Old text.\n+New text.\n+\n+- added\n', 'docs/guide.md', 'docs/guide.md')
  render(<BlameProvider newPath="docs/guide.md" oldPath="docs/guide.md" projectId="7" sessionId="session1" sha={newSha}>
    <FullFileView blameEnabled content={'# Guide\n\nNew text.\n\n- added\n'} diffLines={parsed.lines} language="markdown" loading={false} path="docs/guide.md" />
  </BlameProvider>)
  const added = screen.getByRole('region', { name: '追加 3〜5行目' })
  expect([...added.querySelectorAll<HTMLElement>('[data-review-blame-line]')].map((row) => row.dataset.reviewBlameLine)).toEqual(['3', '5'])
  expect(added.querySelectorAll('[data-blame-cell]')).toHaveLength(2)
  expect(within(added).getByRole('button', { name: /3行目のBlame/u })).toBeInTheDocument()
  expect(within(screen.getByRole('region', { name: '削除 3行目' })).getByLabelText('このリビジョンの変更前の履歴はありません')).toBeInTheDocument()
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
  expect(within(row(1)!).getByRole('button', { name: /1行目のBlame: aaaaaaaa/u })).toBeInTheDocument()
  expect(within(row(1151)!).getByRole('button', { name: /1151行目のBlame: aaaaaaaa/u })).toBeInTheDocument()
  expect(within(row(1250)!).getByRole('button', { name: /1250行目のBlame: aaaaaaaa/u })).toBeInTheDocument()
  host.remove()
})

it('leaves Markdown rendering and source mode free of Blame in standalone code browsing', () => {
  const body = '# Heading\n\nBody'
  render(<FullFileView content={body} language="markdown" loading={false} path="README.md" />)
  expect(screen.queryByLabelText(/行目のBlame/u)).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Markdownのソースを表示' }))
  expect(screen.queryByRole('button', { name: /行目のBlame/u })).not.toBeInTheDocument()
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
  expect(screen.getByRole('button', { name: /1行目のBlame:/u })).toBeInTheDocument()
  expect(queryMock).toHaveBeenCalledWith('session1', expect.objectContaining({ kind: 'blame', sha: newSha, startLine: 1, endLine: 80 }))

  fireEvent.click(screen.getByRole('button', { name: 'Blame切替' }))
  expect(screen.getAllByTestId('file-line')).toHaveLength(3)
  expect(screen.queryByRole('button', { name: /行目のBlame/u })).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Markdownをレンダリング' })).toBeInTheDocument()
})

it('blames each removed line of a whole file at the version before the change', () => {
  const parsed = parseDiff('@@ -1,4 +1,3 @@\n one\n-old two\n-old three\n+two\n four\n', 'a.ts', 'a.ts')
  render(<BlameProvider beforeSha={oldSha} newPath="a.ts" oldPath="a.ts" projectId="7" sessionId="session1" sha={newSha}>
    <FullFileView blameEnabled content={'one\ntwo\nfour\n'} diffLines={parsed.lines} language="typescript" loading={false} path="a.ts" />
  </BlameProvider>)
  expect(screen.getByRole('button', { name: /^2行目のBlame: bbbbbbbb/ })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: /^3行目のBlame: bbbbbbbb/ })).toBeInTheDocument()
  // Each line is a row, level with its blame.
  expect([...screen.getByTestId('file-deletion').querySelectorAll('pre')].map((line) => line.textContent)).toEqual(['old two', 'old three'])
})

/** What each cell of the column says without the pointer on it. */
const words = (container: ParentNode) => Array.from(container.querySelectorAll<HTMLElement>('[data-blame-cell]'), (cell) => cell.dataset.run === 'rest' ? '' : cell.textContent)
const date = expect.stringMatching(/9\/1$/)

it('names the author where the lines of a commit start, with the date below, across the windows read', () => {
  const content = Array.from({ length: 100 }, (_, index) => `line ${index + 1}`).join('\n')
  const { container } = render(<BlameProvider newPath="src/long.ts" oldPath="src/long.ts" projectId="7" sessionId="session1" sha={newSha}>
    <FullFileView blameEnabled content={content} language="typescript" loading={false} path="src/long.ts" />
  </BlameProvider>)
  expect(words(container)).toEqual(['Alice', date, ...Array.from({ length: 98 }, () => '')])
  // A line that says nothing still names its commit, and shows the author under the pointer.
  const inside = screen.getByRole('button', { name: '81行目のBlame: aaaaaaaa Alice' })
  expect(inside).toHaveTextContent('Alice')
  expect(inside).toHaveAttribute('title', expect.stringContaining('Introduce a'))
  // B shows the origin of a line, so the cells are not in the Tab order.
  expect(inside).toHaveAttribute('tabindex', '-1')
})

it('starts anew at removed lines of another commit, and below them', () => {
  const parsed = parseDiff('@@ -1,3 +1,3 @@\n one\n-old two\n-old three\n+two\n+three\n', 'a.ts', 'a.ts')
  const { container } = render(<BlameProvider beforeSha={oldSha} newPath="a.ts" oldPath="a.ts" projectId="7" sessionId="session1" sha={newSha}>
    <FullFileView blameEnabled content={'one\ntwo\nthree\n'} diffLines={parsed.lines} language="typescript" loading={false} path="a.ts" />
  </BlameProvider>)
  // The empty cell is beside the marker of the removed lines.
  expect(words(container)).toEqual(['Alice', '', 'Alice', date, 'Alice', date])
})

it('goes on below lines folded away', () => {
  const { container } = render(<BlameProvider newPath="src/long.ts" oldPath="src/long.ts" projectId="7" sessionId="session1" sha={newSha}>
    <FullFileView blameEnabled content={'function a() {\n  one\n  two\n}\nlast\n'} language="typescript" loading={false} path="src/long.ts" />
  </BlameProvider>)
  fireEvent.click(screen.getByRole('button', { name: '2行を折りたたむ' }))
  expect(words(container)).toEqual(['Alice', date, ''])
})

it('goes on from a removed line to the line below it when one commit wrote both', () => {
  const { container } = render(<BlameProvider beforeSha={newSha} newPath="a.ts" oldPath="a.ts" projectId="7" sessionId="session1" sha={newSha}>
    <BlameCell line={2} side="old" />
    <BlameCell above={[{ line: 2, side: 'old' }]} line={2} side="new" />
    <BlameCell above={[{ line: 2, side: 'new' }, { line: 2, side: 'old' }]} line={3} side="new" />
  </BlameProvider>)
  expect(words(container)).toEqual(['Alice', date, ''])
})

it('says once that lines are being read, and offers one retry for each window that failed', () => {
  const retries = [vi.fn(), vi.fn()]
  const failed = retries.map((refresh) => ({ data: null, error: new Error('no'), loading: false, refresh }))
  const loading = { data: null, error: null, loading: true, refresh: vi.fn() }
  const cells = (start: number) => Array.from({ length: 4 }, (_, index) => <BlameCell above={index === 0 ? undefined : [{ line: start + index - 1, side: 'new' }]} key={index} line={start + index} side="new" />)
  const view = (children: ReactNode) => render(<BlameProvider newPath="a.ts" oldPath="a.ts" projectId="7" sessionId="session1" sha={newSha}>{children}</BlameProvider>)
  queryMock.mockImplementation(() => loading)
  const reading = view(cells(1))
  expect(words(reading.container)).toEqual(['…', '', '', ''])
  reading.unmount()

  // Lines 79 to 82 are in two windows.
  queryMock.mockImplementation((_session: string, query: Query) => failed[query?.startLine === 1 ? 0 : 1])
  const { container } = view(cells(79))
  expect(words(container)).toEqual(['!', '', '!', ''])
  fireEvent.click(screen.getByRole('button', { name: '81行目のBlameを再取得' }))
  expect(retries.map((retry) => retry.mock.calls.length)).toEqual([0, 1])
})

it('says who wrote the blocks of rendered Markdown once, and keeps their marks in the Tab order', () => {
  const { container } = render(<BlameProvider newPath="src/long.ts" oldPath="src/long.ts" projectId="7" sessionId="session1" sha={newSha}>
    <FullFileView blameEnabled content={'# One\n\nTwo\n\nThree\n\nFour\n'} language="markdown" loading={false} path="README.md" />
  </BlameProvider>)
  expect(words(container)).toEqual(['Alice', date, '', ''])
  expect(screen.getByRole('button', { name: /^5行目のBlame/ })).not.toHaveAttribute('tabindex')
})
