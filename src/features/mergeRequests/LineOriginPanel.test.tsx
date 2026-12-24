import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { useRef } from 'react'
import { beforeEach, expect, it, vi } from 'vitest'

import { MarkdownLinkProvider } from '../../components/MarkdownLinks'
import { parseDiff, type ParsedLine } from './diffParser'
import { LineOriginPanel } from './LineOriginPanel'
import { useLineOrigin, useOriginLines, type OriginSource } from './useLineOrigin'

const { openGitLabUrlMock, queryGitLabMock, answers } = vi.hoisted(() => ({
  answers: { commitMergeRequests: {} as Record<string, unknown[]>, failing: false, repositoryCommit: {} as Record<string, unknown> },
  openGitLabUrlMock: vi.fn(async () => {}), queryGitLabMock: vi.fn(),
}))
vi.mock('../shared/useGitLabQuery', () => ({
  useGitLabQuery: (_session: string, query: { kind: 'commitMergeRequests' | 'repositoryCommit'; sha: string } | null) => ({ data: query ? answers[query.kind][query.sha[0]] ?? null : null, error: null, loading: false }),
}))
vi.mock('../../lib/gitlab', async (importOriginal) => ({ ...await importOriginal<typeof import('../../lib/gitlab')>(), openGitLabUrl: openGitLabUrlMock, queryGitLab: queryGitLabMock }))

const sha = (char: string) => char.repeat(40)
const diff = (text: string, path = 'a.ts', oldPath = path) => ({ collapsed: false, deletedFile: false, diff: text, newFile: false, newPath: path, oldPath, renamedFile: path !== oldPath, tooLarge: false })
const block = (char: string, authorName: string, title: string, lines: string[], parent: string) => ({ authorName, commitId: sha(char), committedAt: '2026-05-01T00:00:00Z', lines, parentIds: [sha(parent)], title })
const source: OriginSource = { beforeSha: sha('h'), iid: '5', newPath: 'b.ts', oldPath: 'b.ts', projectId: '7', projectUrl: 'https://gitlab.example/x', sessionId: 's1', sha: sha('n') }

beforeEach(() => {
  localStorage.clear()
  openGitLabUrlMock.mockClear()
  answers.failing = false
  answers.commitMergeRequests = { c: [{ iid: '12', projectId: '7', state: 'merged', title: 'Rework two', webUrl: 'https://gitlab.example/x/-/merge_requests/12' }], d: [], m: [{ iid: '5', projectId: '7', state: 'opened', title: 'This one', webUrl: '' }] }
  answers.repositoryCommit = { c: { message: 'Rewrite two\n\nThe old value was wrong.' } }
  // h: lines 2 and 3 came from commit c. Its parent p got line 2 from commit d, which added it.
  const file = [block('a', 'Alice', 'Start', ['one'], 'q'), block('c', 'Carol', 'Rewrite two', ['two v2', 'three'], 'p'), block('a', 'Alice', 'Start', ['four'], 'q')]
  const fileLines = file.flatMap((item) => item.lines.map((text) => ({ ...item, lines: [text] })))
  queryGitLabMock.mockReset().mockImplementation(async ({ mode, query }: { mode: string; query: { kind: string; sha: string; page?: number; startLine: number; endLine: number } }) => {
    if (mode === 'cache') return null
    if (answers.failing) throw new Error('offline')
    if (query.kind === 'blame' && query.sha === sha('h')) return { data: fileLines.slice(query.startLine - 1, query.endLine) }
    if (query.kind === 'blame' && query.sha === sha('p')) return { data: [block('d', 'Dave', 'Add two', ['two'], 'q')] }
    if (query.kind === 'blame' && query.sha === sha('n')) return { data: [block('m', 'Mia', 'Add new', ['new 1', 'new 2'], 'h')] }
    if (query.kind === 'commitDiff' && query.sha === sha('c')) return { data: query.page === 1 ? [diff('@@ -2 +2,2 @@\n-two\n+two v2\n+three', 'b.ts', 'a.ts')] : [] }
    if (query.kind === 'commitDiff' && query.sha === sha('d')) return { data: query.page === 1 ? [diff('@@ -1,0 +2 @@\n+two', 'a.ts')] : [] }
    if (query.kind === 'commitDiff' && query.sha === sha('m')) return { data: query.page === 1 ? [diff('@@ -1,0 +2,2 @@\n+new 1\n+new 2', 'b.ts')] : [] }
    if (query.kind === 'commitDiff') return { data: [] }
    throw new Error(`unexpected ${query.kind}`)
  })
})

/** Buttons that choose a line, as the Blame column's do, and the panel beside them. */
function Harness({ diffLines, picks, selected }: { diffLines?: ParsedLine[]; picks: { side: 'old' | 'new'; line: number }[]; selected?: { side: 'old' | 'new'; range: { start: number; end: number } } }) {
  const origin = useLineOrigin({ file: 'b.ts', path: 'b.ts', scrollRef: useRef(null) })
  const state = useOriginLines(source, origin.choice, diffLines)
  return <>
    {picks.map((pick) => <button key={`${pick.side}${pick.line}`} onClick={(event) => origin.choose({ ...pick, opener: event.currentTarget, byKeyboard: false }, selected)} type="button">{pick.side} {pick.line}</button>)}
    <output aria-label="marked">{state.marked ? `${state.marked.side} ${state.marked.range.start}-${state.marked.range.end}` : ''}</output>
    {origin.choice ? <LineOriginPanel choice={origin.choice} onClose={origin.close} onNarrow={origin.narrow} panelRef={origin.panelRef} source={source} state={state} /> : null}
  </>
}
const pick = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
const marked = () => screen.getByLabelText('marked').textContent

it('shows the origin of the lines that changed together, named by their merge request, and what came before', async () => {
  render(<Harness picks={[{ line: 2, side: 'old' }]} />)
  pick('old 2')
  const panel = await screen.findByRole('region', { name: '変更前の2〜3行目の経緯' })
  expect(marked()).toBe('old 2-3')
  expect(await within(panel).findByRole('button', { name: '!12 Rework two' })).toBeInTheDocument()
  expect(within(panel).getByRole('button', { name: /^Carol/u })).toHaveAttribute('aria-expanded', 'true')
  expect(within(panel).getByText('Rewrite two')).toBeInTheDocument()
  expect(within(panel).getByText('The old value was wrong.')).toBeInTheDocument()
  expect(within(panel).getByRole('group', { name: 'このコミットでの変更' })).toHaveTextContent('two v2')

  // The change before it is followed through the rename, named by its commit as it has no merge request, and closed at first.
  expect(await within(panel).findByRole('heading', { name: 'それより前' })).toBeInTheDocument()
  expect(within(panel).getByRole('button', { name: 'Add two' })).toBeInTheDocument()
  const earlier = within(panel).getByRole('button', { name: /^Dave/u })
  expect(earlier).toHaveAttribute('aria-expanded', 'false')
  expect(queryGitLabMock).toHaveBeenCalledWith(expect.objectContaining({ query: expect.objectContaining({ kind: 'blame', path: 'a.ts', sha: sha('p'), startLine: 2, endLine: 2 }) }))
  expect(queryGitLabMock).toHaveBeenCalledWith(expect.objectContaining({ query: { iid: '5', kind: 'commitDiff', page: 1, projectId: '7', sha: sha('c') } }))
  expect(within(panel).getByText('ここで追加された行です。')).toBeInTheDocument()
  expect(within(panel).queryByRole('button', { name: 'さらに前へ' })).not.toBeInTheDocument()
  fireEvent.click(earlier)
  expect(within(panel).getAllByRole('group', { name: 'このコミットでの変更' })).toHaveLength(2)
})

it('narrows to the line when it is chosen again, and goes back to the group', async () => {
  render(<Harness picks={[{ line: 2, side: 'old' }, { line: 3, side: 'old' }]} />)
  pick('old 3')
  await screen.findByRole('region', { name: '変更前の2〜3行目の経緯' })
  pick('old 3')
  expect(screen.getByRole('region', { name: '変更前の3行目の経緯' })).toBeInTheDocument()
  expect(marked()).toBe('old 3-3')
  pick('old 3')
  expect(screen.getByRole('region', { name: '変更前の2〜3行目の経緯' })).toBeInTheDocument()

  // Another line of the same group keeps it on screen, and is then the line to narrow to.
  const heading = await screen.findByRole('button', { name: '!12 Rework two' })
  pick('old 2')
  expect(screen.getByRole('button', { name: '!12 Rework two' })).toBe(heading)
  fireEvent.click(screen.getByRole('button', { name: '2行目だけを見る' }))
  expect(screen.getByRole('region', { name: '変更前の2行目の経緯' })).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: '同時に変更された行をまとめて見る' }))
  expect(screen.getByRole('region', { name: '変更前の2〜3行目の経緯' })).toBeInTheDocument()
})

it('follows lines chosen for a comment as they were chosen, unless another line is asked about', async () => {
  render(<Harness picks={[{ line: 2, side: 'old' }, { line: 4, side: 'old' }]} selected={{ range: { end: 3, start: 1 }, side: 'old' }} />)
  pick('old 2')
  expect(screen.getByRole('region', { name: '変更前の1〜3行目の経緯' })).toBeInTheDocument()
  pick('old 4')
  expect(await screen.findByRole('button', { name: /^Start/u })).toBeInTheDocument()
  expect(screen.getByRole('region', { name: '変更前の4行目の経緯' })).toBeInTheDocument()
})

it('takes the lines the diff adds as one group, of the merge request on screen', async () => {
  const { lines } = parseDiff('@@ -1 +1,3 @@\n one\n+new 1\n+new 2\n', 'b.ts', 'b.ts')
  render(<Harness diffLines={lines} picks={[{ line: 3, side: 'new' }]} />)
  pick('new 3')
  const panel = screen.getByRole('region', { name: '2〜3行目の経緯' })
  expect(within(panel).getByText('この差分で追加された行です。')).toBeInTheDocument()
  // Its own merge request says nothing new, so the commit names the change.
  expect(await within(panel).findByRole('button', { name: 'Add new' })).toBeInTheDocument()
  expect(within(panel).getByRole('button', { name: /^このMR · Mia/u })).toBeInTheDocument()
  expect(within(panel).queryByText(/!5/u)).not.toBeInTheDocument()
})

it('opens the merge request and the commit in the app where links open in place, and in the browser elsewhere', async () => {
  const mr = 'https://gitlab.example/x/-/merge_requests/12'
  const commit = `https://gitlab.example/x/-/commit/${sha('c')}`
  const open = vi.fn()
  const { unmount } = render(<MarkdownLinkProvider open={open}><Harness picks={[{ line: 2, side: 'old' }]} /></MarkdownLinkProvider>)
  pick('old 2')
  fireEvent.click(await screen.findByRole('button', { name: '!12 Rework two' }))
  expect(open).toHaveBeenLastCalledWith(mr)
  fireEvent.click(screen.getByRole('button', { name: 'cccccccc' }))
  expect(open).toHaveBeenLastCalledWith(commit)
  expect(openGitLabUrlMock).not.toHaveBeenCalled()
  unmount()

  render(<Harness picks={[{ line: 2, side: 'old' }]} />)
  pick('old 2')
  fireEvent.click(await screen.findByRole('button', { name: '!12 Rework two' }))
  expect(openGitLabUrlMock).toHaveBeenLastCalledWith('s1', mr)
  fireEvent.click(screen.getByRole('button', { name: 'cccccccc' }))
  expect(openGitLabUrlMock).toHaveBeenLastCalledWith('s1', commit)
  // A change without a merge request is named by its commit, which its name opens.
  fireEvent.click(screen.getByRole('button', { name: 'Add two' }))
  expect(openGitLabUrlMock).toHaveBeenLastCalledWith('s1', `https://gitlab.example/x/-/commit/${sha('d')}`)
})

const related = (iid: string, title: string, mergedAt?: string | null) => ({ iid, mergedAt, projectId: '7', state: mergedAt === null ? 'opened' : 'merged', title, webUrl: `https://gitlab.example/x/-/merge_requests/${iid}` })

it('names a change by the merge request that brought it, and lists those that merged it again only when asked', async () => {
  answers.commitMergeRequests.c = [related('40', 'Next', null), related('30', 'Release 2', '2026-07-01T00:00:00Z'), related('20', 'Release 1', '2026-06-01T00:00:00Z'), related('25', 'Rework two', '2026-05-02T00:00:00Z')]
  const open = vi.fn()
  render(<MarkdownLinkProvider open={open}><Harness picks={[{ line: 2, side: 'old' }]} /></MarkdownLinkProvider>)
  pick('old 2')
  expect(await screen.findByRole('button', { name: '!25 Rework two' })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /Release|Next/u })).not.toBeInTheDocument()
  const others = screen.getByRole('button', { name: 'このコミットを含むほかのMR（3件）' })
  expect(others).toHaveAttribute('aria-expanded', 'false')
  fireEvent.click(others)
  expect(screen.getAllByRole('button', { name: /Release|Next/u }).map((button) => button.textContent)).toEqual(['!20 Release 1', '!30 Release 2', '!40 Next'])
  fireEvent.click(screen.getByRole('button', { name: '!30 Release 2' }))
  expect(open).toHaveBeenLastCalledWith('https://gitlab.example/x/-/merge_requests/30')
})

it('takes the oldest merge request where the stored answer has no dates', async () => {
  answers.commitMergeRequests.c = [related('100', 'Release'), related('12', 'Rework two')]
  render(<Harness picks={[{ line: 2, side: 'old' }]} />)
  pick('old 2')
  expect(await screen.findByRole('button', { name: '!12 Rework two' })).toBeInTheDocument()
})

it('keeps the width it was given on this device', async () => {
  const { unmount } = render(<Harness picks={[{ line: 2, side: 'old' }]} />)
  pick('old 2')
  const handle = () => screen.getByRole('separator', { name: '経緯の幅' })
  const width = () => screen.getByRole('region').style.getPropertyValue('--column-width')
  expect(width()).toBe('340px')
  // It is at the right of the code, so its left edge makes it wider.
  fireEvent.keyDown(handle(), { key: 'ArrowLeft' })
  expect(width()).toBe('356px')
  unmount()
  render(<Harness picks={[{ line: 2, side: 'old' }]} />)
  pick('old 2')
  expect(width()).toBe('356px')
  fireEvent.doubleClick(handle())
  expect(width()).toBe('340px')
})

it('says when the lines could not be read, and reads them again when asked', async () => {
  answers.failing = true
  render(<Harness picks={[{ line: 2, side: 'old' }]} />)
  pick('old 2')
  expect(await screen.findByRole('alert')).toHaveTextContent('履歴を取得できませんでした: offline')
  answers.failing = false
  fireEvent.click(screen.getByRole('button', { name: '再試行' }))
  expect(await screen.findByRole('button', { name: '!12 Rework two' })).toBeInTheDocument()
})

it('gives the keyboard back to the line when it closes from inside', async () => {
  render(<Harness picks={[{ line: 2, side: 'old' }]} />)
  pick('old 2')
  const close = await screen.findByRole('button', { name: '経緯を閉じる' })
  close.focus()
  fireEvent.click(close)
  expect(screen.queryByRole('region')).not.toBeInTheDocument()
  await waitFor(() => expect(screen.getByRole('button', { name: 'old 2' })).toHaveFocus())
})
