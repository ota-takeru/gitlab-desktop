import { clearMocks, mockIPC } from '@tauri-apps/api/mocks'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { FeedbackProvider } from '../../components/Feedback'
import { clearComposerBufferStore, createComposerBackendKey, createComposerBufferKey, flushComposerBuffers } from '../../components/useComposerBuffer'
import { renderWithQueries } from '../../test/renderWithQueries'
import type { Diff, Discussion, GitLabQuery, GitLabSession, MergeRequest, Position } from '../../types/gitlab'

const { session } = vi.hoisted(() => ({
  session: { id: 'session-42', instanceUrl: 'https://gitlab.example.com', serverVersion: '18.0', user: { id: '42', name: 'Reviewer', username: 'reviewer' } } satisfies GitLabSession,
}))

vi.mock('../connections/connectionContext', async (importOriginal) => ({ ...await importOriginal<object>(), useConnection: () => ({ session }) }))

import { MergeRequestDetail } from './MergeRequestDetail'

const PATH = 'src/example.ts'
const refs = { baseSha: 'a'.repeat(40), headSha: 'c'.repeat(40), startSha: 'a'.repeat(40) }
const author = { id: '99', name: 'Author', username: 'author' }
const mergeRequest = {
  id: '120', iid: '120', projectId: '7', title: 'Sample', description: '', state: 'opened', webUrl: 'https://gitlab.example.com/group/project/-/merge_requests/120',
  author, sourceBranch: 'feature', targetBranch: 'main', createdAt: '2026-04-01T00:00:00.000Z', updatedAt: '2026-04-03T00:00:00.000Z',
  diffRefs: refs, headSha: refs.headSha, reviewers: [session.user],
} as unknown as MergeRequest
const diffs: Diff[] = [{ collapsed: false, deletedFile: false, diff: '@@ -1,2 +1,3 @@\n line one\n+added line\n line two\n', newFile: false, newPath: PATH, oldPath: PATH, renamedFile: false, tooLarge: false }]
const position: Position = { ...refs, newLine: 2, newPath: PATH, oldPath: PATH, positionType: 'text' }
const thread = (id: string, body: string, resolved = false): Discussion => ({ id, individualNote: false, notes: [{ author, body, createdAt: '2026-04-02T00:00:00.000Z', id: `note-${id}`, position, resolvable: true, resolved, system: false }] })

const savedKey = (discussionId: string) => createComposerBackendKey(createComposerBufferKey(session, '7', '120', discussionId))

let saved: Map<string, string>
let discussions: Discussion[]
let writes: Array<{ kind: string; body?: string }>

function answer(query: GitLabQuery): unknown {
  switch (query.kind) {
    case 'mr': return mergeRequest
    case 'diffs': return query.page === 1 ? diffs : []
    case 'discussions': return discussions
    case 'noteDiscussion': return null
    case 'approvals': return { approvalsLeft: 0, approvalsRequired: 0, approved: false, approvedBy: [] }
    default: return []
  }
}

const open = () => renderWithQueries(<FeedbackProvider><MergeRequestDetail initialMergeRequest={mergeRequest} /></FeedbackProvider>)
const openTab = (name: string) => fireEvent.click(screen.getByRole('tab', { name: new RegExp(`^${name}`, 'u') }))
const threadOf = async (id: string) => await waitFor(() => {
  const element = document.querySelector<HTMLElement>(`[data-discussion-id="${id}"]`)
  if (!element) throw new Error(`no thread ${id}`)
  return element
})
const replyIn = async (id: string) => fireEvent.click(await within(await threadOf(id)).findByRole('button', { name: '返信' }))
const editorIn = async (id: string) => await within(await threadOf(id)).findByRole('textbox', { name: 'コメント本文' })
const write = async (id: string, body: string) => {
  await replyIn(id)
  const editor = await editorIn(id)
  await waitFor(() => expect(editor).toBeEnabled())
  fireEvent.change(editor, { target: { value: body } })
}
const unsentIn = async (id: string) => await within(await threadOf(id)).findByRole('region', { name: '編集中の返信' })

beforeEach(() => {
  clearComposerBufferStore()
  saved = new Map()
  discussions = [thread('first', '一つ目の指摘'), thread('second', '二つ目の指摘')]
  writes = []
  Object.defineProperty(globalThis, 'isTauri', { configurable: true, value: true })
  mockIPC((command, args) => {
    const payload = (args ?? {}) as Record<string, unknown>
    switch (command) {
      case 'query_gitlab': {
        const { mode, query } = payload.input as { mode: string; query: GitLabQuery }
        return mode === 'cache' ? null : { completeness: 'complete', data: answer(query), fetchedAt: Date.now(), nextPage: null, source: 'network', totalPages: 1 }
      }
      case 'mutate_gitlab': writes.push((payload.input as { action: { kind: string; body?: string } }).action); return null
      case 'get_local_draft': {
        const body = saved.get(String(payload.key))
        return body === undefined ? null : { body, updatedAt: 1 }
      }
      case 'list_local_drafts': return [...saved].map(([key, body]) => ({ body, key, updatedAt: 1 }))
      case 'set_local_draft':
        if (payload.body) saved.set(String(payload.key), String(payload.body))
        else saved.delete(String(payload.key))
        return null
      default: return null
    }
  })
})

afterEach(() => {
  clearComposerBufferStore()
  clearMocks()
  Reflect.deleteProperty(globalThis, 'isTauri')
})

describe('a reply written in a thread and not sent', () => {
  it('is shown whole in the reply field after closing, and goes on from there', async () => {
    open()
    openTab('議論')
    await write('first', '必要です。\n\n- 理由その1\n- 理由その2')
    fireEvent.click(within(await threadOf('first')).getByRole('button', { name: '閉じる' }))

    const unsent = await unsentIn('first')
    expect(unsent).toHaveTextContent('編集中')
    expect(within(unsent).getAllByRole('listitem').map((item) => item.textContent)).toEqual(['理由その1', '理由その2'])
    expect(within(await threadOf('first')).queryByRole('button', { name: '返信' })).not.toBeInTheDocument()
    expect(within(await threadOf('second')).getByRole('button', { name: '返信' })).toBeInTheDocument()

    fireEvent.click(within(unsent).getByRole('button', { name: '続きを書く' }))
    expect(await editorIn('first')).toHaveValue('必要です。\n\n- 理由その1\n- 理由その2')
  })

  it('opens from a click in its text, but not from a link in it', async () => {
    saved.set(savedKey('first'), '[資料](https://example.com/doc) を見てください')
    open()
    openTab('議論')
    const unsent = await unsentIn('first')
    const link = within(unsent).getByRole('link')
    link.addEventListener('click', (event) => event.preventDefault())
    fireEvent.click(link)
    expect(await unsentIn('first')).toBeInTheDocument()
    fireEvent.click(within(unsent).getByText(/を見てください/u))
    expect(await editorIn('first')).toBeInTheDocument()
  })

  it('stays in view while another thread is replied to, and in the diff', async () => {
    open()
    openTab('議論')
    await write('first', '書きかけの返信')
    await replyIn('second')
    expect(await unsentIn('first')).toHaveTextContent('書きかけの返信')
    openTab('変更')
    const inDiff = await waitFor(() => {
      const element = document.querySelector<HTMLElement>('[data-diff-thread="first"]')
      if (!element) throw new Error('no thread in the diff')
      return element
    })
    expect(within(inDiff).getByRole('region', { hidden: true, name: '編集中の返信' })).toHaveTextContent('書きかけの返信')
  })

  it('is read from the device after a restart, and marked on a folded thread', async () => {
    discussions = [thread('first', '一つ目の指摘'), thread('second', '二つ目の指摘', true)]
    saved.set(savedKey('first'), '前回の返信')
    saved.set(savedKey('second'), '解決済みへの返信')
    open()
    openTab('議論')
    expect(await unsentIn('first')).toHaveTextContent('前回の返信')
    const folded = await threadOf('second')
    expect(await within(folded).findByText('編集中')).toBeInTheDocument()
    expect(folded).not.toHaveTextContent('解決済みへの返信')
  })

  it.each([
    ['sent', '返信', 'reply'],
    ['added to the review', 'レビューに追加', 'saveDraft'],
  ])('is gone once %s, though the device listed it before', async (_, button, kind) => {
    saved.set(savedKey('first'), '前回の返信')
    open()
    openTab('議論')
    fireEvent.click(within(await unsentIn('first')).getByRole('button', { name: '続きを書く' }))
    await waitFor(async () => expect(await editorIn('first')).toHaveValue('前回の返信'))
    fireEvent.click(within(await threadOf('first')).getByRole('button', { name: button }))
    await waitFor(() => expect(writes).toEqual([expect.objectContaining({ body: '前回の返信', kind })]))
    expect(await within(await threadOf('first')).findByRole('button', { name: '返信' })).toBeInTheDocument()
    expect(within(await threadOf('first')).queryByRole('region', { name: '編集中の返信' })).not.toBeInTheDocument()
  })

  it('is gone once discarded, and back with the undo', async () => {
    saved.set(savedKey('first'), '前回の返信')
    open()
    openTab('議論')
    fireEvent.click(within(await unsentIn('first')).getByRole('button', { name: '続きを書く' }))
    fireEvent.click(await within(await threadOf('first')).findByRole('button', { name: '入力を破棄' }))
    fireEvent.click(within(await threadOf('first')).getByRole('button', { name: '閉じる' }))
    expect(await within(await threadOf('first')).findByRole('button', { name: '返信' })).toBeInTheDocument()
    await act(async () => { await flushComposerBuffers() })
    expect(saved.size).toBe(0)
    fireEvent.click(screen.getByRole('button', { name: '元に戻す' }))
    expect(await unsentIn('first')).toHaveTextContent('前回の返信')
  })
})
