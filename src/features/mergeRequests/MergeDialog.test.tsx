import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { MergeRequest } from '../../types/gitlab'

const mocks = vi.hoisted(() => ({
  checks: { data: [], error: null, loading: false, refreshing: false } as { data: { identifier: string; status: string }[] | null; error: Error | null; loading: boolean; refreshing: boolean },
  project: { squashOption: 'default_off' } as { squashOption?: string },
  queries: [] as unknown[],
}))

vi.mock('../connections/connectionContext', () => ({
  useConnection: () => ({ session: { id: 'session-1', instanceUrl: 'https://gitlab.example', user: { id: '42' } } }),
}))

vi.mock('../shared/useGitLabQuery', () => ({
  useGitLabQuery: (_sessionId: string, query: { kind: string } | null) => {
    mocks.queries.push(query)
    return query?.kind === 'mrMergeChecks' ? mocks.checks : { data: query ? mocks.project : null, error: null, loading: false, refreshing: false }
  },
}))

import { mergeView } from './mergeActions'
import { MergeDialog, type MergeDialogProps } from './MergeDialog'

const head = 'a'.repeat(40)
const base = {
  canMerge: true,
  detailedMergeStatus: 'mergeable',
  forceRemoveSourceBranch: true,
  headSha: head,
  iid: '3',
  projectId: '7',
  projectPath: 'group/app',
  sourceBranch: 'feature',
  squashOnMerge: false,
  state: 'opened',
  targetBranch: 'main',
  title: 'Add search',
} as MergeRequest

function renderDialog(mergeRequest: Partial<MergeRequest> = {}, props: Partial<MergeDialogProps> = {}) {
  const handlers = {
    onCancelAutoMerge: vi.fn(),
    onClose: vi.fn(),
    onMerge: vi.fn(async () => true),
    onOpenChanges: vi.fn(),
    onResolve: vi.fn(),
  }
  const element = (change: Partial<MergeRequest> = {}, next: Partial<MergeDialogProps> = {}) => {
    const shown = { ...base, ...mergeRequest, ...change }
    return <MergeDialog view={mergeView(shown, null, undefined)} canApprove disabled={false} error={null} mergeRequest={shown} outsider={false} {...handlers} {...props} {...next} />
  }
  const view = render(element())
  return { ...handlers, show: (change: Partial<MergeRequest>, next?: Partial<MergeDialogProps>) => view.rerender(element(change, next)) }
}

describe('MergeDialog', () => {
  beforeEach(() => {
    mocks.project = { squashOption: 'default_off' }
    mocks.checks = { data: [], error: null, loading: false, refreshing: false }
    mocks.queries = []
  })

  it('lists what else stops the merge, each with its step', () => {
    mocks.checks.data = [
      { identifier: 'draft_status', status: 'failed' },
      { identifier: 'discussions_not_resolved', status: 'failed' },
      { identifier: 'ci_must_pass', status: 'failed' },
      { identifier: 'conflict', status: 'success' },
      { identifier: 'not_approved', status: 'inactive' },
    ]
    const { onClose, onResolve } = renderDialog({ detailedMergeStatus: 'draft_status', draft: true })
    expect(mocks.queries).toContainEqual({ iid: '3', kind: 'mrMergeChecks', projectPath: 'group/app' })
    const items = within(screen.getByRole('list', { name: 'ほかにもマージを止めているもの' })).getAllByRole('listitem')
    expect(items.map((item) => item.textContent)).toEqual(['未解決のスレッドがあります議論へ移動', 'パイプラインの成功が必要ですパイプラインを開く'])
    fireEvent.click(within(items[1]).getByRole('button', { name: 'パイプラインを開く' }))
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(onResolve).toHaveBeenCalledWith('openPipelines')
  })

  it('does not show reasons read before it was opened until they are read again', () => {
    mocks.checks = { data: [{ identifier: 'conflict', status: 'failed' }], error: null, loading: false, refreshing: true }
    const { show } = renderDialog({ detailedMergeStatus: 'not_approved' })
    expect(screen.getByText('ほかにもマージを止めているものがないか確認中です…')).toBeInTheDocument()
    expect(screen.queryByText('コンフリクトがあります')).not.toBeInTheDocument()
    mocks.checks = { ...mocks.checks, refreshing: false }
    show({})
    expect(screen.getByText('コンフリクトがあります')).toBeInTheDocument()
    // A later refresh keeps them on screen.
    mocks.checks = { ...mocks.checks, refreshing: true }
    show({})
    expect(screen.getByText('コンフリクトがあります')).toBeInTheDocument()
  })

  it('says when the other reasons cannot be read, and keeps the one of the MR', () => {
    mocks.checks = { data: null, error: new Error('unsupported'), loading: false, refreshing: false }
    renderDialog({ detailedMergeStatus: 'conflict' })
    expect(screen.getByText('コンフリクトがあります')).toBeInTheDocument()
    expect(screen.getByText('ほかにもマージを止めているものがないかは確認できませんでした。')).toBeInTheDocument()
  })

  it.each([[{}], [{ detailedMergeStatus: 'checking' }], [{ canMerge: false, detailedMergeStatus: 'conflict' }], [{ autoMerge: true }]])('asks for no other reasons with %j', (change) => {
    renderDialog(change)
    expect(mocks.queries).not.toContainEqual(expect.objectContaining({ kind: 'mrMergeChecks' }))
  })

  it('shows what is merged and sends it once, with the chosen options', async () => {
    const { onClose, onMerge } = renderDialog({ draft: false })
    expect(screen.getByRole('dialog', { name: '!3 をマージ' })).toHaveTextContent('Add search')
    expect(screen.getByRole('dialog')).toHaveTextContent('feature → main')
    expect(screen.getByRole('dialog')).toHaveTextContent('aaaaaaaa')
    expect(screen.getByText('マージできます')).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: 'ソースブランチを削除' })).toBeChecked()
    fireEvent.click(screen.getByRole('checkbox', { name: 'コミットをスカッシュ' }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'マージコミットのメッセージを編集' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'マージコミットのメッセージ（任意）' }), { target: { value: 'Merge search' } })
    fireEvent.click(screen.getByRole('button', { name: 'マージする' }))
    await waitFor(() => expect(onMerge).toHaveBeenCalledWith({ autoMerge: false, mergeCommitMessage: 'Merge search', removeSourceBranch: true, sha: head, squash: true }))
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
    expect(onMerge).toHaveBeenCalledTimes(1)
  })

  it('sends a message for the squashed commit only while the commits are squashed', async () => {
    const { onMerge } = renderDialog()
    expect(screen.queryByRole('checkbox', { name: 'スカッシュコミットのメッセージを編集' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('checkbox', { name: 'コミットをスカッシュ' }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'スカッシュコミットのメッセージを編集' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'スカッシュコミットのメッセージ（任意）' }), { target: { value: 'Add search' } })
    onMerge.mockResolvedValue(false)
    fireEvent.click(screen.getByRole('button', { name: 'マージする' }))
    await waitFor(() => expect(onMerge).toHaveBeenLastCalledWith({ autoMerge: false, removeSourceBranch: true, sha: head, squash: true, squashCommitMessage: 'Add search' }))
    await waitFor(() => expect(screen.getByRole('checkbox', { name: 'コミットをスカッシュ' })).toBeEnabled())
    onMerge.mockResolvedValue(true)
    fireEvent.click(screen.getByRole('checkbox', { name: 'コミットをスカッシュ' }))
    fireEvent.click(screen.getByRole('button', { name: 'マージする' }))
    await waitFor(() => expect(onMerge).toHaveBeenLastCalledWith({ autoMerge: false, removeSourceBranch: true, sha: head, squash: false }))
  })

  it('stays open with the reason when GitLab refuses the merge', async () => {
    const { onClose, show } = renderDialog({}, { onMerge: vi.fn(async () => false) })
    // An error of an earlier write is not about this merge.
    show({}, { error: 'Earlier error' })
    expect(screen.queryByText('Earlier error')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'マージする' }))
    show({ detailedMergeStatus: 'conflict' }, { error: 'GitLab refused' })
    expect(await screen.findByText('GitLab refused')).toBeInTheDocument()
    expect(screen.getByText('コンフリクトがあります')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'マージする' })).toBeDisabled()
    expect(onClose).not.toHaveBeenCalled()
  })

  it('does not send a head that arrived while it was open', async () => {
    const { onClose, onMerge, onOpenChanges, show } = renderDialog()
    show({ headSha: 'b'.repeat(40) })
    expect(screen.getByText(/bbbbbbbb/u)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'マージする' })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: '変更を見る' }))
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(onOpenChanges).toHaveBeenCalledTimes(1)
    expect(onMerge).not.toHaveBeenCalled()
  })

  it('says so when the user has no part in the MR', () => {
    renderDialog({}, { outsider: true })
    expect(screen.getByText('あなたはこのMRの作成者・担当者・レビュアーではありません。')).toBeInTheDocument()
  })

  it('keeps a rejected merge message across remount and clears it on success', async () => {
    const request = { iid: '270' }
    const onMerge = vi.fn(async () => false)
    renderDialog(request, { onMerge })
    fireEvent.click(screen.getByRole('checkbox', { name: 'マージコミットのメッセージを編集' }))
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Ready for review' } })
    fireEvent.click(screen.getByRole('button', { name: 'マージする' }))
    await waitFor(() => expect(screen.getByRole('textbox')).toBeEnabled())
    expect(onMerge).toHaveBeenCalledOnce()
    cleanup()
    renderDialog(request)
    expect(screen.getByRole('textbox')).toHaveValue('Ready for review')
    fireEvent.click(screen.getByRole('button', { name: 'マージする' }))
    await waitFor(() => expect(screen.getByRole('textbox')).toHaveValue(''))
    cleanup()
    renderDialog(request)
    expect(screen.queryByRole('textbox')).toBeNull()
  })

  it('does not send a message written before editing was turned off', async () => {
    const { onMerge } = renderDialog()
    const edit = screen.getByRole('checkbox', { name: 'マージコミットのメッセージを編集' })
    fireEvent.click(edit)
    fireEvent.change(screen.getByRole('textbox', { name: 'マージコミットのメッセージ（任意）' }), { target: { value: 'Merge search' } })
    fireEvent.click(edit)
    fireEvent.click(screen.getByRole('button', { name: 'マージする' }))
    await waitFor(() => expect(onMerge).toHaveBeenCalledWith({ autoMerge: false, removeSourceBranch: true, sha: head, squash: false }))
  })

  it.each([
    ['draft_status', 'Readyにする', 'markReady'],
    ['need_rebase', 'リベース', 'rebase'],
    ['discussions_not_resolved', '議論へ移動', 'openDiscussion'],
    ['ci_must_pass', 'パイプラインを開く', 'openPipelines'],
    ['not_approved', '承認する', 'approve'],
    ['conflict', 'GitLabで開く', 'openInGitLab'],
  ])('offers the step for %s beside a merge it refuses, without the options, and closes for it', async (detailedMergeStatus, label, resolution) => {
    const { onClose, onResolve } = renderDialog({ detailedMergeStatus })
    expect(screen.getByRole('button', { name: 'マージする' })).toBeDisabled()
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: label }))
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(onResolve).toHaveBeenCalledWith(resolution)
  })

  it('does not offer approving to someone who cannot approve now', () => {
    renderDialog({ detailedMergeStatus: 'not_approved' }, { canApprove: false })
    expect(screen.queryByRole('button', { name: '承認する' })).not.toBeInTheDocument()
  })

  it('still lets a locked client go to another tab but not write', () => {
    renderDialog({ detailedMergeStatus: 'discussions_not_resolved' }, { disabled: true })
    expect(screen.getByRole('button', { name: '議論へ移動' })).toBeEnabled()
    cleanup()
    renderDialog({}, { disabled: true })
    expect(screen.getByRole('checkbox', { name: 'ソースブランチを削除' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'マージする' })).toBeDisabled()
  })

  it('offers no step while GitLab is still checking, and the merge once it has', () => {
    const { show } = renderDialog({ detailedMergeStatus: 'checking' })
    expect(screen.getByRole('button', { name: 'マージする' })).toBeDisabled()
    expect(screen.queryByRole('button', { name: 'GitLabで開く' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('checkbox', { name: 'コミットをスカッシュ' }))
    show({ detailedMergeStatus: 'mergeable' })
    expect(screen.getByRole('checkbox', { name: 'コミットをスカッシュ' })).toBeChecked()
    expect(screen.getByRole('button', { name: 'マージする' })).toBeEnabled()
  })

  it('sets auto-merge while the pipeline runs and keeps a squash the project always does', async () => {
    mocks.project = { squashOption: 'always' }
    const { onMerge } = renderDialog({ detailedMergeStatus: 'ci_still_running', forceRemoveSourceBranch: false, pipeline: { status: 'running', webUrl: '' } })
    expect(screen.queryByRole('button', { name: '今すぐマージ' })).not.toBeInTheDocument()
    const squash = screen.getByRole('checkbox', { name: 'コミットをスカッシュ' })
    expect(squash).toBeChecked()
    expect(squash).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: '自動マージを設定' }))
    await waitFor(() => expect(onMerge).toHaveBeenCalledWith({ autoMerge: true, removeSourceBranch: false, sha: head, squash: true }))
  })

  it('offers both auto-merge and merging now when either is possible', async () => {
    const { onMerge } = renderDialog({ pipeline: { status: 'running', webUrl: '' } })
    fireEvent.click(screen.getByRole('button', { name: '今すぐマージ' }))
    await waitFor(() => expect(onMerge).toHaveBeenCalledWith(expect.objectContaining({ autoMerge: false })))
  })

  it('shows how far behind the source branch is with a rebase', async () => {
    const { onResolve } = renderDialog({ divergedCommitsCount: 897 })
    expect(screen.getByText('ターゲットより897コミット遅れています')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'リベース' }))
    expect(onResolve).toHaveBeenCalledWith('rebase')
  })

  it('shows only the reason to someone who may not merge', () => {
    renderDialog({ canMerge: false })
    expect(screen.getByText('このMRをマージする権限がありません')).toBeInTheDocument()
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'マージする' })).not.toBeInTheDocument()
  })

  it('leaves rebase and canceling auto-merge to GitLab\'s refusal for someone who may not merge', async () => {
    const { onCancelAutoMerge, onResolve } = renderDialog({ autoMerge: true, canMerge: false, divergedCommitsCount: 2 })
    fireEvent.click(screen.getByRole('button', { name: 'リベース' }))
    expect(onResolve).toHaveBeenCalledWith('rebase')
    fireEvent.click(screen.getByRole('button', { name: '自動マージを取り消す' }))
    expect(onCancelAutoMerge).toHaveBeenCalled()
  })

  it('replaces the merge with its cancel once auto-merge is set', async () => {
    const { onCancelAutoMerge } = renderDialog({ autoMerge: true })
    expect(screen.queryByRole('button', { name: 'マージする' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '自動マージを取り消す' }))
    expect(onCancelAutoMerge).toHaveBeenCalled()
  })

  it('closes without sending', () => {
    const { onClose, onMerge } = renderDialog()
    fireEvent.click(screen.getByRole('button', { name: 'キャンセル' }))
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(onMerge).not.toHaveBeenCalled()
  })
})
