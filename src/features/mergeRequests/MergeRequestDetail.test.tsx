import { MaximizeProvider } from '../../app/shell/AppFrame'
import { ScreenReadinessContext } from '../../app/stack/context'
import { MarkdownLinkProvider } from '../../components/MarkdownLinks'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'

import { FeedbackContext, type NotifyOptions } from '../../components/feedbackContext'
import type { MergeRequest, Note } from '../../types/gitlab'

const detailMocks = vi.hoisted(() => {
  const currentUser = { id: '42', name: 'Reviewer', username: 'reviewer' }
  const position = { baseSha: 'base-abc', headSha: 'head-abc', newLine: 2, newPath: 'src/example.ts', oldLine: 2, oldPath: 'src/example.ts', positionType: 'text', startSha: 'start-abc' }
  const notes = [
    { id: '900', body: 'system-only history', author: { id: '99', name: 'Bot', username: 'bot' }, createdAt: '2026-01-01T00:00:00.000Z', system: true, resolvable: false, resolved: false, position: null },
    { id: '1001', body: '未読コメント', author: { id: '99', name: 'Colleague', username: 'colleague' }, createdAt: '2026-04-02T00:00:00.000Z', system: false, resolvable: false, resolved: false, position: null },
    { id: '1002', body: '位置コメント', author: { id: '99', name: 'Colleague', username: 'colleague' }, createdAt: '2026-04-03T00:00:00.000Z', system: false, resolvable: false, resolved: false, position },
  ]
  const discussion = { id: 'discussion-120', individualNote: false, notes }
  const mergeRequest = {
    id: '120', iid: '120', projectId: '7', title: 'Read-only integration sample', description: '', state: 'opened', webUrl: 'https://gitlab.com/group/project/-/merge_requests/120', author: { id: '99', name: 'Author', username: 'author' }, sourceBranch: 'feature', targetBranch: 'main', updatedAt: '2026-04-03T00:00:00.000Z', headSha: 'head-abc', diffRefs: { baseSha: 'base-abc', startSha: 'start-abc', headSha: 'head-abc' },
    reviewers: [currentUser],
  }
  const diff = { oldPath: 'src/example.ts', newPath: 'src/example.ts', diff: '@@ -1,3 +1,3 @@\n line one\n line two\n line three\n', newFile: false, deletedFile: false, renamedFile: false, tooLarge: false, collapsed: false }
  const session = { id: 'session-42', instanceUrl: 'https://gitlab.com', user: currentUser, serverVersion: '18.0' }
  return {
    commits: [] as { id: string; title: string }[],
    commitPages: undefined as Record<number, { id: string; title: string }[]> | undefined,
    diff,
    fileContent: null as string | null,
    /** Diff pages by page number, when a test needs more than the one file. */
    diffPages: null as Record<number, typeof diff[]> | null,
    /** A commit's diff pages by page number; without them a commit's diff is empty. */
    commitDiffPages: null as Record<number, typeof diff[]> | null,
    /** A commit diff page whose read has not come back yet, until it is cleared and `pageListeners` are called. */
    heldCommitDiffPage: null as number | null,
    pageListeners: new Set<() => void>(),
    discussion,
    drafts: [] as { id: string; body: string; discussionId: string | null; position: null }[],
    nextDraft: null as { id: string; body: string; discussionId: null; position: null } | null,
    mutationState: { error: null as Error | null, status: 'idle', unknownAction: null as { kind: string } | null },
    openUrlMock: vi.fn(async () => undefined),
    queryGitLabMock: vi.fn(),
    refreshKinds: [] as unknown[],
    /** A refresh that never comes back, as a slow network read. */
    holdRefresh: false,
    /** The thread a linked comment is in, read on its own. */
    linkedDiscussion: null as unknown,
    applyConfirmedMock: vi.fn(),
    discussions: { 1: [discussion] } as Record<number, typeof discussion[]>,
    flushComposerBuffersMock: vi.fn(),
    markReadMock: vi.fn(),
    mergeRequest,
    mutationRunMock: vi.fn(async () => false),
    uploadMock: vi.fn(async () => '[test.txt](https://gitlab.com/-/project/7/uploads/abc/test.txt)'),
    mutationDetailedMock: vi.fn(async (_action: unknown, _key?: string, execute?: () => Promise<void>) => {
      await execute?.()
      return { ok: true, status: 'success' }
    }),
    notifyWorkspaceMock: vi.fn(async () => undefined),
    position,
    queryCalls: [] as unknown[],
    recordRecentMock: vi.fn(),
    session,
    togglePinnedMock: vi.fn(),
    unreadIds: ['1001'],
    useComposerBufferMock: vi.fn(),
    versions: [
      { id: '3', headCommitSha: 'head-abc', baseCommitSha: 'base-abc', startCommitSha: 'start-abc', createdAt: '2026-04-03T00:00:00.000Z', state: 'collected', realSize: '1' },
      { id: '2', headCommitSha: 'b'.repeat(40), baseCommitSha: 'base-abc', startCommitSha: 'start-abc', createdAt: '2026-04-02T00:00:00.000Z', state: 'collected', realSize: '1' },
      { id: '1', headCommitSha: 'a'.repeat(40), baseCommitSha: 'base-abc', startCommitSha: 'start-abc', createdAt: '2026-04-01T00:00:00.000Z', state: 'collected', realSize: '1' },
    ],
    workspaceObserveMock: vi.fn(),
    users: [{ id: '50', name: 'Alice Example', username: 'alice' }],
    mrAwards: [] as unknown[],
    /** The people GitLab finds in the whole MR, for the editor of assignees and reviewers. */
    participants: [] as unknown[],
    noteAwards: [] as unknown[],
  }
})

vi.mock('../connections/connectionContext', async (importOriginal) => ({
  ...await importOriginal<object>(),
  useConnection: () => ({ session: detailMocks.session }),
}))

vi.mock('../shared/personalWorkspace', () => ({
  usePersonalWorkspace: () => ({
    isActivityRead: (_ref: unknown, _createdAt: string, commentId: string | null) => commentId !== null && !detailMocks.unreadIds.includes(commentId),
    isActivityUnread: () => false,
    isPinned: () => false,
    markActivityRead: vi.fn(),
    markRead: detailMocks.markReadMock,
    observe: detailMocks.workspaceObserveMock,
    recordRecent: detailMocks.recordRecentMock,
    rememberTab: vi.fn(),
    settings: { autoRefresh: false, notifyComments: false, notifyTodos: false, showActivity: true },
    togglePinned: detailMocks.togglePinnedMock,
    unreadIds: () => detailMocks.unreadIds,
  }),
}))

const localMocks = vi.hoisted(() => ({
  getLocalChanges: vi.fn(),
  getLocalRepository: vi.fn(),
  getLocalStatus: vi.fn(),
}))
vi.mock('../../lib/localRepository', async () => ({
  ...await vi.importActual<typeof import('../../lib/localRepository')>('../../lib/localRepository'),
  findLocalRepository: vi.fn(async () => ({ declined: false, repository: null })),
  getLocalChanges: localMocks.getLocalChanges,
  getLocalFile: vi.fn(() => new Promise(() => undefined)),
  getLocalRepository: localMocks.getLocalRepository,
  getLocalScanFolders: vi.fn(async () => []),
  getLocalStatus: localMocks.getLocalStatus,
  setLocalScanFolders: vi.fn(),
  pickLocalRepositoryFolder: vi.fn(),
  linkLocalRepository: vi.fn(),
  unlinkLocalRepository: vi.fn(),
}))

vi.mock('../../lib/notifications', () => ({ notifyWorkspace: detailMocks.notifyWorkspaceMock }))
vi.mock('../../lib/attachments', async () => ({
  ...await vi.importActual<typeof import('../../lib/attachments')>('../../lib/attachments'),
  uploadGitLabAttachment: detailMocks.uploadMock,
}))

vi.mock('../shared/useGitLabQuery', async () => {
  const { useCallback, useEffect, useState } = await import('react')
  const { fakeGitLabQueries } = await import('../../test/fakeGitLabQueries')
  const actual = await vi.importActual<typeof import('../shared/useGitLabQuery')>('../shared/useGitLabQuery')
  const mocked = {
  applyConfirmedGitLabChange: detailMocks.applyConfirmedMock,
  useGitLabQuery: (_sessionId: string | null, query: { kind: string; page?: number; search?: string } | null) => {
    // A refresh reads the query again, as the real hook does, so its snapshot gets a new time.
    const [fetchedAt, setFetchedAt] = useState(1)
    // A held page comes back when it is released.
    const [, setReleased] = useState(0)
    useEffect(() => {
      const listener = () => setReleased((count) => count + 1)
      detailMocks.pageListeners.add(listener)
      return () => { detailMocks.pageListeners.delete(listener) }
    }, [])
    detailMocks.queryCalls.push(query)
    let data: unknown = null
    if (query?.kind === 'mr') data = detailMocks.mergeRequest
    else if (query?.kind === 'discussions') data = detailMocks.discussions[query.page ?? 1] ?? []
    else if (query?.kind === 'diffs') data = detailMocks.diffPages?.[query.page ?? 1] ?? [detailMocks.diff]
    else if (query?.kind === 'file') data = detailMocks.fileContent === null ? null : { content: detailMocks.fileContent }
    else if (query?.kind === 'users') data = query.search === 'al' ? detailMocks.users : []
    else if (query?.kind === 'drafts') data = query.page === 2 && detailMocks.nextDraft ? [detailMocks.nextDraft] : detailMocks.drafts
    else if (query?.kind === 'commits') data = detailMocks.commitPages?.[query.page ?? 1] ?? detailMocks.commits
    else if (query?.kind === 'approvals') data = []
    else if (query?.kind === 'mrParticipants') data = detailMocks.participants
    else if (query?.kind === 'mrAwards') data = detailMocks.mrAwards
    else if (query?.kind === 'noteAwards') data = detailMocks.noteAwards
    else if (query?.kind === 'noteDiscussion') data = detailMocks.linkedDiscussion
    else if (query?.kind === 'mrPipelines') data = []
    else if (query?.kind === 'mrVersions') data = detailMocks.versions
    else if (query?.kind === 'versionCompare') data = [detailMocks.diff]
    else if (query?.kind === 'commitDiff' && detailMocks.commitDiffPages) data = detailMocks.commitDiffPages[query.page ?? 1] ?? []
    const refresh = useCallback(() => { if (query) { detailMocks.refreshKinds.push(query.kind); if (!detailMocks.holdRefresh) setFetchedAt((current) => current + 1) } }, [query])
    // A commit's changes without prepared pages stay unread, as a held page does.
    if (query?.kind === 'commitDiff' && (!detailMocks.commitDiffPages || detailMocks.heldCommitDiffPage === (query.page ?? 1))) return { data: null, error: null, loading: true, refreshing: false, refresh, snapshot: null, stale: false }
    const pages: Record<number, unknown> | undefined = query?.kind === 'drafts' && detailMocks.nextDraft ? { 2: detailMocks.nextDraft } : query?.kind === 'diffs' ? detailMocks.diffPages ?? undefined : query?.kind === 'commits' ? detailMocks.commitPages : query?.kind === 'discussions' ? detailMocks.discussions : query?.kind === 'commitDiff' ? detailMocks.commitDiffPages ?? undefined : undefined
    return {
      data,
      error: null,
      loading: false,
      refreshing: false,
      refresh,
      snapshot: query ? { data, source: 'network', nextPage: pages?.[(query.page ?? 1) + 1] ? (query.page ?? 1) + 1 : null, completeness: 'complete', fetchedAt } : null,
      stale: false,
    }
  },
  }
  return {
    ...mocked,
    gitLabQueryKey: actual.gitLabQueryKey,
    heldGitLabRead: actual.heldGitLabRead,
    // Starting a read puts it in the cache, where the hooks reading later pages find it; the fake reads answer it.
    prefetchGitLabQuery: (client: QueryClient, sessionId: string, query: Parameters<typeof actual.gitLabQueryKey>[1]) => { client.getQueryCache().build(client, { queryKey: actual.gitLabQueryKey(sessionId, query) }) },
    useGitLabQueries: fakeGitLabQueries(mocked.useGitLabQuery),
  }
})

vi.mock('../shared/useGitLabMutation', () => ({
  clearGitLabMutationStates: vi.fn(),
  runGitLabMutation: (_sessionId: string, _key: string, action: unknown) => detailMocks.mutationDetailedMock(action),
  useGitLabMutation: () => ({
    ...detailMocks.mutationState,
    isLocked: detailMocks.mutationState.status === 'unknown',
    isPending: false,
    reset: vi.fn(async () => true),
    retryLookup: vi.fn(async () => false),
    run: detailMocks.mutationRunMock,
    runDetailed: detailMocks.mutationDetailedMock,
  }),
}))

vi.mock('../../lib/gitlab', async () => ({
  ...await vi.importActual<typeof import('../../lib/gitlab')>('../../lib/gitlab'),
  openGitLabUrl: detailMocks.openUrlMock,
  queryGitLab: detailMocks.queryGitLabMock,
}))

/*
 * Detail tests keep the native composer store isolated while retaining its
 * hook shape. The workspace and notification boundary above are no-op mocks.
 */
vi.mock('../../components/useComposerBuffer', async () => {
  const actual = await vi.importActual<typeof import('../../components/useComposerBuffer')>('../../components/useComposerBuffer')
  return { ...actual, flushComposerBuffers: detailMocks.flushComposerBuffersMock, useComposerBuffer: detailMocks.useComposerBufferMock }
})

import { renderWithQueries } from '../../test/renderWithQueries'
import { clearEditorSessions } from '../../components/editorSession'
import { FeedbackProvider } from '../../components/Feedback'
import { BufferedReviewComposer } from './BufferedReviewComposer'
import { MergeRequestDetail } from './MergeRequestDetail'
import { keyMapWrapper } from '../../test/WithKeyMap'

describe('BufferedReviewComposer', () => {
  beforeEach(() => {
    detailMocks.flushComposerBuffersMock.mockReset()
    detailMocks.useComposerBufferMock.mockReset().mockReturnValue({
      body: '保持する本文',
      change: vi.fn(),
      discard: vi.fn(),
      error: null,
      persistenceStatus: 'saved',
    })
    detailMocks.markReadMock.mockReset()
    detailMocks.mutationRunMock.mockReset().mockResolvedValue(false)
    detailMocks.uploadMock.mockClear()
    detailMocks.mutationDetailedMock.mockClear()
    detailMocks.notifyWorkspaceMock.mockReset()
    detailMocks.queryCalls.length = 0
    detailMocks.recordRecentMock.mockReset()
    detailMocks.workspaceObserveMock.mockReset()
  })

  it('keeps the body and avoids a mutation when flushing the buffer fails', async () => {
    detailMocks.flushComposerBuffersMock.mockResolvedValue(false)
    const onSubmitComment = vi.fn(async () => true)
    renderWithQueries(<BufferedReviewComposer bufferKey="composer-key" onCancelReply={() => undefined} onClearPosition={() => undefined} onSaveDraft={async () => true} onSubmitComment={onSubmitComment} />)

    fireEvent.click(screen.getByRole('button', { name: 'コメントを投稿' }))
    await waitFor(() => expect(detailMocks.flushComposerBuffersMock).toHaveBeenCalledWith('composer-key'))

    expect(onSubmitComment).not.toHaveBeenCalled()
    expect(screen.getByRole('textbox', { name: 'コメント本文' })).toHaveValue('保持する本文')
    expect(screen.getByRole('alert')).toHaveTextContent('入力の保存を確認できないため、投稿を停止しました。')
  })

  it('reads the MR again from GitLab when it opens, even when its data was just read', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } })
    const reads: string[] = []
    const keyOf = (projectId: string, iid: string) => ['gitlab', detailMocks.session.id, { kind: 'discussions', projectId, iid, page: 1 }]
    const Reader = ({ projectId, iid }: { projectId: string; iid: string }) => {
      useQuery({ queryKey: keyOf(projectId, iid), queryFn: async () => { reads.push(`${projectId}:${iid}`); return reads.length } })
      return null
    }
    const { projectId, iid } = detailMocks.mergeRequest
    client.setQueryData(keyOf(projectId, iid), 0)
    client.setQueryData(keyOf(projectId, `${iid}0`), 0)

    render(
      <QueryClientProvider client={client}>
        <Reader iid={iid} projectId={projectId} />
        <Reader iid={`${iid}0`} projectId={projectId} />
        <MergeRequestDetail initialMergeRequest={detailMocks.mergeRequest as MergeRequest} onBack={() => undefined} />
      </QueryClientProvider>,
    )

    // Only this MR's reads, though fresh; another MR's are left alone.
    await waitFor(() => expect(reads).toEqual([`${projectId}:${iid}`]))
  })

  it('wires read-only MR discussion, unread marking, position navigation, and mention lookup', async () => {
    detailMocks.useComposerBufferMock.mockImplementation(() => {
      const [body, setBody] = useState('**保持する本文**\n\n@al')
      return { body, change: setBody, discard: vi.fn(), error: null, persistenceStatus: 'saved' }
    })
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })

    render(
      <QueryClientProvider client={client}>
        <MergeRequestDetail initialMergeRequest={detailMocks.mergeRequest as MergeRequest} onBack={() => undefined} />
      </QueryClientProvider>,
    )
    fireEvent.click(screen.getByRole('tab', { name: /議論/u }))

    expect(await screen.findByText('位置コメント')).toBeInTheDocument()
    expect(screen.queryByText('system-only history')).not.toBeInTheDocument()
    expect(screen.getByText('新着')).toBeInTheDocument()
    expect(screen.getByText(/!120/u)).toBeInTheDocument()

    fireEvent.click(await screen.findByRole('button', { name: '読み込み済みを既読' }))
    expect(detailMocks.markReadMock).toHaveBeenCalledWith({ projectId: '7', iid: '120' }, [
      expect.objectContaining({ id: '1001' }),
      expect.objectContaining({ id: '1002' }),
    ])
    expect(detailMocks.markReadMock.mock.calls[0][1]).toHaveLength(2)
    expect(detailMocks.markReadMock.mock.calls[0][1].some((note: Note) => note.system)).toBe(false)

    const textbox = screen.getByRole('textbox', { name: 'コメント本文' }) as HTMLTextAreaElement
    textbox.setSelectionRange(textbox.value.length, textbox.value.length)
    fireEvent.click(textbox)
    await waitFor(() => expect(screen.getByRole('option', { name: /@alice$/u })).toBeInTheDocument())
    fireEvent.click(screen.getByRole('option', { name: /@alice$/u }))
    expect(screen.getByRole('textbox', { name: 'コメント本文' })).toHaveValue('**保持する本文**\n\n@alice ')
    expect(detailMocks.queryCalls).toContainEqual({ kind: 'users', page: 1, search: 'al' })

    fireEvent.click(screen.getByRole('button', { name: '差分へ移動: src/example.ts:2' }))
    // The changes open on the line of the comment. It is looked for by its marker and its button within it: a role
    // looked up over the whole MR screen takes most of a second in jsdom, and findBy looks again on every change.
    const selectedLine = await waitFor(() => {
      const line = document.querySelector<HTMLElement>('[data-testid="diff-line"][data-selected="true"]')
      expect(line).not.toBeNull()
      return line!
    })
    // The line is drawn while the tab before is still on screen, and gets the focus once its own tab is shown.
    await waitFor(() => expect(selectedLine).toHaveFocus())
    const diffComment = within(selectedLine).getByRole('button', { name: 'src/example.tsの2行目にコメント' })
    expect(detailMocks.queryCalls).toContainEqual(expect.objectContaining({ kind: 'diffs', iid: '120', projectId: '7' }))

    // The line comment editor opens right under the line, staying on the changes tab.
    diffComment.focus()
    const focusLineButton = vi.spyOn(diffComment, 'focus')
    fireEvent.click(diffComment)
    const editor = await screen.findByRole('region', { name: 'レビューコメント入力' })
    expect(within(editor).getByText('src/example.ts:2 にコメント')).toBeInTheDocument()
    expect(editor.closest('[data-diff-threads]')?.previousElementSibling?.textContent).toContain('line two')
    expect(screen.getByRole('tab', { name: '変更' })).toHaveAttribute('aria-selected', 'true')
    fireEvent.click(within(editor).getByRole('button', { name: '閉じる' }))
    expect(screen.queryByRole('region', { name: 'レビューコメント入力' })).not.toBeInTheDocument()
    // Focus goes back to the line button that opened the editor, without scrolling to it.
    await waitFor(() => expect(diffComment).toHaveFocus())
    expect(focusLineButton).toHaveBeenCalledWith({ preventScroll: true })
    expect(detailMocks.mutationRunMock).not.toHaveBeenCalled()
    expect(detailMocks.notifyWorkspaceMock).not.toHaveBeenCalled()
  })

  it('replaces the reviewers with the selected users and the reviewers it last saw', async () => {
    detailMocks.useComposerBufferMock.mockReturnValue({ body: '', change: vi.fn(), discard: vi.fn(), error: null, persistenceStatus: 'saved' })
    detailMocks.mutationRunMock.mockResolvedValue(true)
    // Assigned rather than reviewing, so adding yourself as a reviewer is offered.
    const involved = detailMocks.mergeRequest
    detailMocks.mergeRequest = { ...involved, assignees: [detailMocks.session.user], reviewers: [] } as typeof involved
    onTestFinished(() => { detailMocks.mergeRequest = involved })
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(
      <QueryClientProvider client={client}>
        <MergeRequestDetail initialMergeRequest={detailMocks.mergeRequest as MergeRequest} onBack={() => undefined} />
      </QueryClientProvider>,
    )

    fireEvent.click(await screen.findByRole('button', { name: 'レビュアーを変更' }))
    const dialog = await screen.findByRole('dialog', { name: 'レビュアーを変更' })
    expect(within(dialog).getByRole('button', { name: '変更する' })).toBeDisabled()
    fireEvent.click(within(dialog).getByRole('button', { name: '自分を追加' }))
    fireEvent.input(within(dialog).getByRole('combobox', { name: 'レビュアー' }), { inputType: 'insertText', target: { value: 'al' } })
    fireEvent.click(await screen.findByRole('option', { name: /Alice Example/u }))
    fireEvent.click(within(dialog).getByRole('button', { name: '変更する' }))

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(detailMocks.mutationRunMock).toHaveBeenCalledWith({ expectedUserIds: [], iid: '120', kind: 'setReviewers', projectId: '7', userIds: ['42', '50'] }, undefined)
  })

  it.each([true, false])('uploads to the current MR only after input is saved (flush=%s)', async (saved) => {
    detailMocks.useComposerBufferMock.mockImplementation(() => {
      const [body, change] = useState('keep text')
      return { body, change, discard: vi.fn(), error: null, persistenceStatus: 'saved' }
    })
    detailMocks.flushComposerBuffersMock.mockResolvedValue(saved)
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(<QueryClientProvider client={client}><MergeRequestDetail initialMergeRequest={detailMocks.mergeRequest as MergeRequest} onBack={() => undefined} /></QueryClientProvider>, { wrapper: keyMapWrapper() })
    fireEvent.click(screen.getByRole('tab', { name: /議論/u }))
    const input = await screen.findByLabelText('添付ファイルを選択')
    const file = new File(['test'], 'test.txt', { type: 'text/plain' })
    fireEvent.change(input, { target: { files: [file] } })
    if (saved) {
      await waitFor(() => expect(detailMocks.uploadMock).toHaveBeenCalledWith({ file, iid: '120', projectId: '7', sessionId: 'session-42' }))
      expect(detailMocks.mutationDetailedMock).toHaveBeenCalledWith({ kind: 'uploadAttachment', projectId: '7', iid: '120', fileName: 'test.txt' }, undefined, expect.any(Function))
      await waitFor(() => expect((screen.getByRole('textbox', { name: 'コメント本文' }) as HTMLTextAreaElement).value).toContain('[test.txt]'))
      expect((screen.getByRole('textbox', { name: 'コメント本文' }) as HTMLTextAreaElement).value).toContain('keep text')
    } else {
      await screen.findByText('入力の保存を確認できないため、添付を停止しました。')
      expect(detailMocks.uploadMock).not.toHaveBeenCalled()
      expect(detailMocks.mutationDetailedMock).not.toHaveBeenCalled()
    }
  })

  it('leads from the description through the discussion on one page', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(<QueryClientProvider client={client}><MergeRequestDetail initialMergeRequest={detailMocks.mergeRequest as MergeRequest} onBack={() => undefined} startAtDescription /></QueryClientProvider>, { wrapper: keyMapWrapper() })
    const tabs = screen.getAllByRole('tab')
    expect(tabs).toHaveLength(3)
    expect(tabs[0]).toHaveAccessibleName(/^議論/u)
    expect(tabs[0]).toHaveAttribute('aria-selected', 'true')
    const thread = (await screen.findAllByRole('article'))[0]
    const page = [screen.getByRole('button', { name: '説明を編集' }), thread, screen.getByRole('textbox', { name: 'コメント本文' })]
    for (const [at, part] of page.slice(1).entries()) expect(page[at].compareDocumentPosition(part) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    // The description is on screen, so nothing offers it, and D has nothing to pull down. Another tab does.
    expect(screen.queryByRole('button', { name: '説明' })).not.toBeInTheDocument()
    fireEvent.keyDown(window, { key: 'd' })
    expect(screen.queryByRole('complementary', { name: 'MRの説明' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('tab', { name: '変更' }))
    expect(screen.getByRole('button', { name: '説明' })).toBeInTheDocument()
  })

  it('draws the threads once the description is on screen, so they do not hold it back', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const page = (held: boolean) => <QueryClientProvider client={client}><ScreenReadinessContext value={held ? () => () => undefined : null}><MergeRequestDetail initialMergeRequest={detailMocks.mergeRequest as MergeRequest} onBack={() => undefined} startAtDescription /></ScreenReadinessContext></QueryClientProvider>
    const { rerender } = render(page(true))
    expect(await screen.findByRole('button', { name: '説明を編集' })).toBeInTheDocument()
    expect(screen.queryByRole('article')).not.toBeInTheDocument()
    rerender(page(false))
    expect((await screen.findAllByRole('article')).length).toBeGreaterThan(0)
    // The next time the screen is held back, for a tab of its own, they stay.
    rerender(page(true))
    expect(screen.getAllByRole('article').length).toBeGreaterThan(0)
  })

  it('offers the description once it has left the screen, and puts the one pulled down away when it is back', async () => {
    const watched = new Map<Element, (entries: Array<{ boundingClientRect: DOMRect; isIntersecting: boolean }>) => void>()
    vi.stubGlobal('IntersectionObserver', class {
      private report: Parameters<typeof watched.set>[1]
      constructor(report: Parameters<typeof watched.set>[1]) { this.report = report }
      observe(target: Element) { watched.set(target, this.report) }
      unobserve() {}
      disconnect() {}
    })
    onTestFinished(() => { vi.unstubAllGlobals() })
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(<QueryClientProvider client={client}><MergeRequestDetail initialMergeRequest={detailMocks.mergeRequest as MergeRequest} onBack={() => undefined} startAtDescription /></QueryClientProvider>, { wrapper: keyMapWrapper() })
    await screen.findAllByRole('article')
    expect(screen.queryByRole('button', { name: '説明' })).not.toBeInTheDocument()
    const edit = screen.getByRole('button', { name: '説明を編集' })
    const report = [...watched].find(([target]) => target.contains(edit))![1]
    const scrolled = (isIntersecting: boolean, height = 200) => act(() => report([{ boundingClientRect: new DOMRect(0, 0, 0, height), isIntersecting }]))
    // Hidden behind another tab it has no size, which is not the reader scrolling past it.
    scrolled(false, 0)
    expect(screen.queryByRole('button', { name: '説明' })).not.toBeInTheDocument()
    scrolled(false)
    fireEvent.click(await screen.findByRole('button', { name: '説明' }))
    expect(screen.getByRole('complementary', { name: 'MRの説明' })).toBeInTheDocument()
    scrolled(true)
    await waitFor(() => expect(screen.queryByRole('complementary', { name: 'MRの説明' })).not.toBeInTheDocument())
    expect(screen.queryByRole('button', { name: '説明' })).not.toBeInTheDocument()
  })

  it('opens the reply editor inside the thread and sends a reply to that thread', async () => {
    detailMocks.useComposerBufferMock.mockImplementation((key: string) => {
      const [body, setBody] = useState(key.includes('discussion-120') ? '返信本文' : '新規コメント本文')
      return { body, change: setBody, discard: vi.fn(), error: null, persistenceStatus: 'saved' }
    })
    detailMocks.flushComposerBuffersMock.mockResolvedValue(true)
    detailMocks.mutationRunMock.mockResolvedValue(true)
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(
      <QueryClientProvider client={client}>
        <MergeRequestDetail initialMergeRequest={detailMocks.mergeRequest as MergeRequest} onBack={() => undefined} />
      </QueryClientProvider>,
    )
    fireEvent.click(screen.getByRole('tab', { name: /議論/u }))

    fireEvent.click(await screen.findByRole('button', { name: '返信' }))
    const thread = screen.getByText('位置コメント').closest('article') as HTMLElement
    const reply = within(thread).getByRole('textbox', { name: 'コメント本文' })
    expect(reply).toHaveValue('返信本文')
    await waitFor(() => expect(reply).toHaveFocus())
    expect(screen.getAllByRole('textbox', { name: 'コメント本文' }).find((box) => !thread.contains(box))).toHaveValue('新規コメント本文')

    fireEvent.click(within(thread).getByRole('button', { name: '返信' }))
    await waitFor(() => expect(detailMocks.mutationRunMock).toHaveBeenCalledWith({ body: '返信本文', discussionId: 'discussion-120', iid: '120', kind: 'reply', projectId: '7' }, expect.any(String)))
    await waitFor(() => expect(within(thread).queryByRole('textbox', { name: 'コメント本文' })).not.toBeInTheDocument())
  })
})

describe('MergeRequestDetail tabs and description', () => {
  afterEach(() => clearEditorSessions())
  beforeEach(() => {
    detailMocks.useComposerBufferMock.mockReset().mockReturnValue({ body: '', change: vi.fn(), discard: vi.fn(), error: null, persistenceStatus: 'saved' })
    detailMocks.mutationRunMock.mockReset().mockResolvedValue(true)
    detailMocks.queryCalls.length = 0
  })

  function renderDetail(initialTab: 'discussion' | 'changes' | 'pipelines', onTabChange = vi.fn()) {
    function Harness() {
      const [tab, setTab] = useState(initialTab)
      return <MergeRequestDetail initialMergeRequest={detailMocks.mergeRequest as MergeRequest} onBack={() => undefined} onTabChange={(next) => { onTabChange(next); setTab(next) }} tab={tab} />
    }
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(<QueryClientProvider client={client}><Harness /></QueryClientProvider>, { wrapper: keyMapWrapper() })
    return onTabChange
  }

  it('does not read a deleted file at the head, where it is not', async () => {
    detailMocks.diffPages = { 1: [detailMocks.diff, { ...detailMocks.diff, deletedFile: true, diff: '@@ -1 +0,0 @@\n-gone\n', newPath: 'src/gone.ts', oldPath: 'src/gone.ts' }] }
    onTestFinished(() => { detailMocks.diffPages = null })
    renderDetail('changes')
    await waitFor(() => expect(document.querySelector('[data-diff-rows]')).not.toBeNull())
    fireEvent.click(screen.getByRole('button', { name: 'ファイル全体' }))
    await waitFor(() => expect(document.querySelector('[data-diff-rows]')).toBeNull())
    fireEvent.keyDown(document.body, { key: ']' })
    await waitFor(() => expect(document.querySelector('[data-diff-body]')?.textContent).toContain('gone'))
    expect(detailMocks.queryCalls).not.toContainEqual(expect.objectContaining({ kind: 'file', path: 'src/gone.ts' }))
  })

  it('keeps the diff already read in place while a comment is followed into it', async () => {
    renderDetail('changes')
    const shown = await waitFor(() => {
      const rows = document.querySelector<HTMLElement>('[data-diff-rows]')
      expect(rows).not.toBeNull()
      return rows!
    })
    fireEvent.click(screen.getByRole('tab', { name: /^議論/u }))
    fireEvent.click(await screen.findByRole('button', { name: '差分へ移動: src/example.ts:2' }, { timeout: 5_000 }))
    await waitFor(() => expect(document.querySelector('[data-testid="diff-line"][data-selected="true"]')).not.toBeNull())
    // A skeleton in between would have drawn the diff anew.
    expect(shown.isConnected).toBe(true)
  })

  it('renders changed Markdown files on opening, while keeping the raw diff accessible', async () => {
    const originalDiff = detailMocks.diff
    detailMocks.diff = {
      ...originalDiff,
      oldPath: 'docs/guide.md',
      newPath: 'docs/guide.md',
      diff: '@@ -1,1 +1,1 @@\n-# Previous\n+# Rendered MR Markdown\n',
    }
    detailMocks.fileContent = '# Rendered MR Markdown\n\n**Important**'
    onTestFinished(() => { detailMocks.diff = originalDiff; detailMocks.fileContent = null })
    renderDetail('changes')
    const preview = await screen.findByRole('region', { name: 'Markdown差分プレビュー' })
    expect(within(preview).getByRole('heading', { name: 'Rendered MR Markdown' })).toBeInTheDocument()
    expect(within(preview).getByRole('heading', { name: 'Previous' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '差分' })).toHaveAttribute('aria-pressed', 'true')
    expect(detailMocks.queryCalls).not.toContainEqual(expect.objectContaining({ kind: 'file' }))
    expect(screen.queryByText('Important')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Markdown差分のソースを表示' }))
    expect(screen.queryByRole('region', { name: 'Markdown差分プレビュー' })).not.toBeInTheDocument()
    expect(screen.getAllByTestId('diff-line')).toHaveLength(2)
    fireEvent.click(screen.getByRole('button', { name: 'Markdown差分をプレビュー表示' }))
    expect(screen.getByRole('region', { name: 'Markdown差分プレビュー' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'ファイル全体' }))
    expect(screen.getByRole('button', { name: 'ファイル全体' })).toHaveAttribute('aria-pressed', 'true')
    expect(detailMocks.queryCalls).toContainEqual(expect.objectContaining({ kind: 'file', path: 'docs/guide.md', projectId: '7' }))
    expect(screen.getByText('Important')).toBeInTheDocument()
  })

  it('shows line comments under their diff line and opens the thread in the discussion tab', async () => {
    const onTabChange = renderDetail('changes')

    const thread = await screen.findByRole('article', { name: 'Colleagueのスレッド' })
    expect(within(thread).getByText('位置コメント')).toBeInTheDocument()
    // The thread sits right after the commented line (line two).
    expect(thread.closest('[data-diff-threads]')?.previousElementSibling?.textContent).toContain('line two')

    fireEvent.click(within(thread).getByRole('button', { name: '議論タブで表示' }))
    expect(onTabChange).toHaveBeenCalledWith('discussion')
    expect(await screen.findByRole('textbox', { name: 'コメント本文' })).toBeInTheDocument()
  })

  it('reports tab changes to the caller so they can be kept in history', async () => {
    const onTabChange = renderDetail('discussion')
    fireEvent.click(await screen.findByRole('tab', { name: '変更' }))
    expect(onTabChange).toHaveBeenLastCalledWith('changes')
    expect(screen.getByRole('tab', { name: '変更' })).toHaveAttribute('aria-selected', 'true')
  })

  it('pulls the description down over the tab, and puts it away with a click below it or Esc before leaving the MR', async () => {
    const onBack = vi.fn()
    function Harness() {
      const [tab, setTab] = useState<'discussion' | 'changes' | 'pipelines'>('discussion')
      return <MergeRequestDetail initialMergeRequest={detailMocks.mergeRequest as MergeRequest} onBack={onBack} onTabChange={setTab} tab={tab} />
    }
    detailMocks.mergeRequest.description = '横で読む説明'
    onTestFinished(() => { detailMocks.mergeRequest.description = '' })
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(<QueryClientProvider client={client}><Harness /></QueryClientProvider>, { wrapper: keyMapWrapper() })
    const toggle = await screen.findByRole('button', { name: '説明' })
    expect(toggle).toHaveAttribute('aria-pressed', 'false')

    fireEvent.click(toggle)
    const panel = screen.getByRole('complementary', { name: 'MRの説明' })
    expect(within(panel).getByText('横で読む説明')).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: /議論/u })).toHaveAttribute('aria-selected', 'true')
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.queryByRole('complementary', { name: 'MRの説明' })).not.toBeInTheDocument()

    // Clicked in the discussion under it, it goes; a control there is for using, and leaves it.
    fireEvent.click(toggle)
    fireEvent.click(screen.getByRole('textbox', { name: 'コメント本文' }))
    fireEvent.click(within(screen.getByRole('complementary', { name: 'MRの説明' })).getByText('横で読む説明'))
    expect(screen.getByRole('complementary', { name: 'MRの説明' })).toBeInTheDocument()
    fireEvent.click(screen.getByText('位置コメント'))
    expect(screen.queryByRole('complementary', { name: 'MRの説明' })).not.toBeInTheDocument()

    // D toggles it; another tab puts it away, and pulls it down over itself.
    fireEvent.keyDown(window, { key: 'd' })
    expect(screen.getByRole('complementary', { name: 'MRの説明' })).toBeInTheDocument()
    fireEvent.keyDown(window, { key: 'd' })
    expect(screen.queryByRole('complementary', { name: 'MRの説明' })).not.toBeInTheDocument()
    fireEvent.keyDown(window, { key: 'd' })
    fireEvent.click(screen.getByRole('tab', { name: '変更' }))
    expect(screen.queryByRole('complementary', { name: 'MRの説明' })).not.toBeInTheDocument()

    // Editing happens at the description's own place.
    fireEvent.click(screen.getByRole('button', { name: '説明' }))
    fireEvent.click(within(screen.getByRole('complementary', { name: 'MRの説明' })).getByRole('button', { name: '説明を編集' }))
    expect(screen.queryByRole('complementary', { name: 'MRの説明' })).not.toBeInTheDocument()
    expect(screen.getByRole('tab', { name: /議論/u })).toHaveAttribute('aria-selected', 'true')
    expect(await screen.findByRole('textbox', { name: '説明を編集' })).toBeInTheDocument()
    expect(onBack).not.toHaveBeenCalled()
  })

  it('saves the edited description together with the description it replaced', async () => {
    renderDetail('discussion')
    fireEvent.click(await screen.findByRole('button', { name: '説明を編集' }))
    expect(screen.getByRole('button', { name: '保存' })).toBeDisabled()
    fireEvent.change(screen.getByRole('textbox', { name: '説明を編集' }), { target: { value: '## 変更点\n\n説明を追加' } })
    fireEvent.click(screen.getByRole('button', { name: '保存' }))

    await waitFor(() => expect(detailMocks.mutationRunMock).toHaveBeenCalledWith({ description: '## 変更点\n\n説明を追加', expectedDescription: '', iid: '120', kind: 'setDescription', projectId: '7' }, undefined))
    await waitFor(() => expect(screen.queryByRole('textbox', { name: '説明を編集' })).not.toBeInTheDocument())
    // The saved text is written into the shown MR at once, not after GitLab is read again.
    const [, , mrQuery, change] = detailMocks.applyConfirmedMock.mock.calls.at(-1) as [unknown, string, { kind: string }, (mergeRequest: { description: string; title: string }) => { description: string; title: string }]
    expect(mrQuery).toEqual({ iid: '120', kind: 'mr', projectId: '7' })
    expect(change({ description: '', title: 'MR' })).toEqual({ description: '## 変更点\n\n説明を追加', title: 'MR' })
  })

  it('edits the title in place, keeping it a Draft', async () => {
    const original = detailMocks.mergeRequest
    detailMocks.mergeRequest = { ...original, draft: true, title: 'Draft: Add search' } as typeof original
    try {
      renderDetail('discussion')
      const heading = await screen.findByRole('heading', { level: 1, name: 'Add search' })
      expect(heading).not.toHaveTextContent('Draft:')
      fireEvent.click(screen.getByRole('button', { name: 'タイトルを編集' }))
      const field = screen.getByRole('textbox', { name: 'タイトル' })
      expect(field).toHaveFocus()
      expect(field).toHaveValue('Add search')
      expect(screen.getByRole('button', { name: '保存' })).toBeDisabled()

      // Enter that confirms an IME conversion does not save, and Esc puts the edit away without leaving the MR.
      fireEvent.change(field, { target: { value: 'Add search 変換' } })
      fireEvent.keyDown(field, { isComposing: true, key: 'Enter' })
      expect(detailMocks.mutationRunMock).not.toHaveBeenCalled()
      fireEvent.keyDown(field, { key: 'Escape' })
      expect(screen.queryByRole('textbox', { name: 'タイトル' })).not.toBeInTheDocument()
      expect(screen.getByRole('heading', { level: 1, name: 'Add search' })).toHaveFocus()

      fireEvent.click(screen.getByRole('button', { name: 'タイトルを編集' }))
      fireEvent.change(screen.getByRole('textbox', { name: 'タイトル' }), { target: { value: ' Add fast search ' } })
      fireEvent.keyDown(screen.getByRole('textbox', { name: 'タイトル' }), { key: 'Enter' })
      await waitFor(() => expect(detailMocks.mutationRunMock).toHaveBeenCalledWith({ expectedTitle: 'Draft: Add search', iid: '120', kind: 'setTitle', projectId: '7', title: 'Draft: Add fast search' }, undefined))
      await waitFor(() => expect(screen.queryByRole('textbox', { name: 'タイトル' })).not.toBeInTheDocument())
    } finally {
      detailMocks.mergeRequest = original
    }
  })

  it.each(['beside the description', 'in the sheet over another tab'])('changes the labels and the milestone %s', async (place) => {
    const sheet = place !== 'beside the description'
    renderDetail(sheet ? 'changes' : 'discussion')
    if (sheet) fireEvent.click(await screen.findByRole('button', { name: '説明' }))
    const area = within(sheet ? await screen.findByRole('complementary', { name: 'MRの説明' }) : document.body)
    fireEvent.click(await area.findByRole('button', { name: 'マイルストーンを変更' }))
    fireEvent.click(within(await screen.findByRole('dialog', { name: 'マイルストーンを変更' })).getByRole('button', { name: 'キャンセル' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    fireEvent.click(area.getByRole('button', { name: 'ラベルを編集' }))
    expect(await screen.findByRole('dialog', { name: 'ラベルを編集' })).toBeInTheDocument()
  })

  it('asks a reviewer for a new review beside the description and shows the merge state in the header', async () => {
    const original = detailMocks.mergeRequest
    detailMocks.mergeRequest = { ...original, canMerge: true, detailedMergeStatus: 'discussions_not_resolved', milestone: { dueDate: null, id: '4', state: 'active', title: 'v0.9', webUrl: null }, projectPath: 'group/project', reviewers: [{ id: '50', name: 'Alice Example', username: 'alice' }, detailMocks.session.user] } as typeof original
    globalThis.confirm = vi.fn(() => true)
    try {
      renderDetail('discussion')
      const status = await screen.findByRole('button', { name: '未解決のスレッドがあります' })
      fireEvent.click(status)
      expect(within(await screen.findByRole('dialog', { name: '!120 をマージ' })).getByRole('button', { name: '議論へ移動' })).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: 'キャンセル' }))
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
      expect(screen.getByText('v0.9')).toBeInTheDocument()
      // Only other reviewers can be asked again.
      expect(screen.queryByRole('button', { name: 'Reviewerさんにレビューを再依頼' })).not.toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: 'Alice Exampleさんにレビューを再依頼' }))
      await waitFor(() => expect(detailMocks.mutationRunMock).toHaveBeenCalledWith({ iid: '120', kind: 'rerequestReview', projectId: '7', projectPath: 'group/project', userId: '50' }, undefined))
    } finally {
      detailMocks.mergeRequest = original
    }
  })
})

describe('line comments from the diff', () => {
  beforeEach(() => {
    detailMocks.useComposerBufferMock.mockReset().mockImplementation(() => {
      const [body, change] = useState('行への指摘')
      return { body, change, discard: vi.fn(), error: null, persistenceStatus: 'saved' }
    })
    detailMocks.flushComposerBuffersMock.mockReset().mockResolvedValue(true)
    detailMocks.mutationRunMock.mockReset().mockResolvedValue(true)
  })

  it.each([
    ['コメントを投稿', 'comment'],
    ['レビューに追加', 'saveDraft'],
  ] as const)('sends the line comment with %s and then closes the editor so the next comment is not on that line', async (button, kind) => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(<QueryClientProvider client={client}><MergeRequestDetail initialMergeRequest={detailMocks.mergeRequest as MergeRequest} onBack={() => undefined} tab="changes" onTabChange={vi.fn()} /></QueryClientProvider>, { wrapper: keyMapWrapper() })

    fireEvent.click(await screen.findByRole('button', { name: 'src/example.tsの2行目にコメント' }))
    const editor = await screen.findByRole('region', { name: 'レビューコメント入力' })
    fireEvent.click(within(editor).getByRole('button', { name: button }))

    await waitFor(() => expect(detailMocks.mutationRunMock).toHaveBeenCalledWith(expect.objectContaining({ body: '行への指摘', kind, position: expect.objectContaining({ newLine: 2, newPath: 'src/example.ts', headSha: 'head-abc' }) }), expect.any(String)))
    await waitFor(() => expect(screen.queryByRole('region', { name: 'レビューコメント入力' })).not.toBeInTheDocument())
  })

  it.each([['/approve', true], ['src/a.tsの/bを見てください', false]] as const)('reads the MR and its approvals again after a comment only when it can hold a quick action (%s)', async (text, read) => {
    detailMocks.useComposerBufferMock.mockReturnValue({ body: text, change: vi.fn(), discard: vi.fn(), error: null, persistenceStatus: 'saved' })
    renderWithQueries(<MergeRequestDetail initialMergeRequest={detailMocks.mergeRequest as MergeRequest} onBack={() => undefined} tab="changes" onTabChange={vi.fn()} />, { wrapper: keyMapWrapper() })
    fireEvent.click(await screen.findByRole('button', { name: 'src/example.tsの2行目にコメント' }))
    const editor = await screen.findByRole('region', { name: 'レビューコメント入力' })
    detailMocks.refreshKinds.length = 0
    fireEvent.click(within(editor).getByRole('button', { name: 'コメントを投稿' }))
    await waitFor(() => expect(screen.queryByRole('region', { name: 'レビューコメント入力' })).not.toBeInTheDocument())
    expect(detailMocks.refreshKinds.includes('mr') && detailMocks.refreshKinds.includes('approvals')).toBe(read)
  })

  it.each([
    ['one person', '@alice 確認お願いします', '@alice を設定', ['50']],
    ['two people', '@alice @colleague', '2人から選ぶ…', ['50', '99']],
  ])('offers to set %s mentioned in a posted comment as reviewers of the own MR', async (_case, body, button, userIds) => {
    const original = detailMocks.mergeRequest
    detailMocks.mergeRequest = { ...original, author: detailMocks.session.user, reviewers: [] } as unknown as typeof original
    detailMocks.queryGitLabMock.mockReset().mockResolvedValue({ data: detailMocks.users[0] })
    detailMocks.useComposerBufferMock.mockImplementation(() => {
      const [text, change] = useState(body)
      return { body: text, change, discard: vi.fn(), error: null, persistenceStatus: 'saved' }
    })
    try {
      renderWithQueries(<FeedbackProvider><MergeRequestDetail initialMergeRequest={detailMocks.mergeRequest as MergeRequest} onBack={() => undefined} tab="changes" onTabChange={vi.fn()} /></FeedbackProvider>, { wrapper: keyMapWrapper() })
      fireEvent.click(await screen.findByRole('button', { name: 'src/example.tsの2行目にコメント' }))
      const editor = await screen.findByRole('region', { name: 'レビューコメント入力' })
      fireEvent.click(within(editor).getByRole('button', { name: 'コメントを投稿' }))
      fireEvent.click(await screen.findByRole('button', { name: button }))
      if (userIds.length > 1) {
        const dialog = await screen.findByRole('dialog', { name: 'レビュアーを変更' })
        expect(detailMocks.mutationRunMock).toHaveBeenCalledTimes(1)
        fireEvent.click(within(dialog).getByRole('button', { name: '変更する' }))
      }
      await waitFor(() => expect(detailMocks.mutationRunMock).toHaveBeenLastCalledWith({ expectedUserIds: [], iid: '120', kind: 'setReviewers', projectId: '7', userIds }, undefined))
      if (userIds.length === 1) expect(await screen.findByText('@alice をレビュアーに設定しました')).toBeInTheDocument()
    } finally {
      detailMocks.mergeRequest = original
    }
  })

  it.each(['コメントを投稿', 'レビューに追加'])('sends a comment on lines chosen with Shift+click with their range (%s)', async (button) => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(<QueryClientProvider client={client}><MergeRequestDetail initialMergeRequest={detailMocks.mergeRequest as MergeRequest} onBack={() => undefined} tab="changes" onTabChange={vi.fn()} /></QueryClientProvider>, { wrapper: keyMapWrapper() })

    fireEvent.click(await screen.findByRole('button', { name: 'src/example.tsの1行目にコメント' }))
    fireEvent.click(screen.getByRole('button', { name: 'src/example.tsの3行目にコメント' }), { shiftKey: true })
    // Moving to the end line waits for its saved text; the previous editor stays until then.
    await screen.findByText('src/example.ts:1〜3 にコメント')
    const editor = screen.getByRole('region', { name: 'レビューコメント入力' })
    expect(screen.getAllByTestId('diff-line').filter((row) => row.dataset.range === 'true')).toHaveLength(3)
    fireEvent.click(within(editor).getByRole('button', { name: button }))

    await waitFor(() => expect(detailMocks.mutationRunMock).toHaveBeenCalledWith(expect.objectContaining({
      position: expect.objectContaining({
        headSha: 'head-abc',
        lineRange: { end: { newLine: 3, newPosition: 3, oldLine: 3, oldPosition: 3 }, hunk: { newCount: 3, newStart: 1, oldCount: 3, oldStart: 1 }, start: { newLine: 1, newPosition: 1, oldLine: 1, oldPosition: 1 } },
        newLine: 3,
        oldLine: 3,
      }),
    }), expect.any(String)))
  })
})

describe('suggestions and versions', () => {
  const original = { discussions: detailMocks.discussions[1] }
  beforeEach(() => {
    detailMocks.useComposerBufferMock.mockReset().mockReturnValue({ body: '', change: vi.fn(), discard: vi.fn(), error: null, persistenceStatus: 'saved' })
    detailMocks.mutationRunMock.mockReset().mockResolvedValue(true)
    detailMocks.queryCalls.length = 0
    detailMocks.discussions[1] = original.discussions
  })

  function renderDetail(tab: 'discussion' | 'changes') {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(<QueryClientProvider client={client}><MergeRequestDetail initialMergeRequest={detailMocks.mergeRequest as MergeRequest} onBack={() => undefined} tab={tab} onTabChange={vi.fn()} /></QueryClientProvider>, { wrapper: keyMapWrapper() })
  }

  it('applies a suggestion by someone else on the head it was shown on, with the commit message', async () => {
    const note = { ...original.discussions[0].notes[2], body: '提案です\n\n```suggestion\nline 2\n```', id: '1003', suggestions: [{ appliable: true, applied: false, fromContent: 'line two\n', fromLine: 2, id: '77', toContent: 'line 2\n', toLine: 2 }] }
    detailMocks.discussions[1] = [{ ...original.discussions[0], notes: [note] }]
    renderDetail('discussion')

    const suggestion = await screen.findByRole('figure', { name: '変更提案' })
    expect(within(suggestion).getByText('line two')).toBeInTheDocument()
    expect(within(suggestion).getByText('line 2')).toBeInTheDocument()
    fireEvent.click(within(suggestion).getByRole('button', { name: '提案を適用' }))
    const dialog = await screen.findByRole('dialog', { name: '提案を適用しますか？' })
    fireEvent.change(within(dialog).getByRole('textbox', { name: 'コミットメッセージ（任意）' }), { target: { value: 'Apply review suggestion' } })
    fireEvent.click(within(dialog).getByRole('button', { name: '適用する' }))

    await waitFor(() => expect(detailMocks.mutationRunMock).toHaveBeenCalledWith({ commitMessage: 'Apply review suggestion', headSha: 'head-abc', iid: '120', kind: 'applySuggestions', projectId: '7', suggestionIds: ['77'] }, undefined))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it('shows the changes since an earlier version read-only, with the rebase note', async () => {
    renderDetail('changes')

    // The versions' heads are not among the MR's commits (a rebase), so they wait in the menu left of the row.
    fireEvent.click(await screen.findByRole('button', { name: 'rebase前' }))
    fireEvent.click(await screen.findByRole('menuitem', { name: /^バージョン2 · bbbbbbbb/u }))

    await waitFor(() => expect(detailMocks.queryCalls).toContainEqual({ fromSha: 'b'.repeat(40), iid: '120', kind: 'versionCompare', projectId: '7', toSha: 'head-abc' }))
    expect(screen.getByText(/ターゲットブランチ由来の変更も含まれます/u)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'src/example.tsの2行目にコメント' })).not.toBeInTheDocument()
    expect(screen.queryByRole('article', { name: 'Colleagueのスレッド' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '確認済みにする' })).not.toBeInTheDocument()

    expect(screen.getByRole('button', { name: /^rebase前/u })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(screen.getByRole('button', { name: 'MR全体' }))
    expect(await screen.findByRole('button', { name: 'src/example.tsの2行目にコメント' })).toBeInTheDocument()
  })

  it('chooses one commit or neighbouring commits on the row, and grows the range to either end', async () => {
    // The fixture's versions: v1 ends with the first commit, v2 with the second, and the latest with the last.
    detailMocks.commits = [{ id: 'head-abc', title: '最新のコミット' }, { id: 'b'.repeat(40), title: '二番目のコミット' }, { id: 'a'.repeat(40), title: '最初のコミット' }]
    try {
      renderDetail('changes')
      const row = await screen.findByRole('toolbar', { name: '比較対象' })
      const box = (title: RegExp) => within(row).getByRole('button', { name: title })
      await within(row).findByRole('button', { name: /最初のコミット/u })
      // Oldest at the left, and the band over every commit: the whole MR.
      expect(within(row).getAllByRole('button').filter((button) => button.dataset.cellIndex && button.textContent?.includes('コミット')).map((button) => button.textContent)).toEqual(['最初のコミット', '二番目のコミット', '最新のコミット'])
      for (const title of [/最初のコミット/u, /二番目のコミット/u, /最新のコミット/u]) expect(box(title)).toHaveAttribute('aria-pressed', 'true')
      expect(screen.getByText('ターゲット base-abc → 最新 head-abc')).toBeInTheDocument()

      // A click puts the band on one commit.
      fireEvent.click(box(/二番目のコミット/u))
      expect(await screen.findByText('表示中のコミット')).toBeInTheDocument()
      // The row may shorten the title; the status line has it in full.
      expect(screen.getAllByText('二番目のコミット')).toHaveLength(2)
      expect(detailMocks.queryCalls).toContainEqual(expect.objectContaining({ kind: 'commitDiff', sha: 'b'.repeat(40) }))
      expect(box(/最初のコミット/u)).toHaveAttribute('aria-pressed', 'false')

      // Shift+click stretches the band to the commit clicked.
      fireEvent.pointerDown(box(/最新のコミット/u), { button: 0, shiftKey: true })
      fireEvent.click(box(/最新のコミット/u), { shiftKey: true })
      await waitFor(() => expect(detailMocks.queryCalls).toContainEqual({ fromSha: 'a'.repeat(40), iid: '120', kind: 'versionCompare', projectId: '7', toSha: 'head-abc' }))
      expect(screen.getByText('bbbbbbbb 〜 head-abc（2件）')).toBeInTheDocument()
      expect(screen.getByText(/ターゲットブランチ由来の変更も含まれます/u)).toBeInTheDocument()

      // The button left of the range takes it to the first commit: the whole MR, with its comments.
      expect(screen.queryByRole('button', { name: '最新まで広げる' })).not.toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: '最初まで広げる' }))
      expect(await screen.findByRole('button', { name: 'src/example.tsの2行目にコメント' })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'MR全体' })).toHaveAttribute('aria-pressed', 'true')
      expect(screen.queryByRole('button', { name: '最初まで広げる' })).not.toBeInTheDocument()

      // Beside one commit, the buttons give the commits up to it or from it to the latest.
      fireEvent.click(box(/二番目のコミット/u))
      await screen.findByText('表示中のコミット')
      fireEvent.click(screen.getByRole('button', { name: '最初からここまで' }))
      await waitFor(() => expect(detailMocks.queryCalls).toContainEqual({ fromSha: 'base-abc', iid: '120', kind: 'versionCompare', projectId: '7', toSha: 'b'.repeat(40) }))
      expect(screen.getByText('aaaaaaaa 〜 bbbbbbbb（2件）')).toBeInTheDocument()
      fireEvent.click(box(/二番目のコミット/u))
      await screen.findByText('表示中のコミット')
      fireEvent.click(screen.getByRole('button', { name: 'ここから最新まで' }))
      await waitFor(() => expect(screen.getByText('bbbbbbbb 〜 head-abc（2件）')).toBeInTheDocument())
      fireEvent.click(screen.getByRole('button', { name: '最初まで広げる' }))
      expect(await screen.findByRole('button', { name: 'src/example.tsの2行目にコメント' })).toBeInTheDocument()

      // A version's tag chooses the commits pushed after it.
      fireEvent.click(screen.getByRole('button', { name: 'v1 から最新まで' }))
      await waitFor(() => expect(screen.getByText('bbbbbbbb 〜 head-abc（2件）')).toBeInTheDocument())
      fireEvent.click(screen.getByRole('button', { name: 'v2 から最新まで' }))
      expect(await screen.findByText('表示中のコミット')).toBeInTheDocument()
      expect(screen.getAllByText('最新のコミット')).toHaveLength(2)

      // A commit outside the range has the same buttons under the pointer, without choosing it first.
      fireEvent.click(box(/最初のコミット/u))
      await waitFor(() => expect(screen.getAllByText('最初のコミット')).toHaveLength(2))
      fireEvent.mouseEnter(box(/二番目のコミット/u))
      fireEvent.click(screen.getByRole('button', { name: '最初からここまで' }))
      await waitFor(() => expect(screen.getByText('aaaaaaaa 〜 bbbbbbbb（2件）')).toBeInTheDocument())
      fireEvent.mouseEnter(box(/最新のコミット/u))
      fireEvent.click(screen.getByRole('button', { name: '最初からここまで' }))
      expect(await screen.findByRole('button', { name: 'src/example.tsの2行目にコメント' })).toBeInTheDocument()
      // A commit inside the range has them too.
      fireEvent.mouseEnter(box(/二番目のコミット/u))
      fireEvent.click(screen.getByRole('button', { name: '最初からここまで' }))
      await waitFor(() => expect(screen.getByText('aaaaaaaa 〜 bbbbbbbb（2件）')).toBeInTheDocument())
    } finally {
      detailMocks.commits = []
    }
  })

  it('leaves the local view when a comment opens its place in the MR diff', async () => {
    localMocks.getLocalRepository.mockResolvedValue({ path: 'C:/repos/project', projectPath: 'group/project' })
    localMocks.getLocalChanges.mockResolvedValue({ aheadCount: 1, branch: 'feature', comparedSha: 'head-abc', containsMrHead: true, diffs: [{ ...detailMocks.diff, diff: '@@ -1,2 +1,3 @@\n line one\n line two\n+local line\n' }], localHead: 'c'.repeat(40), repositoryPath: 'C:/repos/project', truncated: false, untrackedCount: 2, untrackedIncluded: 0, untrackedMore: false })
    localMocks.getLocalStatus.mockResolvedValue({ aheadCount: 1, branch: 'feature', changedCount: 0, containsMrHead: true, countMore: false, localHead: 'c'.repeat(40), mrHeadPresent: true, untrackedCount: 2 })
    // The detail keeps its own tab here, so the test can go from the changes to the discussion and back.
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(<QueryClientProvider client={client}><MergeRequestDetail initialMergeRequest={detailMocks.mergeRequest as MergeRequest} onBack={() => undefined} /></QueryClientProvider>, { wrapper: keyMapWrapper() })
    fireEvent.click(await screen.findByRole('tab', { name: '変更' }))
    const local = { name: 'ローカルの変更 未コミット2 · 未push1' }
    fireEvent.click(await screen.findByRole('button', local))
    expect(await screen.findByText('local line', { selector: '[data-diff-code]' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('tab', { name: /議論/u }))
    fireEvent.click(await screen.findByRole('button', { name: '差分へ移動: src/example.ts:2' }))

    expect(await screen.findByRole('button', { name: 'src/example.tsの2行目にコメント' })).toBeInTheDocument()
    expect(screen.getByRole('button', local)).toHaveAttribute('aria-pressed', 'false')
  })

  it('warms the local comparison after a hover and uses it once when opened', async () => {
    localMocks.getLocalChanges.mockReset()
    localMocks.getLocalRepository.mockResolvedValue({ path: 'C:/repos/project', projectPath: 'group/project' })
    localMocks.getLocalStatus.mockResolvedValue({ aheadCount: 1, branch: 'feature', changedCount: 0, containsMrHead: true, countMore: false, localHead: 'c'.repeat(40), mrHeadPresent: true, untrackedCount: 2 })
    const changes = { aheadCount: 1, branch: 'feature', comparedSha: 'head-abc', containsMrHead: true, diffs: [{ ...detailMocks.diff, diff: '@@ -1,2 +1,3 @@\n line one\n line two\n+local line\n' }], localHead: 'c'.repeat(40), repositoryPath: 'C:/repos/project', truncated: false, untrackedCount: 0, untrackedIncluded: 0, untrackedMore: false }
    localMocks.getLocalChanges.mockResolvedValue(changes)
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const view = render(<QueryClientProvider client={client}><MergeRequestDetail initialMergeRequest={detailMocks.mergeRequest as MergeRequest} onBack={() => undefined} tab="changes" onTabChange={vi.fn()} /></QueryClientProvider>, { wrapper: keyMapWrapper() })
    const button = await screen.findByRole('button', { name: 'ローカルの変更 未コミット2 · 未push1' })
    fireEvent.mouseEnter(button)
    fireEvent.mouseLeave(button)
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 160)) })
    expect(localMocks.getLocalChanges).not.toHaveBeenCalled()
    fireEvent.mouseEnter(button)
    await waitFor(() => expect(localMocks.getLocalChanges).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(client.getQueryData(['localChanges', 'session-42', '7', 'head-abc', 'feature', undefined, 'all', 'C:/repos/project'])).toEqual(changes))
    fireEvent.mouseLeave(button)
    fireEvent.mouseEnter(button)
    fireEvent.click(button)
    expect(await screen.findByText('local line', { selector: '[data-diff-code]' })).toBeInTheDocument()
    expect(localMocks.getLocalChanges).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('button', { name: 'MR全体' }))
    await screen.findByRole('button', { name: 'src/example.tsの2行目にコメント' })
    fireEvent.click(screen.getByRole('button', { name: 'ローカルの変更 未コミット2 · 未push1' }))
    await waitFor(() => expect(localMocks.getLocalChanges).toHaveBeenCalledTimes(2))
    view.unmount()
    client.clear()
  })

  it('shows the linked clone against the MR head read-only, without loading the MR diff', async () => {
    detailMocks.commits = [{ id: 'head-abc', title: '最新のコミット' }]
    onTestFinished(() => { detailMocks.commits = [] })
    localMocks.getLocalRepository.mockResolvedValue({ path: 'C:/repos/project', projectPath: 'group/project' })
    localMocks.getLocalChanges.mockResolvedValue({ aheadCount: 1, branch: 'feature', comparedSha: 'head-abc', containsMrHead: true, diffs: [{ ...detailMocks.diff, diff: '@@ -1,2 +1,3 @@\n line one\n line two\n+local line\n' }], localHead: 'c'.repeat(40), repositoryPath: 'C:/repos/project', truncated: false, untrackedCount: 2, untrackedIncluded: 0, untrackedMore: false })
    localMocks.getLocalStatus.mockResolvedValue({ aheadCount: 1, branch: 'feature', changedCount: 0, containsMrHead: true, countMore: false, localHead: 'c'.repeat(40), mrHeadPresent: true, untrackedCount: 2 })
    renderDetail('changes')
    await screen.findByRole('button', { name: 'src/example.tsの2行目にコメント' })
    const shownDiffs = JSON.stringify(detailMocks.queryCalls.filter((query) => (query as { kind?: string } | null)?.kind === 'diffs').at(-1))
    detailMocks.queryCalls.length = 0

    // The clone's state is read as the tab opens, before the view is chosen.
    expect(await screen.findByRole('button', { name: 'ローカルの変更 未コミット2 · 未push1' })).toHaveAttribute('aria-pressed', 'false')
    expect(localMocks.getLocalStatus).toHaveBeenCalledWith('session-42', '7', 'head-abc', 'feature')
    fireEvent.click(screen.getByRole('button', { name: 'ローカルの変更 未コミット2 · 未push1' }))

    expect(await screen.findByText('local line', { selector: '[data-diff-code]' })).toBeInTheDocument()
    expect(localMocks.getLocalChanges).toHaveBeenCalledWith('session-42', '7', 'head-abc', 'feature', undefined, 'all', false, expect.any(Function))
    expect(screen.getByRole('button', { name: 'ローカルの変更 未コミット2 · 未push1' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByText('最新 head-abc → ローカルの作業ツリー')).toBeInTheDocument()
    expect(screen.getByText(/MRの最新より1コミット先（未push）/u)).toBeInTheDocument()
    expect(screen.getByRole('note')).toHaveTextContent(/ローカルの作業ツリーまでの変更です/u)
    expect(screen.getByText(/未追跡のファイルのうち2件は/u)).toBeInTheDocument()
    // The click's own render still reads the MR diff it shows until the local changes render a step behind; no
    // other page or head of it is asked for.
    expect(detailMocks.queryCalls.filter((query) => (query as { kind?: string } | null)?.kind === 'diffs').map((query) => JSON.stringify(query)).filter((query) => query !== shownDiffs)).toEqual([])
    expect(screen.queryByRole('button', { name: 'src/example.tsの2行目にコメント' })).not.toBeInTheDocument()
    expect(screen.queryByRole('article', { name: 'Colleagueのスレッド' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '確認済みにする' })).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'MR全体' }))
    expect(await screen.findByRole('button', { name: 'src/example.tsの2行目にコメント' })).toBeInTheDocument()

    // Pressing it again keeps the local view, as a commit stays shown when pressed again.
    fireEvent.click(screen.getByRole('button', { name: 'ローカルの変更 未コミット2 · 未push1' }))
    expect(await screen.findByText('local line', { selector: '[data-diff-code]' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'ローカルの変更 未コミット2 · 未push1' }))
    expect(screen.getByText('local line', { selector: '[data-diff-code]' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'ローカルの変更 未コミット2 · 未push1' })).toHaveAttribute('aria-pressed', 'true')

    // The arrow left of it takes the commits before it too: from the target branch to the working tree.
    fireEvent.click(screen.getByRole('button', { name: '最初からここまで' }))
    await waitFor(() => expect(localMocks.getLocalChanges).toHaveBeenCalledWith('session-42', '7', 'head-abc', 'feature', 'base-abc', 'all', false, expect.any(Function)))
    expect(screen.getByText('head-abc 〜 ローカルの作業ツリー（1件）')).toBeInTheDocument()
    expect(screen.getByRole('note')).toHaveTextContent(/選んだコミットからローカルの作業ツリーまでの変更です/u)
    expect(screen.queryByRole('button', { name: '最初からここまで' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'MR全体' })).toHaveAttribute('aria-pressed', 'false')

    // Local changes under the pointer have the same arrow, without choosing them first.
    fireEvent.click(screen.getByRole('button', { name: 'MR全体' }))
    expect(await screen.findByRole('button', { name: 'src/example.tsの2行目にコメント' })).toBeInTheDocument()
    localMocks.getLocalChanges.mockClear()
    fireEvent.mouseEnter(screen.getByRole('button', { name: 'ローカルの変更 未コミット2 · 未push1' }))
    fireEvent.click(screen.getByRole('button', { name: '最初からここまで' }))
    await waitFor(() => expect(localMocks.getLocalChanges).toHaveBeenCalledWith('session-42', '7', 'head-abc', 'feature', 'base-abc', 'all', false))
    expect(screen.getByText('head-abc 〜 ローカルの作業ツリー（1件）')).toBeInTheDocument()
  })
})

describe('the chosen file when another commit is shown', () => {
  const file = (path: string, line: string) => ({ ...detailMocks.diff, diff: `@@ -1 +1 @@\n-old\n+${line}\n`, newPath: path, oldPath: path })
  beforeEach(() => {
    const commits = detailMocks.commits
    detailMocks.useComposerBufferMock.mockReset().mockReturnValue({ body: '', change: vi.fn(), discard: vi.fn(), error: null, persistenceStatus: 'saved' })
    detailMocks.queryCalls.length = 0
    detailMocks.commits = [{ id: 'head-abc', title: '最新のコミット' }, { id: 'b'.repeat(40), title: '二番目のコミット' }]
    detailMocks.diffPages = { 1: [file('docs/a.txt', 'a in the MR'), file('docs/b.txt', 'b in the MR')] }
    return () => {
      detailMocks.commits = commits
      detailMocks.diffPages = null
      detailMocks.commitDiffPages = null
      detailMocks.heldCommitDiffPage = null
    }
  })

  /** Chooses the MR's second file, then the second commit. */
  async function chooseFileThenCommit() {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(<QueryClientProvider client={client}><MergeRequestDetail initialMergeRequest={detailMocks.mergeRequest as MergeRequest} onBack={() => undefined} tab="changes" onTabChange={vi.fn()} /></QueryClientProvider>, { wrapper: keyMapWrapper() })
    expect(await screen.findByText('a in the MR')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '次のファイル' }))
    expect(await screen.findByText('b in the MR')).toBeInTheDocument()
    fireEvent.click(within(screen.getByRole('toolbar', { name: '比較対象' })).getByRole('button', { name: /二番目のコミット/u }))
  }

  it('waits for the later page with the chosen file rather than showing the first file meanwhile', async () => {
    detailMocks.commitDiffPages = { 1: [file('docs/a.txt', 'a in the commit')], 2: [file('docs/b.txt', 'b in the commit')] }
    detailMocks.heldCommitDiffPage = 2
    await chooseFileThenCommit()
    await waitFor(() => expect(detailMocks.queryCalls).toContainEqual(expect.objectContaining({ kind: 'commitDiff', page: 2 })))
    expect(screen.getByRole('status', { name: '変更を読み込み中…' })).toBeInTheDocument()
    expect(screen.queryByText('a in the commit')).not.toBeInTheDocument()

    act(() => {
      detailMocks.heldCommitDiffPage = null
      detailMocks.pageListeners.forEach((listener) => listener())
    })
    expect(await screen.findByText('b in the commit')).toBeInTheDocument()
    expect(screen.queryByText('a in the commit')).not.toBeInTheDocument()
  })

  it('says the chosen file is not changed in the commit once every page is read, and lets another file be chosen', async () => {
    detailMocks.commitDiffPages = { 1: [file('docs/a.txt', 'a in the commit')], 2: [file('docs/c.txt', 'c in the commit')] }
    await chooseFileThenCommit()
    expect(await screen.findByText('docs/b.txt は、表示しているコミット・範囲の変更に含まれていません。ファイル一覧から選んでください。')).toBeInTheDocument()
    expect(screen.queryByText('a in the commit')).not.toBeInTheDocument()

    // The diff is narrow here, so the file tree opens over it.
    fireEvent.click(screen.getByRole('button', { name: 'ファイルツリーを表示' }))
    fireEvent.click(within(await screen.findByRole('navigation', { name: '変更ファイル' })).getByRole('button', { name: /a\.txt/u }))
    expect(await screen.findByText('a in the commit')).toBeInTheDocument()
    expect(screen.queryByText(/docs\/b\.txt は/u)).not.toBeInTheDocument()
  })
})

describe('replying and resolving in the diff', () => {
  const original = detailMocks.discussions[1]
  beforeEach(() => {
    detailMocks.useComposerBufferMock.mockReset().mockImplementation((key: string) => {
      const [body, change] = useState(key.includes('discussion-120') ? '差分からの返信' : '')
      return { body, change, discard: vi.fn(), error: null, persistenceStatus: 'saved' }
    })
    detailMocks.flushComposerBuffersMock.mockReset().mockResolvedValue(true)
    detailMocks.mutationRunMock.mockReset().mockResolvedValue(true)
    // The line thread can be resolved.
    detailMocks.discussions[1] = [{ ...detailMocks.discussion, notes: detailMocks.discussion.notes.map((note) => note.position ? { ...note, resolvable: true } : note) }]
    return () => { detailMocks.discussions[1] = original }
  })

  function renderChanges() {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(<QueryClientProvider client={client}><MergeRequestDetail initialMergeRequest={detailMocks.mergeRequest as MergeRequest} onBack={() => undefined} tab="changes" onTabChange={vi.fn()} /></QueryClientProvider>, { wrapper: keyMapWrapper() })
  }

  it('opens the reply editor inside the diff thread and sends the reply to that thread', async () => {
    renderChanges()
    const thread = await screen.findByRole('article', { name: 'Colleagueのスレッド' })
    fireEvent.click(within(thread).getByRole('button', { name: '返信' }))

    const editor = within(thread).getByRole('region', { name: 'レビューコメント入力' })
    fireEvent.click(within(editor).getByRole('button', { name: '返信' }))
    await waitFor(() => expect(detailMocks.mutationRunMock).toHaveBeenCalledWith({ body: '差分からの返信', discussionId: 'discussion-120', iid: '120', kind: 'reply', projectId: '7' }, expect.any(String)))
    await waitFor(() => expect(within(thread).queryByRole('region', { name: 'レビューコメント入力' })).not.toBeInTheDocument())
  })

  it('resolves the diff thread', async () => {
    renderChanges()
    const thread = await screen.findByRole('article', { name: 'Colleagueのスレッド' })
    fireEvent.click(within(thread).getByRole('button', { name: /: 解決する$/u }))
    await waitFor(() => expect(detailMocks.mutationRunMock).toHaveBeenCalledWith({ discussionId: 'discussion-120', iid: '120', kind: 'resolve', projectId: '7', resolved: true }, undefined))
  })

  describe('on an MR you neither wrote, are assigned to nor review', () => {
    const involved = detailMocks.mergeRequest
    beforeEach(() => {
      detailMocks.mergeRequest = { ...involved, reviewers: [] }
      return () => { detailMocks.mergeRequest = involved }
    })

    it('asks before a write and sends nothing when declined', async () => {
      globalThis.confirm = vi.fn(() => false)
      renderChanges()
      const thread = await screen.findByRole('article', { name: 'Colleagueのスレッド' })
      fireEvent.click(within(thread).getByRole('button', { name: /: 解決する$/u }))
      await waitFor(() => expect(globalThis.confirm).toHaveBeenCalledWith(expect.stringContaining('担当外のMRです')))
      expect(detailMocks.mutationRunMock).not.toHaveBeenCalled()
    })

    it('sends the write once the warning is accepted', async () => {
      globalThis.confirm = vi.fn(() => true)
      renderChanges()
      const thread = await screen.findByRole('article', { name: 'Colleagueのスレッド' })
      fireEvent.click(within(thread).getByRole('button', { name: /: 解決する$/u }))
      await waitFor(() => expect(detailMocks.mutationRunMock).toHaveBeenCalledWith(expect.objectContaining({ kind: 'resolve' }), undefined))
    })
  })
})

describe('MergeRequestDetail header, results and pending review', () => {
  beforeEach(() => {
    detailMocks.useComposerBufferMock.mockReset().mockReturnValue({ body: '', change: vi.fn(), discard: vi.fn(), error: null, persistenceStatus: 'saved' })
    detailMocks.mutationRunMock.mockReset().mockResolvedValue(true)
    detailMocks.mutationDetailedMock.mockClear()
    detailMocks.refreshKinds.length = 0
    globalThis.confirm = vi.fn(() => true)
    return () => {
      detailMocks.drafts = []
      detailMocks.nextDraft = null
      detailMocks.commits = []
      detailMocks.mutationState = { error: null, status: 'idle', unknownAction: null }
    }
  })

  function renderDetail(tab: 'discussion' | 'changes' | 'pipelines' = 'discussion') {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(<QueryClientProvider client={client}><MaximizeProvider><MergeRequestDetail initialMergeRequest={detailMocks.mergeRequest as MergeRequest} onBack={() => undefined} onTabChange={vi.fn()} tab={tab} /></MaximizeProvider></QueryClientProvider>, { wrapper: keyMapWrapper() })
  }

  it('refreshes what the visible tab shows, not only the MR', async () => {
    renderDetail('discussion')
    fireEvent.click(await screen.findByRole('button', { name: '更新' }))
    expect(detailMocks.refreshKinds).toEqual(expect.arrayContaining(['mr', 'approvals', 'drafts', 'discussions']))
  })

  it('leads from each name in the header to that person, and changes people only with the pencil', async () => {
    const before = detailMocks.mergeRequest
    detailMocks.mergeRequest = { ...before, assignees: [{ id: '81', name: 'First Assignee', username: 'first' }, { id: '82', name: 'Second Assignee', username: 'second' }], reviewers: [{ id: '83', name: 'Some Reviewer', username: 'some' }] } as typeof before
    onTestFinished(() => { detailMocks.mergeRequest = before })
    const open = vi.fn()
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(<QueryClientProvider client={client}><MarkdownLinkProvider instanceUrl="https://gitlab.example" open={open}><MergeRequestDetail initialMergeRequest={detailMocks.mergeRequest as MergeRequest} onBack={() => undefined} onTabChange={vi.fn()} tab="discussion" /></MarkdownLinkProvider></QueryClientProvider>, { wrapper: keyMapWrapper() })

    for (const [name, username] of [['First Assignee', 'first'], ['Second Assignee', 'second'], ['Some Reviewer', 'some']]) {
      fireEvent.click((await screen.findAllByRole('link', { name }))[0])
      expect(open).toHaveBeenLastCalledWith(`https://gitlab.example/${username}`)
    }
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'レビュアーを変更' }))
    expect(await screen.findByRole('dialog', { name: 'レビュアーを変更' })).toBeInTheDocument()
    expect(open).toHaveBeenCalledTimes(3)
  })

  it('reads the comments for the assignee editor opened from another tab, and offers those who wrote them', async () => {
    const { discussion } = detailMocks
    detailMocks.discussions = { 1: [{ ...discussion, notes: [{ ...discussion.notes[1], author: { id: '77', name: 'Commenter', username: 'commenter' } }] }] }
    onTestFinished(() => { detailMocks.discussions = { 1: [discussion] } })
    detailMocks.queryCalls.length = 0
    renderDetail('pipelines')
    const edit = await screen.findByRole('button', { name: '担当者を変更' })
    expect(detailMocks.queryCalls).not.toContainEqual(expect.objectContaining({ kind: 'discussions' }))
    fireEvent.click(edit)
    const dialog = await screen.findByRole('dialog', { name: '担当者を変更' })
    fireEvent.mouseDown(within(dialog).getByRole('combobox', { name: '担当者' }))
    expect(await screen.findByRole('option', { name: /@commenter/u })).toBeInTheDocument()
  })

  it('offers a person mentioned only in a comment not read here as an assignee, asking GitLab once the editor opens', async () => {
    detailMocks.participants = [{ id: '88', name: 'Mentioned', username: 'mentioned' }]
    onTestFinished(() => { detailMocks.participants = [] })
    detailMocks.queryCalls.length = 0
    renderDetail('discussion')
    const edit = await screen.findByRole('button', { name: '担当者を変更' })
    const query = { iid: '120', kind: 'mrParticipants', projectId: '7' }
    expect(detailMocks.queryCalls).not.toContainEqual(query)
    fireEvent.click(edit)
    const dialog = await screen.findByRole('dialog', { name: '担当者を変更' })
    expect(detailMocks.queryCalls).toContainEqual(query)
    fireEvent.mouseDown(within(dialog).getByRole('combobox', { name: '担当者' }))
    expect(await screen.findByRole('option', { name: /@mentioned/u })).toBeInTheDocument()
  })

  it('goes to a linked comment already shown without waiting for the pages to be read again', async () => {
    detailMocks.holdRefresh = true
    onTestFinished(() => { detailMocks.holdRefresh = false })
    const onNoteFocused = vi.fn()
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(<QueryClientProvider client={client}><MergeRequestDetail focusNote={{ noteId: '1002' }} initialMergeRequest={detailMocks.mergeRequest as MergeRequest} onBack={() => undefined} onNoteFocused={onNoteFocused} onTabChange={vi.fn()} tab="discussion" /></QueryClientProvider>, { wrapper: keyMapWrapper() })
    await waitFor(() => expect(onNoteFocused).toHaveBeenCalled())
    expect(detailMocks.refreshKinds).toContain('discussions')
  })

  it('shows the older thread of a linked comment read on its own first, without walking the pages back to it', async () => {
    detailMocks.holdRefresh = true
    detailMocks.linkedDiscussion = { id: 'discussion-old', individualNote: false, notes: [
      { id: '500', body: '古いスレッド', author: { id: '99', name: 'Colleague', username: 'colleague' }, createdAt: '2025-12-01T00:00:00.000Z', system: false, resolvable: false, resolved: false, position: null },
      { id: '501', body: '古いスレッドへの返信', author: { id: '99', name: 'Colleague', username: 'colleague' }, createdAt: '2026-04-05T00:00:00.000Z', system: false, resolvable: false, resolved: false, position: null },
    ] }
    onTestFinished(() => { detailMocks.holdRefresh = false; detailMocks.linkedDiscussion = null })
    const onNoteFocused = vi.fn()
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(<QueryClientProvider client={client}><MergeRequestDetail focusNote={{ noteId: '501' }} initialMergeRequest={detailMocks.mergeRequest as MergeRequest} onBack={() => undefined} onNoteFocused={onNoteFocused} onTabChange={vi.fn()} tab="discussion" /></QueryClientProvider>, { wrapper: keyMapWrapper() })
    expect(await screen.findByText('古いスレッドへの返信')).toBeInTheDocument()
    await waitFor(() => expect(onNoteFocused).toHaveBeenCalled())
    expect(detailMocks.queryCalls).toContainEqual({ iid: '120', kind: 'noteDiscussion', noteId: '501', projectId: '7' })
    const [first] = screen.getAllByRole('article')
    expect(first).toHaveAttribute('data-discussion-id', 'discussion-old')
  })

  it('copies the MR link from the header', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } })
    renderDetail('discussion')
    fireEvent.click(await screen.findByRole('button', { name: 'リンクをコピー' }))
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(detailMocks.mergeRequest.webUrl))
  })

  describe('opening in GitLab', () => {
    const openShown = async () => {
      detailMocks.openUrlMock.mockClear()
      fireEvent.click(await screen.findByRole('button', { name: 'GitLabで開く' }))
      await waitFor(() => expect(detailMocks.openUrlMock).toHaveBeenCalledTimes(1))
      return (detailMocks.openUrlMock.mock.calls as unknown as [string, string][])[0][1]
    }
    /** The MR scrolled so that everything but the sticky header is on screen. */
    const scrollEverythingIntoView = () => {
      const style = globalThis.getComputedStyle.bind(globalThis)
      vi.spyOn(globalThis, 'getComputedStyle').mockImplementation((element) => element.tagName === 'BODY' ? { overflowY: 'auto' } as CSSStyleDeclaration : style(element))
      vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
        const header = this instanceof HTMLElement && this.dataset.stickyHeader === 'true'
        return new DOMRect(0, header ? 0 : 60, 0, header ? 50 : this.tagName === 'BODY' ? 600 : 40)
      })
    }
    afterEach(() => vi.restoreAllMocks())

    it('opens the MR page from the description', async () => {
      const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
      render(<QueryClientProvider client={client}><MergeRequestDetail initialMergeRequest={detailMocks.mergeRequest as MergeRequest} onBack={() => undefined} startAtDescription /></QueryClientProvider>, { wrapper: keyMapWrapper() })
      await screen.findAllByRole('article')
      scrollEverythingIntoView()
      expect(await openShown()).toBe(detailMocks.mergeRequest.webUrl)
    })

    it('opens the comment in view from the discussion', async () => {
      renderDetail('discussion')
      await screen.findAllByRole('article')
      scrollEverythingIntoView()
      const first = document.querySelector<HTMLElement>('[data-discussion-id] [data-note-id]')
      expect(await openShown()).toBe(`${detailMocks.mergeRequest.webUrl}#note_${first?.dataset.noteId}`)
    })

    it('opens the comment in view from the changes', async () => {
      renderDetail('changes')
      await screen.findByRole('article', { name: 'Colleagueのスレッド' })
      scrollEverythingIntoView()
      expect(await openShown()).toBe(`${detailMocks.mergeRequest.webUrl}/diffs#note_${detailMocks.discussion.notes[0].id}`)
    })

    it('opens the file shown when no comment is in view', async () => {
      // The test DOM has no crypto.subtle, which the desktop webview has.
      vi.stubGlobal('crypto', { subtle: { digest: () => Promise.resolve(new Uint8Array(20).fill(0xab).buffer) } })
      onTestFinished(() => { vi.unstubAllGlobals() })
      renderDetail('changes')
      await screen.findByRole('article', { name: 'Colleagueのスレッド' })
      expect(await openShown()).toBe(`${detailMocks.mergeRequest.webUrl}/diffs#${'ab'.repeat(20)}`)
    })

    it('opens the MR pipelines before a pipeline is read', async () => {
      renderDetail('pipelines')
      expect(await openShown()).toMatch(/\/pipelines/u)
    })
  })

  it('names the write whose result is unknown, in the header', async () => {
    detailMocks.mutationState = { error: new Error('unknown'), status: 'unknown', unknownAction: { kind: 'approve' } }
    renderDetail('discussion')
    const header = (await screen.findByRole('heading', { level: 1 })).closest('header') as HTMLElement
    expect(within(header).getByText('承認の結果を確認できないため、このMRへの再送を停止しています。')).toBeInTheDocument()
    expect(within(header).getByRole('button', { name: 'サーバーから再取得' })).toBeInTheDocument()
  })

  it('shows the pipelines tab and names an unknown pipeline write in the header', async () => {
    detailMocks.mutationState = { error: new Error('unknown'), status: 'unknown', unknownAction: { kind: 'cancelPipeline' } }
    renderDetail('pipelines')
    const header = (await screen.findByRole('heading', { level: 1 })).closest('header') as HTMLElement
    expect(within(header).getByRole('tab', { name: 'パイプライン' })).toHaveAttribute('aria-selected', 'true')
    expect(within(header).getByText('パイプラインのキャンセルの結果を確認できないため、このMRへの再送を停止しています。')).toBeInTheDocument()
    expect(await screen.findByText('このMRのパイプラインはありません。')).toBeInTheDocument()
  })

  it('shows a failed write in the header until it is dismissed', async () => {
    detailMocks.mutationState = { error: new Error('GitLabが拒否しました。'), status: 'error', unknownAction: null }
    renderDetail('discussion')
    const header = (await screen.findByRole('heading', { level: 1 })).closest('header') as HTMLElement
    expect(within(header).getByText('GitLabが拒否しました。')).toBeInTheDocument()
    fireEvent.click(within(header).getByRole('button', { name: '閉じる' }))
    expect(screen.queryByText('GitLabが拒否しました。')).not.toBeInTheDocument()
  })

  it('keeps the approve button busy until the write and the approvals read finish', async () => {
    let finish: (value: boolean) => void = () => undefined
    detailMocks.mutationRunMock.mockReturnValue(new Promise<boolean>((resolve) => { finish = resolve }))
    renderDetail('discussion')
    fireEvent.click(await screen.findByRole('button', { name: '承認する' }))
    expect(await screen.findByRole('button', { name: '承認中…' })).toBeDisabled()
    expect(globalThis.confirm).toHaveBeenCalledWith(expect.stringContaining('!120 を承認しますか？'))
    finish(true)
    await waitFor(() => expect(screen.getByRole('button', { name: '承認する' })).toBeEnabled())
    expect(detailMocks.mutationRunMock).toHaveBeenCalledTimes(1)
  })

  it('reads the MR and its approvals again when GitLab refuses an approval', async () => {
    detailMocks.mutationRunMock.mockResolvedValue(false)
    renderDetail('discussion')
    const button = await screen.findByRole('button', { name: '承認する' })
    detailMocks.refreshKinds.length = 0
    fireEvent.click(button)
    await waitFor(() => expect(detailMocks.refreshKinds).toEqual(expect.arrayContaining(['mr', 'approvals'])))
  })

  it('asks only once before approving an MR you are not part of', async () => {
    const involved = detailMocks.mergeRequest
    detailMocks.mergeRequest = { ...involved, reviewers: [] }
    try {
      renderDetail('discussion')
      fireEvent.click(await screen.findByRole('button', { name: '承認する' }))
      await waitFor(() => expect(detailMocks.mutationRunMock).toHaveBeenCalledTimes(1))
      expect(globalThis.confirm).toHaveBeenCalledTimes(1)
      expect(globalThis.confirm).toHaveBeenCalledWith(expect.stringContaining('!120 を承認しますか？'))
    } finally {
      detailMocks.mergeRequest = involved
    }
  })

  it('asks before approving and sends nothing when declined', async () => {
    globalThis.confirm = vi.fn(() => false)
    renderDetail('discussion')
    fireEvent.click(await screen.findByRole('button', { name: '承認する' }))
    await waitFor(() => expect(globalThis.confirm).toHaveBeenCalledWith(expect.stringContaining('!120 を承認しますか？')))
    expect(detailMocks.mutationRunMock).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: '承認する' })).toBeEnabled()
  })

  it('asks before publishing one draft and sends nothing when declined', async () => {
    detailMocks.drafts = [{ body: '一件目', discussionId: null, id: 'draft-1', position: null }]
    globalThis.confirm = vi.fn(() => false)
    renderDetail('discussion')
    fireEvent.click(await screen.findByRole('button', { name: '下書き「一件目」を公開' }))
    await waitFor(() => expect(globalThis.confirm).toHaveBeenCalledWith(expect.stringContaining('この下書きを公開しますか？')))
    expect(detailMocks.mutationDetailedMock).not.toHaveBeenCalled()
    globalThis.confirm = vi.fn(() => true)
    fireEvent.click(screen.getByRole('button', { name: '下書き「一件目」を公開' }))
    await waitFor(() => expect(detailMocks.mutationDetailedMock).toHaveBeenCalledWith({ draftId: 'draft-1', iid: '120', kind: 'publishDraft', projectId: '7' }))
  })

  it('counts the selections across pages and only retries the unpublished draft', async () => {
    detailMocks.drafts = [{ body: '一件目', discussionId: null, id: 'draft-1', position: null }]
    detailMocks.nextDraft = { body: '二件目', discussionId: null, id: 'draft-2', position: null }
    detailMocks.mutationDetailedMock.mockResolvedValueOnce({ ok: true, status: 'success' }).mockResolvedValueOnce({ ok: false, status: 'error' })
    renderDetail()
    fireEvent.click(await screen.findByRole('checkbox', { name: '下書き「一件目」を選択' }))
    fireEvent.click(screen.getByRole('button', { name: '下書きの次のページ' }))
    fireEvent.click(await screen.findByRole('checkbox', { name: '下書き「二件目」を選択' }))
    expect(screen.getByText(/選択中 2件/u)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '選択を公開' }))
    await waitFor(() => expect(globalThis.confirm).toHaveBeenCalledWith(expect.stringContaining('選択した下書き2件を公開しますか？')))
    await screen.findByText('公開に失敗しました')
    expect(screen.getByText(/選択中 1件/u)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '選択を公開' }))
    await waitFor(() => expect(screen.queryByRole('button', { name: '選択を公開' })).toBeNull())
    expect(detailMocks.mutationDetailedMock.mock.calls.map(([action]) => (action as { draftId: string }).draftId)).toEqual(['draft-1', 'draft-2', 'draft-2'])
    expect(screen.getByRole('checkbox', { name: '下書き「二件目」を選択' })).toBeDisabled()
  })

  it('drops a deleted draft from the selection while the list reloads', async () => {
    detailMocks.drafts = [{ body: '一件目', discussionId: null, id: 'draft-1', position: null }]
    renderDetail()
    fireEvent.click(await screen.findByRole('checkbox', { name: '下書き「一件目」を選択' }))
    expect(screen.getByRole('button', { name: '選択を公開' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '下書き「一件目」を削除' }))
    await waitFor(() => expect(screen.queryByRole('button', { name: '選択を公開' })).toBeNull())
  })

  it('reads every page of the pending review before publishing all of it, one by one', async () => {
    const first = { body: '一件目', discussionId: null, id: 'draft-1', position: null }
    const second = { body: '二件目', discussionId: null, id: 'draft-2', position: null }
    detailMocks.drafts = [first]
    detailMocks.queryGitLabMock.mockReset().mockImplementation(async ({ query }: { query: { page: number } }) => query.page === 1 ? { data: [first], nextPage: 2 } : { data: [second], nextPage: null })
    renderDetail('discussion')

    fireEvent.click(await screen.findByRole('button', { name: 'すべて公開' }))
    await waitFor(() => expect(globalThis.confirm).toHaveBeenCalledWith(expect.stringContaining('未公開レビュー2件をすべて公開しますか？')))
    await waitFor(() => expect(detailMocks.mutationDetailedMock).toHaveBeenCalledTimes(2))
    expect(detailMocks.mutationDetailedMock.mock.calls.map(([action]) => (action as { draftId: string }).draftId)).toEqual(['draft-1', 'draft-2'])
  })

  it('keeps an edited draft across tab changes and Esc, and asks before cancelling it', async () => {
    const actual = await vi.importActual<typeof import('../../components/useComposerBuffer')>('../../components/useComposerBuffer')
    detailMocks.useComposerBufferMock.mockImplementation(actual.useComposerBuffer)
    detailMocks.drafts = [{ body: '下書きの本文', discussionId: null, id: 'draft-1', position: null }]
    globalThis.confirm = vi.fn(() => false)
    function Harness() {
      const [tab, setTab] = useState<'discussion' | 'changes' | 'pipelines'>('discussion')
      return <MergeRequestDetail initialMergeRequest={detailMocks.mergeRequest as MergeRequest} onBack={() => undefined} onTabChange={setTab} tab={tab} />
    }
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(<QueryClientProvider client={client}><Harness /></QueryClientProvider>, { wrapper: keyMapWrapper() })
    try {
      const editButton = await screen.findByRole('button', { name: '下書き「下書きの本文」を編集' })
      fireEvent.click(editButton)
      expect(await screen.findByRole('textbox', { name: '下書きを編集' })).toHaveValue('下書きの本文')
      fireEvent.change(screen.getByRole('textbox', { name: '下書きを編集' }), { target: { value: '直した下書き' } })

      // Another tab and back: the edit is still open with its text.
      fireEvent.click(screen.getByRole('tab', { name: '変更' }))
      await waitFor(() => expect(screen.queryByRole('textbox', { name: '下書きを編集' })).not.toBeInTheDocument())
      fireEvent.click(screen.getByRole('tab', { name: /議論/u }))
      expect(await screen.findByRole('textbox', { name: '下書きを編集' })).toHaveValue('直した下書き')

      // Esc closes without asking and keeps the text for the next edit.
      fireEvent.keyDown(screen.getByRole('textbox', { name: '下書きを編集' }), { key: 'Escape' })
      expect(screen.queryByRole('textbox', { name: '下書きを編集' })).not.toBeInTheDocument()
      expect(globalThis.confirm).not.toHaveBeenCalled()
      fireEvent.click(screen.getByRole('button', { name: '下書き「下書きの本文」を編集' }))
      expect(await screen.findByRole('textbox', { name: '下書きを編集' })).toHaveValue('直した下書き')

      // Cancel asks first; declining keeps editing.
      fireEvent.click(screen.getByRole('button', { name: 'キャンセル' }))
      await waitFor(() => expect(globalThis.confirm).toHaveBeenCalledWith(expect.stringContaining('下書きの編集を破棄しますか？')))
      expect(screen.getByRole('textbox', { name: '下書きを編集' })).toHaveValue('直した下書き')

      // Feed the confirmed change into the same snapshot that the mock read returns.
      detailMocks.applyConfirmedMock.mockImplementationOnce((_client, _session, query, update) => {
        expect(query).toMatchObject({ iid: '120', kind: 'drafts', page: 1, projectId: '7' })
        detailMocks.drafts = update(detailMocks.drafts)
      })
      // A saved edit closes and leaves nothing kept.
      fireEvent.keyDown(screen.getByRole('textbox', { name: '下書きを編集' }), { ctrlKey: true, key: 'Enter' })
      await waitFor(() => expect(detailMocks.mutationRunMock).toHaveBeenCalledWith({ body: '直した下書き', draftId: 'draft-1', iid: '120', kind: 'editDraft', projectId: '7' }, undefined))
      await waitFor(() => expect(screen.queryByRole('textbox', { name: '下書きを編集' })).not.toBeInTheDocument())
      expect(actual.listUnsafeComposerTargets()).toEqual([])
      // The saved text shows at once, before a refetch brings it from GitLab.
      fireEvent.click(screen.getByRole('button', { name: '下書き「直した下書き」を編集' }))
      expect(await screen.findByRole('textbox', { name: '下書きを編集' })).toHaveValue('直した下書き')
    } finally {
      actual.clearComposerBufferStore()
    }
  })

  it('drops a cancelled draft edit once confirmed', async () => {
    const actual = await vi.importActual<typeof import('../../components/useComposerBuffer')>('../../components/useComposerBuffer')
    detailMocks.useComposerBufferMock.mockImplementation(actual.useComposerBuffer)
    detailMocks.drafts = [{ body: '下書きの本文', discussionId: null, id: 'draft-1', position: null }]
    globalThis.confirm = vi.fn(() => true)
    renderDetail('discussion')
    try {
      fireEvent.click(await screen.findByRole('button', { name: '下書き「下書きの本文」を編集' }))
      fireEvent.change(await screen.findByRole('textbox', { name: '下書きを編集' }), { target: { value: '直した下書き' } })
      expect(actual.listUnsafeComposerTargets()).toEqual([{ iid: '120', inputs: ['未公開レビューの編集'], projectId: '7', projectPath: '', title: 'Read-only integration sample' }])
      fireEvent.click(screen.getByRole('button', { name: 'キャンセル' }))
      await waitFor(() => expect(screen.queryByRole('textbox', { name: '下書きを編集' })).not.toBeInTheDocument())
      expect(actual.listUnsafeComposerTargets()).toEqual([])
      expect(detailMocks.mutationRunMock).not.toHaveBeenCalled()
    } finally {
      actual.clearComposerBufferStore()
    }
  })

  it('moves between commits with the arrow keys and says why a commit cannot be commented', async () => {
    detailMocks.commits = [{ id: 'aaaaaaaa1', title: '最初のコミット' }, { id: 'bbbbbbbb2', title: '次のコミット内容' }]
    renderDetail('changes')
    // GitLab lists the newest first; the row puts it at the right.
    const oldest = await screen.findByRole('button', { name: /次のコミット内容/u })
    // The row keeps the focused box as its tab stop, through a state update.
    act(() => oldest.focus())
    fireEvent.keyDown(oldest, { key: 'ArrowRight' })
    // Base UI moves the focus a microtask after the key.
    await waitFor(() => expect(screen.getByRole('button', { name: /最初のコミット/u })).toHaveFocus())
    // The local changes of the linked clone are the right end, where the focus stops.
    fireEvent.keyDown(document.activeElement as HTMLElement, { key: 'ArrowRight' })
    await waitFor(() => expect(screen.getByRole('button', { name: /^ローカルの変更/u })).toHaveFocus())
    fireEvent.keyDown(document.activeElement as HTMLElement, { key: 'ArrowRight' })
    await waitFor(() => expect(screen.getByRole('button', { name: /^ローカルの変更/u })).toHaveFocus())
    // The fixture's versions are not among these commits, so the menu of versions before a rebase is the left end.
    fireEvent.keyDown(document.activeElement as HTMLElement, { key: 'ArrowLeft' })
    await waitFor(() => expect(screen.getByRole('button', { name: /最初のコミット/u })).toHaveFocus())
    fireEvent.keyDown(document.activeElement as HTMLElement, { key: 'ArrowLeft' })
    await waitFor(() => expect(screen.getByRole('button', { name: /次のコミット内容/u })).toHaveFocus())
    fireEvent.keyDown(document.activeElement as HTMLElement, { key: 'ArrowLeft' })
    await waitFor(() => expect(screen.getByRole('button', { name: /^rebase前/u })).toHaveFocus())
    // One tab stop for the row: the box that last had the focus.
    expect(screen.getAllByRole('button').filter((button) => screen.getByRole('toolbar', { name: '比較対象' }).contains(button) && button.tabIndex === 0)).toEqual([screen.getByRole('button', { name: /^rebase前/u })])
    fireEvent.click(screen.getByRole('button', { name: /次のコミット内容/u }))
    expect(screen.getByText('コミット単位の表示では行コメントできません。MR全体で表示するとコメントできます。')).toBeInTheDocument()
  })

  it('folds the commit row over the maximized diff, and stays maximized when another commit is chosen there', async () => {
    detailMocks.commits = [{ id: 'aaaaaaaa1', title: '最初のコミット' }, { id: 'bbbbbbbb2', title: '次のコミット内容' }]
    renderDetail('changes')
    fireEvent.click(await screen.findByRole('button', { name: '差分を最大表示' }))
    const overlay = document.querySelector('[data-diff-maximized]')
    expect(overlay).toContainElement(screen.getByRole('button', { name: '最大表示を解除 (Esc)' }))
    expect(screen.queryByRole('toolbar', { name: '比較対象' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'コミットを表示' }))
    expect(overlay).toContainElement(screen.getByRole('toolbar', { name: '比較対象' }))
    fireEvent.click(screen.getByRole('button', { name: /次のコミット内容/u }))
    expect(document.querySelector('[data-diff-maximized]')).toBe(overlay)
    expect(screen.getByRole('button', { name: 'コミットを隠す' })).toHaveAttribute('aria-expanded', 'true')
    // With no diff drawn, as for Local changes without a linked clone, Esc still restores the view.
    fireEvent.click(screen.getByRole('button', { name: /^ローカルの変更/u }))
    expect(overlay?.querySelector('[data-diff-viewer]')).toBeNull()
    fireEvent.keyDown(document.body, { key: 'Escape' })
    expect(document.querySelector('[data-diff-maximized]')).toBeNull()
  })

  it('adds older commits to the row as its end comes near, keeping the ones listed', async () => {
    const observers: { callback: IntersectionObserverCallback; disconnect: () => void }[] = []
    vi.stubGlobal('IntersectionObserver', class {
      constructor(public callback: IntersectionObserverCallback, options?: IntersectionObserverInit) {
        if (options?.rootMargin?.includes('480px')) observers.push(this)
      }
      observe() { return undefined }
      disconnect() { const index = observers.indexOf(this); if (index >= 0) observers.splice(index, 1) }
    })
    detailMocks.commitPages = {
      1: [{ id: 'aaaaaaaa1', title: '一番新しいコミット' }, { id: 'bbbbbbbb2', title: '二番目のコミット' }],
      // A push moved the second commit down, so it comes again here.
      2: [{ id: 'bbbbbbbb2', title: '二番目のコミット' }, { id: 'cccccccc3', title: '三番目のコミット' }],
      3: [{ id: 'dddddddd4', title: '一番古いコミット' }],
    }
    const reach = async () => {
      await waitFor(() => expect(observers).toHaveLength(1))
      const observer = observers[0]
      await act(async () => observer.callback([{ isIntersecting: true } as IntersectionObserverEntry], observer as unknown as IntersectionObserver))
    }
    try {
      renderDetail('changes')
      const newest = await screen.findByRole('button', { name: /一番新しいコミット/u })
      const row = screen.getByRole('toolbar', { name: '比較対象' })
      row.getBoundingClientRect = () => new DOMRect(0, 0, 400, 40)
      // Adding the third commit moves this box 160 px to the right in content coordinates.
      newest.getBoundingClientRect = () => {
        const prepended = row.textContent?.includes('三番目のコミット') ? 160 : 0
        return new DOMRect(320 + prepended - row.scrollLeft, 0, 120, 40)
      }
      row.scrollLeft = 24
      fireEvent.scroll(row)
      expect(newest.getBoundingClientRect().right).toBe(416)
      expect(screen.queryByRole('button', { name: /三番目のコミット/u })).not.toBeInTheDocument()
      await reach()
      expect(await screen.findByRole('button', { name: /三番目のコミット/u })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: /一番新しいコミット/u })).toBeInTheDocument()
      expect(screen.getAllByRole('button', { name: /二番目のコミット/u })).toHaveLength(1)
      expect(row.scrollLeft).toBe(184)
      expect(newest.getBoundingClientRect().right).toBe(416)
      await reach()
      expect(await screen.findByRole('button', { name: /一番古いコミット/u })).toBeInTheDocument()
      // The last page was read, so nothing more is offered.
      expect(screen.queryByRole('button', { name: '古いコミット' })).not.toBeInTheDocument()
    } finally {
      detailMocks.commitPages = undefined
      vi.unstubAllGlobals()
    }
  })

  it('turns the commit row with the mouse wheel, and leaves the wheel to the page at its end', async () => {
    vi.stubGlobal('ResizeObserver', class { observe() { return undefined } disconnect() { return undefined } })
    detailMocks.commits = [{ id: 'aaaaaaaa1', title: '最初のコミット' }]
    try {
      renderDetail('changes')
      const row = await screen.findByRole('toolbar', { name: '比較対象' })
      Object.defineProperty(row, 'scrollWidth', { value: 1000 })
      Object.defineProperty(row, 'clientWidth', { value: 400 })
      expect(fireEvent.wheel(row, { deltaY: 200 })).toBe(false)
      expect(row.scrollLeft).toBe(200)
      // The end may be a fraction of a pixel short of the rounded widths.
      row.scrollLeft = 599.5
      expect(fireEvent.wheel(row, { deltaY: 200 })).toBe(true)
      expect(row.scrollLeft).toBe(599.5)
    } finally {
      vi.unstubAllGlobals()
    }
  })
})

describe('stepping through unresolved threads', () => {
  const original = detailMocks.discussions[1]
  beforeEach(() => {
    detailMocks.useComposerBufferMock.mockReset().mockReturnValue({ body: '', change: vi.fn(), discard: vi.fn(), error: null, persistenceStatus: 'saved' })
    detailMocks.discussions[1] = [{ ...detailMocks.discussion, notes: detailMocks.discussion.notes.map((note) => note.position ? { ...note, resolvable: true } : note) }]
    HTMLElement.prototype.scrollIntoView = vi.fn()
    return () => { detailMocks.discussions[1] = original }
  })

  function renderDetail(tab: 'discussion' | 'changes') {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(<QueryClientProvider client={client}><MergeRequestDetail initialMergeRequest={detailMocks.mergeRequest as MergeRequest} onBack={() => undefined} onTabChange={vi.fn()} tab={tab} /></QueryClientProvider>, { wrapper: keyMapWrapper() })
  }

  it('moves to the next unresolved thread with N in the discussion tab', async () => {
    renderDetail('discussion')
    await screen.findByText('位置コメント')
    fireEvent.keyDown(document.body, { key: 'n' })
    expect(document.activeElement?.getAttribute('data-note-id')).toBe('1001')
  })

  it('moves to the unresolved thread under the diff line with the header control', async () => {
    renderDetail('changes')
    const thread = await screen.findByRole('article', { name: 'Colleagueのスレッド' })
    fireEvent.click(screen.getByRole('button', { name: '次の未解決スレッド' }))
    expect(thread).toHaveFocus()
  })

  describe('across files in the changes tab', () => {
    const thread = (id: string, path: string, line: number, body: string) => ({ id, individualNote: false, notes: [{ author: { id: '99', name: `${body}の人`, username: 'colleague' }, body, createdAt: '2026-04-03T00:00:00.000Z', id: `note-${id}`, position: { ...detailMocks.position, newLine: line, newPath: path, oldLine: line, oldPath: path }, resolvable: true, resolved: false, system: false }] })
    const file = (path: string) => ({ ...detailMocks.diff, diff: '@@ -1,2 +1,2 @@\n first\n second\n', newPath: path, oldPath: path })
    beforeEach(() => {
      // The thread lands 8px below the top of the diff's scroll area.
      vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
        if (this.hasAttribute('data-diff-body')) return new DOMRect(0, 0, 500, 400)
        return this.hasAttribute('data-diff-thread') ? new DOMRect(0, 8, 200, 40) : new DOMRect()
      })
      return () => {
        detailMocks.diffPages = null
        vi.restoreAllMocks()
      }
    })
    const focusedThread = () => document.activeElement?.closest('[data-diff-thread]')?.getAttribute('data-diff-thread')

    it('continues to the next file with unresolved threads in file tree order, wrapping around', async () => {
      // GitLab returns README.md first; the tree lists folders first: lib/z.ts, src/example.ts, README.md.
      detailMocks.diffPages = { 1: [file('README.md'), file('src/example.ts'), file('lib/z.ts')] }
      detailMocks.discussions[1] = [thread('readme', 'README.md', 1, 'りーどみー'), thread('example', 'src/example.ts', 2, 'えぐざんぷる'), thread('z', 'lib/z.ts', 1, 'ぜっと')]
      renderDetail('changes')
      // It opens on the first file of the tree, whose thread is where threads land already.
      await screen.findByRole('article', { name: 'ぜっとの人のスレッド' })

      fireEvent.keyDown(document.body, { key: 'n' })
      await waitFor(() => expect(focusedThread()).toBe('example'))
      // README.md would open as a preview; a thread shortcut opens its source line.
      fireEvent.keyDown(document.body, { key: 'n' })
      await waitFor(() => expect(focusedThread()).toBe('readme'))
      fireEvent.keyDown(document.body, { key: 'n' })
      await waitFor(() => expect(focusedThread()).toBe('z'))
      fireEvent.keyDown(document.body, { key: 'p' })
      await waitFor(() => expect(focusedThread()).toBe('readme'))
    })

    it('steps on from a thread that could not scroll up to where threads land, as near the end of a file', async () => {
      vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ bottom: 340, height: 40, left: 0, right: 0, toJSON: () => ({}), top: 300, width: 0, x: 0, y: 300 })
      detailMocks.diffPages = { 1: [file('src/example.ts')] }
      detailMocks.discussions[1] = [thread('first', 'src/example.ts', 1, 'いち'), thread('second', 'src/example.ts', 2, 'に')]
      renderDetail('changes')
      await screen.findByRole('article', { name: 'いちの人のスレッド' })

      fireEvent.keyDown(document.body, { key: 'n' })
      await waitFor(() => expect(focusedThread()).toBe('first'))
      fireEvent.keyDown(document.body, { key: 'n' })
      await waitFor(() => expect(focusedThread()).toBe('second'))
      fireEvent.keyDown(document.body, { key: 'p' })
      await waitFor(() => expect(focusedThread()).toBe('first'))
    })

    it('lists the files of every diff page together and opens one from a later page at its thread', async () => {
      detailMocks.diffPages = { 1: [file('README.md')], 2: [file('src/example.ts')] }
      detailMocks.discussions[1] = [thread('example', 'src/example.ts', 2, 'えぐざんぷる')]
      renderDetail('changes')
      // The file heading counts the files of both pages. The first page's file stays, although the tree lists the other before it.
      await screen.findByText('2/2')
      expect(screen.queryByRole('button', { name: '差分の次のページ' })).not.toBeInTheDocument()
      expect(screen.queryByText('えぐざんぷる')).not.toBeInTheDocument()

      fireEvent.keyDown(document.body, { key: 'n' })
      await waitFor(() => expect(focusedThread()).toBe('example'))
    })
  })

  describe('while earlier discussions are not loaded', () => {
    const notify = vi.fn<(options: NotifyOptions) => () => void>(() => () => undefined)
    const thread = (id: string, line: number) => ({ id, individualNote: false, notes: [{ author: { id: '99', name: `${id}の人`, username: 'colleague' }, body: id, createdAt: '2026-04-03T00:00:00.000Z', id: `note-${id}`, position: { ...detailMocks.position, newLine: line, oldLine: line }, resolvable: true, resolved: false, system: false }] })
    beforeEach(() => {
      notify.mockReset()
      // The newest page and the one before it are loaded at first; page 1 is not.
      detailMocks.discussions = { 1: [thread('old', 1)], 2: [thread('middle', 2)], 3: [{ ...thread('new', 2), notes: thread('new', 2).notes.map((note) => ({ ...note, resolved: true })) }] }
      detailMocks.diffPages = { 1: [{ ...detailMocks.diff, diff: '@@ -1,2 +1,2 @@\n first\n second\n' }] }
      vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
        return this.hasAttribute('data-diff-thread') ? new DOMRect(0, 300, 200, 40) : new DOMRect(0, 0, 500, 400)
      })
      return () => {
        vi.restoreAllMocks()
        detailMocks.discussions = { 1: original }
        detailMocks.diffPages = null
      }
    })
    const renderNotified = (tab: 'discussion' | 'changes') => {
      const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
      const feedback = { choose: vi.fn(), confirm: vi.fn(), notify }
      render(<QueryClientProvider client={client}><FeedbackContext.Provider value={feedback}><MergeRequestDetail initialMergeRequest={detailMocks.mergeRequest as MergeRequest} onBack={() => undefined} onTabChange={vi.fn()} tab={tab} /></FeedbackContext.Provider></QueryClientProvider>, { wrapper: keyMapWrapper() })
    }

    it('shows the count as a minimum, and exactly once the rest is loaded from the notice', async () => {
      renderNotified('changes')
      expect(await screen.findByText('未解決 1件以上')).toBeInTheDocument()
      expect(screen.getByRole('tab', { name: /議論/u })).toHaveTextContent('1+')

      fireEvent.click(screen.getByRole('button', { name: '以前の議論をすべて読み込む' }))
      expect(await screen.findByText('未解決 2件')).toBeInTheDocument()
      expect(screen.getByRole('tab', { name: /議論/u })).not.toHaveTextContent('+')
      expect(screen.queryByRole('button', { name: '以前の議論をすべて読み込む' })).not.toBeInTheDocument()
    })

    it('offers the rest once when N goes round to where it started', async () => {
      renderNotified('changes')
      await screen.findByText('未解決 1件以上')
      fireEvent.keyDown(document.body, { key: 'n' })
      expect(notify).not.toHaveBeenCalled()
      fireEvent.keyDown(document.body, { key: 'n' })
      fireEvent.keyDown(document.body, { key: 'n' })
      expect(notify).toHaveBeenCalledTimes(1)
      const [{ actionLabel, onAction }] = notify.mock.calls[0]
      expect(actionLabel).toBe('以前の議論をすべて読み込む')
      act(() => onAction?.())
      expect(await screen.findByText('未解決 2件')).toBeInTheDocument()
    })

    it('says so when N finds nothing among the loaded ones', async () => {
      detailMocks.discussions[2] = []
      renderNotified('discussion')
      await screen.findByRole('button', { name: '以前の議論を読み込む' })
      fireEvent.keyDown(document.body, { key: 'n' })
      expect(notify).toHaveBeenCalledWith(expect.objectContaining({ actionLabel: '以前の議論をすべて読み込む', message: '読み込んでいない以前の議論に、未解決のスレッドが残っているかもしれません。' }))
    })
  })

  it('ignores N while typing', async () => {
    renderDetail('discussion')
    const input = await screen.findByRole('textbox', { name: 'コメント本文' })
    input.focus()
    fireEvent.keyDown(input, { key: 'n' })
    expect(input).toHaveFocus()
  })
})

describe('reactions and To-Dos', () => {
  const colleague = { id: '99', name: 'Colleague', username: 'colleague' }
  beforeEach(() => {
    detailMocks.useComposerBufferMock.mockReturnValue({ body: '', change: vi.fn(), discard: vi.fn(), error: null, persistenceStatus: 'saved' })
    detailMocks.mutationRunMock.mockReset().mockResolvedValue(true)
    detailMocks.mutationDetailedMock.mockClear()
    detailMocks.queryCalls.length = 0
    detailMocks.refreshKinds.length = 0
    detailMocks.discussions = { 1: [detailMocks.discussion] }
    detailMocks.noteAwards = [{ awards: [{ name: 'thumbsup', user: colleague }, { name: 'thumbsup', user: detailMocks.session.user }], noteId: '1002' }]
    detailMocks.mrAwards = [{ name: 'tada', user: colleague }]
    // GraphQL addresses the project by its path.
    Object.assign(detailMocks.mergeRequest, { projectPath: 'group/project' })
  })
  afterEach(() => {
    delete (detailMocks.mergeRequest as { projectPath?: string }).projectPath
  })

  function renderDetail(tab: 'discussion', client = new QueryClient({ defaultOptions: { queries: { retry: false } } })) {
    render(<QueryClientProvider client={client}><MergeRequestDetail initialMergeRequest={detailMocks.mergeRequest as MergeRequest} onBack={() => undefined} onTabChange={vi.fn()} tab={tab} /></QueryClientProvider>, { wrapper: keyMapWrapper() })
  }

  it('reads the shown comments\' reactions in one query and toggles the own reaction on a comment', async () => {
    renderDetail('discussion')
    const own = await screen.findByRole('button', { name: '👍 2人' })
    expect(own).toHaveAttribute('aria-pressed', 'true')
    // One query reaches back to the oldest comment on screen (system notes excluded).
    expect(detailMocks.queryCalls.filter((query) => (query as { kind?: string } | null)?.kind === 'noteAwards')).toContainEqual({ iid: '120', kind: 'noteAwards', projectPath: 'group/project', sinceNoteId: '1001' })

    fireEvent.click(own)
    await waitFor(() => expect(detailMocks.mutationRunMock).toHaveBeenCalledWith({ iid: '120', kind: 'removeAward', name: 'thumbsup', noteId: '1002', projectId: '7' }, undefined))
    expect(detailMocks.refreshKinds).toContain('noteAwards')
    // The accepted change is shown at once on the comment's reactions, then read back.
    const [, sessionId, awardsQuery, change] = detailMocks.applyConfirmedMock.mock.calls.at(-1) as [unknown, string, { kind: string }, (entries: Array<{ noteId: string; awards: Array<{ name: string; user: { id: string } }> }>) => Array<{ noteId: string; awards: unknown[] }>]
    expect(sessionId).toBe('session-42')
    expect(awardsQuery).toMatchObject({ kind: 'noteAwards', sinceNoteId: '1001' })
    expect(change([{ awards: [{ name: 'thumbsup', user: { id: '42' } }, { name: 'thumbsup', user: { id: '99' } }], noteId: '1002' }])).toEqual([{ awards: [{ name: 'thumbsup', user: { id: '99' } }], noteId: '1002' }])

    // Each comment by Colleague has its own add button; the first is the oldest.
    fireEvent.click(screen.getAllByRole('button', { name: 'Colleagueのコメントにリアクションを追加' })[0])
    fireEvent.click(await within(screen.getByRole('dialog')).findByRole('gridcell', { name: /:rocket:/u }))
    await waitFor(() => expect(detailMocks.mutationRunMock).toHaveBeenLastCalledWith(expect.objectContaining({ kind: 'addAward', name: 'rocket' }), undefined))
  })

  it('shows the MR\'s own reactions under its description', async () => {
    renderDetail('discussion')
    fireEvent.click(await screen.findByRole('button', { name: '🎉 1人' }))
    await waitFor(() => expect(detailMocks.mutationRunMock).toHaveBeenCalledWith({ iid: '120', kind: 'addAward', name: 'tada', projectId: '7' }, undefined))
    expect(detailMocks.refreshKinds).toContain('mrAwards')
  })

  it('offers to mark the MR\'s notification read from the loaded To-Do pages only', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const todo = { actionName: 'mentioned', author: colleague, body: '', createdAt: '2026-10-09T00:00:00.000Z', id: '501', iid: '120', projectId: '7', projectName: 'Project', title: 'Read-only integration sample', webUrl: 'https://gitlab.com/group/project/-/merge_requests/120#note_1001' }
    const other = { ...todo, id: '502', iid: '121' }
    // A request to review from more than two weeks ago is not a notification any more, so it is left alone.
    const requested = { ...todo, actionName: 'review_requested', id: '503', webUrl: '' }
    client.setQueryData(['gitlab', 'session-42', { kind: 'todos', page: 1 }], { error: null, snapshot: { completeness: 'complete', data: [other, requested, todo], fetchedAt: 1, nextPage: null, source: 'network' } })
    renderDetail('discussion', client)

    fireEvent.click(await screen.findByRole('button', { name: '通知を既読にする' }))
    await waitFor(() => expect(detailMocks.mutationDetailedMock).toHaveBeenCalledWith({ iid: '120', kind: 'markTodoDone', projectId: '7', todoId: '501' }))
    // The cached To-Dos change after the write, outside act, and the screen follows in a transition.
    await act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)))
    expect(screen.queryByRole('button', { name: '通知を既読にする' })).not.toBeInTheDocument()
    expect(detailMocks.queryCalls).not.toContainEqual(expect.objectContaining({ kind: 'todos' }))
  })

  describe('notifications of comments on screen', () => {
    beforeEach(() => {
      detailMocks.markReadMock.mockReset()
      // The tab scrolls below a header ending at 50; every comment sits at 100–140, on screen.
      vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
        const rect = (top: number, bottom: number) => ({ bottom, height: bottom - top, left: 0, right: 0, toJSON: () => ({}), top, width: 0, x: 0, y: top })
        if (this.matches('[data-scroll-area]')) return rect(50, 800)
        return rect(100, 140)
      })
      onTestFinished(() => { vi.restoreAllMocks(); detailMocks.unreadIds = ['1001'] })
    })

    function renderInMain(client: QueryClient) {
      render(<QueryClientProvider client={client}><main><MergeRequestDetail initialMergeRequest={detailMocks.mergeRequest as MergeRequest} onBack={() => undefined} onTabChange={vi.fn()} tab="discussion" /></main></QueryClientProvider>)
    }
    const todosKey = ['gitlab', 'session-42', { kind: 'todos', page: 1 }]
    const mention = { actionName: 'mentioned', author: colleague, body: '', createdAt: '2026-10-09T00:00:00.000Z', id: '601', iid: '120', projectId: '7', projectName: 'Project', title: 'Read-only integration sample', webUrl: 'https://gitlab.com/group/project/-/merge_requests/120#note_1001' }

    it('reads a comment on screen with its To-Do, keeps its mark for this visit, and reads one that comes later', async () => {
      const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
      client.setQueryData(todosKey, { error: null, snapshot: { completeness: 'complete', data: [mention], fetchedAt: 1, nextPage: null, source: 'network' } })
      detailMocks.markReadMock.mockImplementation((_ref: unknown, notes: Note[]) => { detailMocks.unreadIds = detailMocks.unreadIds.filter((id) => !notes.some((note) => note.id === id)) })
      renderInMain(client)
      await screen.findAllByText('未読コメント')
      expect(detailMocks.markReadMock).not.toHaveBeenCalled()

      await waitFor(() => expect(detailMocks.markReadMock).toHaveBeenCalledWith({ projectId: '7', iid: '120' }, [expect.objectContaining({ id: '1001' })]), { timeout: 3000 })
      await waitFor(() => expect(detailMocks.mutationDetailedMock).toHaveBeenCalledWith({ iid: '120', kind: 'markTodoDone', projectId: '7', todoId: '601' }))
      // What was new is still told apart, but there is nothing left to go to.
      await waitFor(() => expect(screen.queryByRole('button', { name: /^未読へ/u })).not.toBeInTheDocument())
      expect(screen.getByText('新着')).toBeInTheDocument()

      const reply = { ...detailMocks.discussion.notes[1], body: '新しい返信', createdAt: '2026-04-04T00:00:00.000Z', id: '1003' }
      detailMocks.discussions = { 1: [{ ...detailMocks.discussion, notes: [...detailMocks.discussion.notes, reply] }] }
      detailMocks.unreadIds = ['1003']
      fireEvent.click(screen.getByRole('button', { name: '更新' }))
      await screen.findAllByText('新しい返信')
      await waitFor(() => expect(detailMocks.markReadMock).toHaveBeenLastCalledWith({ projectId: '7', iid: '120' }, [expect.objectContaining({ id: '1003' })]), { timeout: 3000 })
      expect(screen.getAllByText('新着')).toHaveLength(2)
    })
  })
})
