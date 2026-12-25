import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, expect, it, onTestFinished, vi } from 'vitest'

import { stepHistory } from '../../app/router/navigation'

import { CommitDetail } from './CommitDetail'

const { queryMock, diffMock } = vi.hoisted(() => ({ queryMock: vi.fn(), diffMock: vi.fn() }))

vi.mock('../shared/useGitLabQuery', () => ({ useGitLabQuery: queryMock }))
vi.mock('../mergeRequests/useAllDiffPages', () => ({ useAllDiffPages: diffMock }))

const file = (path: string, line: string) => ({ collapsed: false, deletedFile: false, diff: `@@ -1 +1 @@\n-old\n+${line}\n`, newFile: false, newPath: path, oldPath: path, renamedFile: false, tooLarge: false })

function result(data: unknown, extra: object = {}) {
  return { data, error: null, loading: false, previous: false, refreshing: false, refresh: vi.fn(), snapshot: data ? { completeness: 'complete', data, fetchedAt: 1, nextPage: null, source: 'network' } : null, stale: false, ...extra }
}

beforeEach(() => {
  queryMock.mockReset().mockImplementation((_sessionId: string, query: { kind: string } | null) => result(query?.kind === 'commitMergeRequests' ? [] : null))
})

it('keeps the chosen file while another commit reads its pages, and says when that commit does not change it', async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const view = (sha: string) => <QueryClientProvider client={client}><CommitDetail onBack={vi.fn()} onSelect={vi.fn()} projectId="7" projectName="app" sessionId="session-1" sha={sha} /></QueryClientProvider>
  diffMock.mockReturnValue(result([file('docs/a.txt', 'a in the first'), file('docs/b.txt', 'b in the first')]))
  const { rerender } = render(view('a'.repeat(40)))
  expect(await screen.findByText('a in the first')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: '次のファイル' }))
  expect(await screen.findByText('b in the first')).toBeInTheDocument()

  // The other commit's first page is in, but the chosen file may still come on a later one.
  diffMock.mockReturnValue(result([file('docs/a.txt', 'a in the second')], { loading: true }))
  rerender(view('b'.repeat(40)))
  expect(screen.getByRole('status', { name: '変更を読み込み中…' })).toBeInTheDocument()
  expect(screen.queryByText('a in the second')).not.toBeInTheDocument()

  diffMock.mockReturnValue(result([file('docs/a.txt', 'a in the second')]))
  rerender(view('b'.repeat(40)))
  expect(await screen.findByText('docs/b.txt は、表示しているコミット・範囲の変更に含まれていません。ファイル一覧から選んでください。')).toBeInTheDocument()
  expect(screen.queryByText('a in the second')).not.toBeInTheDocument()
})

it('returns to the file shown before with Back', async () => {
  const sha = 'a'.repeat(40)
  window.history.replaceState(null, '', `#client/history?projectId=7&projectName=app&sha=${sha}`)
  onTestFinished(() => window.history.replaceState(null, '', '/'))
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  diffMock.mockReturnValue(result([file('docs/a.txt', 'line of a'), file('docs/b.txt', 'line of b')]))
  render(<QueryClientProvider client={client}><CommitDetail onBack={vi.fn()} onSelect={vi.fn()} projectId="7" projectName="app" sessionId="session-1" sha={sha} /></QueryClientProvider>)
  expect(await screen.findByText('line of a')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: '次のファイル' }))
  expect(await screen.findByText('line of b')).toBeInTheDocument()
  act(() => stepHistory('back'))
  expect(await screen.findByText('line of a')).toBeInTheDocument()
})
