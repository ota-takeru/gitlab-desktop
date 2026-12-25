import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useLayoutEffect } from 'react'
import { useConfirm } from '../../components/feedbackContext'
import { mergeView } from './mergeActions'
import { useMergeActions, type MergeActions } from './useMergeActions'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { GitLabAction, MergeRequest } from '../../types/gitlab'

const mocks = vi.hoisted(() => ({
  labels: [
    { color: null, description: '不具合', id: '1', name: 'bug' },
    { color: null, description: '', id: '2', name: 'review' },
  ],
  milestones: [{ dueDate: '2026-11-30', id: '5', state: 'active', title: 'v1.0', webUrl: null }],
  project: { squashOption: 'default_off' } as { squashOption?: string },
  queries: [] as unknown[],
  refreshes: 0,
}))

vi.mock('../connections/connectionContext', () => ({
  useConnection: () => ({ session: { id: 'session-1', instanceUrl: 'https://gitlab.example', serverVersion: '18.9.0', user: { id: '42', name: 'Reviewer', username: 'reviewer' } } }),
}))

vi.mock('../shared/useGitLabQuery', () => ({
  useGitLabQuery: (_sessionId: string | null, query: { kind: string } | null) => {
    mocks.queries.push(query)
    const data = query?.kind === 'labels' ? mocks.labels : query?.kind === 'milestones' ? mocks.milestones : query?.kind === 'project' ? mocks.project : null
    return { data, error: null, loading: false, refresh: vi.fn(), refreshing: false, snapshot: null, stale: false }
  },
}))

import { MergeRequestActions, MergeStatusText } from './MergeRequestActions'

const head = 'a'.repeat(40)
const base: MergeRequest = {
  author: { id: '1', name: 'Author', username: 'author' },
  canMerge: true,
  description: '',
  detailedMergeStatus: 'mergeable',
  diffRefs: null,
  forceRemoveSourceBranch: true,
  headSha: head,
  id: '10',
  iid: '3',
  labels: ['bug', 'wip'],
  milestone: { dueDate: null, id: '4', state: 'active', title: 'v0.9', webUrl: null },
  projectId: '7',
  projectPath: 'group/app',
  reviewers: [{ id: '42', name: 'Reviewer', username: 'reviewer' }],
  sourceBranch: 'feature',
  squashOnMerge: false,
  state: 'opened',
  targetBranch: 'main',
  title: 'Add search',
  updatedAt: '2026-10-01T00:00:00Z',
  webUrl: 'https://gitlab.example/group/app/-/merge_requests/3',
}

function renderActions(mergeRequest: MergeRequest, onRun = vi.fn<(action: GitLabAction) => Promise<boolean>>(async () => true), isReviewer = true) {
  const onRefresh = vi.fn(() => { mocks.refreshes += 1 })
  const onOpenMerge = vi.fn()
  const client = new QueryClient()
  const handle: { current: MergeActions | null } = { current: null }
  function Controls({ next }: { next: MergeRequest }) {
    const confirm = useConfirm()
    const actions = useMergeActions({ mergeRequest: next, onRefresh, onRun, confirm, refreshing: false })
    useLayoutEffect(() => { handle.current = actions })
    return <MergeRequestActions actions={actions} disabled={false} mergeRequest={next} onOpenMerge={onOpenMerge} view={mergeView({ ...next, reviewers: isReviewer ? next.reviewers : [] }, null, '42')} />
  }
  const element = (next: MergeRequest) => <QueryClientProvider client={client}><Controls next={next} /></QueryClientProvider>
  const view = render(element(mergeRequest))
  return { handle, onOpenMerge, onRefresh, onRun, rerender: (next: MergeRequest) => view.rerender(element(next)) }
}

function clickButton(name: RegExp | string) {
  fireEvent.click(screen.getByRole('button', { name }))
}

function openMenuItem(name: RegExp | string) {
  fireEvent.click(screen.getByRole('button', { name: 'その他の操作' }))
  fireEvent.click(screen.getByRole('menuitem', { name }))
}

describe('MergeRequestActions', () => {
  beforeEach(() => {
    mocks.queries = []
    mocks.refreshes = 0
    mocks.project = { squashOption: 'default_off' }
    globalThis.confirm = vi.fn(() => true)
  })

  it('leads to the merge dialog from the header button and from the header status', () => {
    const { onOpenMerge } = renderActions({ ...base, detailedMergeStatus: 'draft_status' })
    clickButton('マージ…')
    expect(onOpenMerge).toHaveBeenCalledTimes(1)
    const onOpen = vi.fn()
    render(<MergeStatusText view={mergeView({ ...base, detailedMergeStatus: 'draft_status' }, null, undefined)} onOpen={onOpen} />)
    fireEvent.click(screen.getByRole('button', { name: 'Draftのためマージできません' }))
    expect(onOpen).toHaveBeenCalledTimes(1)
  })

  it('merges without asking again, as the merge dialog has shown what is merged', async () => {
    const { handle, onRun } = renderActions(base)
    const options = { autoMerge: false, removeSourceBranch: true, sha: head, squash: true }
    await act(async () => { await handle.current?.merge(options) })
    expect(globalThis.confirm).not.toHaveBeenCalled()
    expect(onRun).toHaveBeenCalledWith({ ...options, iid: '3', kind: 'merge', projectId: '7' }, true)
  })

  it('reads the MR again after GitLab refuses the merge, so the dialog shows why', async () => {
    const { handle, onRefresh } = renderActions(base, vi.fn(async () => false))
    await act(async () => { await handle.current?.merge({ autoMerge: false, removeSourceBranch: false, sha: head, squash: false }) })
    expect(onRefresh).toHaveBeenCalledTimes(1)
  })

  it('does not merge a head other than the one shown', async () => {
    const { handle, onRun, rerender } = renderActions(base)
    rerender({ ...base, headSha: 'b'.repeat(40) })
    await act(async () => { expect(await handle.current?.merge({ autoMerge: false, removeSourceBranch: false, sha: head, squash: false })).toBe(false) })
    expect(onRun).not.toHaveBeenCalled()
  })

  it('cancels auto-merge after confirmation', async () => {
    const { onRun } = renderActions({ ...base, autoMerge: true })
    clickButton('自動マージを取り消す')
    await waitFor(() => expect(onRun).toHaveBeenCalledWith({ iid: '3', kind: 'cancelAutoMerge', projectId: '7' }, true))
  })

  it('rebases the shown head and reads the MR again only until GitLab finishes', async () => {
    vi.useFakeTimers()
    try {
      const behind = { ...base, divergedCommitsCount: 2 }
      const { onRefresh, onRun, rerender } = renderActions(behind)
      openMenuItem(/リベース/)
      await act(async () => { await Promise.resolve() })
      expect(onRun).toHaveBeenCalledWith({ iid: '3', kind: 'rebase', projectId: '7', sha: head }, true)
      rerender({ ...behind, rebaseInProgress: true })
      await act(async () => { await vi.advanceTimersByTimeAsync(5_000) })
      expect(onRefresh).toHaveBeenCalledTimes(1)
      rerender({ ...behind, divergedCommitsCount: 0, rebaseInProgress: false })
      for (let step = 0; step < 4; step += 1) await act(async () => { await vi.advanceTimersByTimeAsync(5_000) })
      expect(onRefresh).toHaveBeenCalledTimes(1)
    } finally {
      vi.useRealTimers()
    }
  })

  it('stops reading a rebase that does not finish after a bounded number of reads', async () => {
    vi.useFakeTimers()
    try {
      const { onRefresh, rerender } = renderActions({ ...base, divergedCommitsCount: 2 })
      openMenuItem(/リベース/)
      await act(async () => { await Promise.resolve() })
      rerender({ ...base, divergedCommitsCount: 2, rebaseInProgress: true })
      for (let step = 0; step < 20; step += 1) await act(async () => { await vi.advanceTimersByTimeAsync(5_000) })
      expect(onRefresh).toHaveBeenCalledTimes(12)
    } finally {
      vi.useRealTimers()
    }
  })

  it('closes and reopens only after confirmation', async () => {
    const { onRun } = renderActions(base)
    globalThis.confirm = vi.fn(() => false)
    openMenuItem('MRをクローズ…')
    await waitFor(() => expect(globalThis.confirm).toHaveBeenCalled())
    expect(onRun).not.toHaveBeenCalled()
    globalThis.confirm = vi.fn(() => true)
    openMenuItem('MRをクローズ…')
    await waitFor(() => expect(onRun).toHaveBeenCalledWith({ iid: '3', kind: 'setState', projectId: '7', stateEvent: 'close' }, true))
  })

  it('offers reopen for a closed MR and no merge', async () => {
    const { onRun } = renderActions({ ...base, state: 'closed' })
    expect(screen.queryByRole('button', { name: 'マージ…' })).not.toBeInTheDocument()
    clickButton('MRを再オープン…')
    await waitFor(() => expect(onRun).toHaveBeenCalledWith({ iid: '3', kind: 'setState', projectId: '7', stateEvent: 'reopen' }, true))
  })

  it('toggles Draft only after confirmation', async () => {
    const { onRun } = renderActions(base)
    globalThis.confirm = vi.fn(() => false)
    openMenuItem('Draftにする')
    await waitFor(() => expect(globalThis.confirm).toHaveBeenCalledWith(expect.stringContaining('!3 をDraftにしますか？')))
    expect(onRun).not.toHaveBeenCalled()
    globalThis.confirm = vi.fn(() => true)
    openMenuItem('Draftにする')
    await waitFor(() => expect(onRun).toHaveBeenLastCalledWith({ expectedTitle: 'Add search', iid: '3', kind: 'setTitle', projectId: '7', title: 'Draft: Add search' }, true))
  })

  it('puts marking ready on the button of the user\'s own Draft, sent at once and without permission to merge', async () => {
    const own = { ...base, author: { id: '42', name: 'Reviewer', username: 'reviewer' }, canMerge: false, detailedMergeStatus: 'draft_status', draft: true, reviewers: [], title: 'Draft: Add search' }
    const { onRun } = renderActions(own)
    expect(screen.queryByRole('button', { name: 'マージ…' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'その他の操作' }))
    expect(screen.queryByRole('menuitem', { name: 'Readyにする' })).not.toBeInTheDocument()
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' })
    clickButton('Readyにする')
    await waitFor(() => expect(onRun).toHaveBeenCalledWith({ expectedTitle: 'Draft: Add search', iid: '3', kind: 'setTitle', projectId: '7', title: 'Add search' }, true))
    expect(globalThis.confirm).not.toHaveBeenCalled()
  })

  it('asks before marking another author\'s Draft ready', async () => {
    globalThis.confirm = vi.fn(() => false)
    const { onRun } = renderActions({ ...base, detailedMergeStatus: 'draft_status', draft: true, title: 'Draft: Add search' })
    openMenuItem('Readyにする')
    await waitFor(() => expect(globalThis.confirm).toHaveBeenCalledWith(expect.stringContaining('!3 をReadyにしますか？')))
    expect(onRun).not.toHaveBeenCalled()
  })

  it('reads the MR again while GitLab checks whether it can merge, a bounded number of times', async () => {
    vi.useFakeTimers()
    try {
      const checking = { ...base, detailedMergeStatus: 'checking' }
      const { onRefresh, rerender } = renderActions(checking)
      await act(async () => { await vi.advanceTimersByTimeAsync(3_000) })
      expect(onRefresh).toHaveBeenCalledTimes(1)
      rerender(base)
      await act(async () => { await vi.advanceTimersByTimeAsync(30_000) })
      expect(onRefresh).toHaveBeenCalledTimes(1)
      rerender(checking)
      await act(async () => { await vi.advanceTimersByTimeAsync(60_000) })
      expect(onRefresh).toHaveBeenCalledTimes(11)
    } finally {
      vi.useRealTimers()
    }
  })

  it('requests changes only for a reviewer', async () => {
    const { onRun } = renderActions(base)
    clickButton('変更を要求')
    await waitFor(() => expect(onRun).toHaveBeenCalledWith({ iid: '3', kind: 'requestChanges', projectId: '7', projectPath: 'group/app' }, true))
  })

  it('does not offer request changes to a non-reviewer', () => {
    renderActions(base, undefined, false)
    expect(screen.queryByRole('button', { name: '変更を要求' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'その他の操作' }))
    expect(screen.queryByRole('menuitem', { name: '変更を要求' })).not.toBeInTheDocument()
  })

  it('makes the merge a primary button only when told to, and offers no merge once merged', () => {
    const { rerender } = renderActions(base)
    expect(screen.getByRole('button', { name: 'マージ…' })).toHaveAttribute('data-kind', 'secondary')
    rerender({ ...base, state: 'merged' })
    expect(screen.queryByRole('button', { name: 'マージ…' })).not.toBeInTheDocument()
    // Nothing is left for the menu either.
    expect(screen.queryByRole('button', { name: 'その他の操作' })).not.toBeInTheDocument()
  })

  it('shows the merge as the primary action when the header asks for it', () => {
    renderActions(base, undefined, false)
    expect(screen.getByRole('button', { name: 'マージ…' })).toHaveAttribute('data-kind', 'primary')
  })

  it('puts the rebase on the button while it is what blocks the merge', async () => {
    const { onRun } = renderActions({ ...base, detailedMergeStatus: 'need_rebase' })
    expect(screen.queryByRole('button', { name: 'マージ…' })).not.toBeInTheDocument()
    clickButton('リベース')
    await waitFor(() => expect(onRun).toHaveBeenCalledWith({ iid: '3', kind: 'rebase', projectId: '7', sha: head }, true))
  })
})
