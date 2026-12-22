import { clearMocks, mockIPC } from '@tauri-apps/api/mocks'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'

import { FeedbackProvider } from '../../components/Feedback'
import { appendComposerBuffer, clearComposerBufferStore, createComposerBackendKey, createComposerBufferKey } from '../../components/useComposerBuffer'
import { renderWithQueries } from '../../test/renderWithQueries'
import type { Diff, Discussion, GitLabQuery, GitLabSession, MergeRequest, Position } from '../../types/gitlab'

const { session } = vi.hoisted(() => ({
  session: { id: 'session-42', instanceUrl: 'https://gitlab.example.com', serverVersion: '18.0', user: { id: '42', name: 'Reviewer', username: 'reviewer' } } satisfies GitLabSession,
}))

vi.mock('../connections/connectionContext', async (importOriginal) => ({ ...await importOriginal<object>(), useConnection: () => ({ session }) }))

import { MergeRequestDetail } from './MergeRequestDetail'

const PATH = 'src/example.ts'
const oldRefs = { baseSha: 'a'.repeat(40), headSha: 'b'.repeat(40), startSha: 'a'.repeat(40) }
const newRefs = { baseSha: 'a'.repeat(40), headSha: 'c'.repeat(40), startSha: 'a'.repeat(40) }
const author = { id: '99', name: 'Author', username: 'author' }
/** Line 2 of the old version is line 3 of the new one, which has a line added above it. */
const lineAddedAbove = '@@ -1,3 +1,4 @@\n line one\n+added line\n line two\n line three\n'

function diffOf(diff: string, changes: Partial<Diff> = {}): Diff {
  return { collapsed: false, deletedFile: false, diff, newFile: false, newPath: PATH, oldPath: PATH, renamedFile: false, tooLarge: false, ...changes }
}

function mergeRequest(diffRefs = newRefs): MergeRequest {
  return {
    id: '120', iid: '120', projectId: '7', title: 'Sample', description: '', state: 'opened', webUrl: 'https://gitlab.example.com/group/project/-/merge_requests/120',
    author, sourceBranch: 'feature', targetBranch: 'main', createdAt: '2026-04-01T00:00:00.000Z', updatedAt: '2026-04-03T00:00:00.000Z',
    diffRefs, headSha: diffRefs.headSha, reviewers: [session.user],
  } as unknown as MergeRequest
}

function position(refs: typeof oldRefs, line: Partial<Position> = { newLine: 2, oldLine: 2 }): Position {
  return { ...refs, newPath: PATH, oldPath: PATH, positionType: 'text', ...line }
}

const bufferKey = (at?: Position, iid = '120') => createComposerBufferKey(session, '7', iid, 'new', at)
const savedKey = (at?: Position, iid = '120') => createComposerBackendKey(bufferKey(at, iid))

/** The native side: its saved unsent text, and GitLab's answers. */
let saved: Map<string, string>
/** The MR's current diff, and the changes from the old version to the current one. */
let diffs: Diff[]
let compared: Diff[]
let failList: boolean
let failSave: (key: string) => boolean
let writes: string[]

function answer(query: GitLabQuery): unknown {
  switch (query.kind) {
    case 'mr': return mergeRequest()
    case 'diffs': return query.page === 1 ? diffs : []
    case 'versionCompare': return query.fromSha === oldRefs.headSha && query.toSha === newRefs.headSha ? compared : []
    case 'noteDiscussion': return null
    case 'approvals': return { approvalsLeft: 0, approvalsRequired: 0, approved: false, approvedBy: [] }
    default: return [] satisfies Discussion[]
  }
}

const openMergeRequest = () => renderWithQueries(<FeedbackProvider><MergeRequestDetail initialMergeRequest={mergeRequest()} /></FeedbackProvider>)
const openTab = (name: string) => fireEvent.click(screen.getByRole('tab', { name: new RegExp(`^${name}`, 'u') }))
const list = () => screen.findByRole('region', { name: '古い版の行に付いた未送信コメント' })
const press = async (label: string) => fireEvent.click(within(await list()).getByRole('button', { name: new RegExp(`^${label}: `, 'u') }))

beforeEach(() => {
  clearComposerBufferStore()
  saved = new Map()
  diffs = [diffOf(lineAddedAbove)]
  compared = [diffOf(lineAddedAbove)]
  failList = false
  failSave = () => false
  writes = []
  Object.defineProperty(globalThis, 'isTauri', { configurable: true, value: true })
  mockIPC((command, args) => {
    const payload = (args ?? {}) as Record<string, unknown>
    switch (command) {
      case 'query_gitlab': {
        const { mode, query } = payload.input as { mode: string; query: GitLabQuery }
        return mode === 'cache' ? null : { completeness: 'complete', data: answer(query), fetchedAt: Date.now(), nextPage: null, source: 'network', totalPages: 1 }
      }
      case 'mutate_gitlab': writes.push(JSON.stringify(payload.input)); return null
      case 'get_local_draft': {
        const body = saved.get(String(payload.key))
        return body === undefined ? null : { body, updatedAt: 1 }
      }
      case 'list_local_drafts':
        if (failList) throw { code: 'STORAGE', message: 'storage' }
        return [...saved].filter(([key]) => {
          const { iid, projectId } = JSON.parse(key) as { iid: string; projectId: string }
          return projectId === payload.projectId && iid === payload.iid
        }).map(([key, body]) => ({ body, key, updatedAt: 1 }))
      case 'set_local_draft': {
        const key = String(payload.key)
        if (failSave(key)) throw { code: 'STORAGE', message: 'storage' }
        if (payload.body) saved.set(key, String(payload.body))
        else saved.delete(key)
        return null
      }
      default: return null
    }
  })
})

afterEach(() => {
  clearComposerBufferStore()
  clearMocks()
  Reflect.deleteProperty(globalThis, 'isTauri')
})

describe('unsent line comments of an older version', () => {
  it('lists the text kept for a line after a push, which the same line no longer opens', async () => {
    saved.set(savedKey(position(oldRefs)), '古い版で書いた指摘')
    saved.set(savedKey(position(newRefs, { newLine: 3, oldLine: 2 })), '今の版の指摘')
    saved.set(savedKey(), '新規コメントの本文')
    saved.set(savedKey(position(oldRefs), '121'), '別のMRの指摘')
    openMergeRequest()
    openTab('議論')
    const outdated = await list()
    expect(within(outdated).getAllByRole('listitem')).toHaveLength(1)
    expect(outdated).toHaveTextContent('古い版で書いた指摘')
    expect(outdated).toHaveTextContent(`${PATH}:2 · 版 bbbbbbb`)

    // The changes tab says so too: under the line itself, the input is that of the current version.
    openTab('変更')
    expect(await screen.findByText('古い版の行に付いた未送信コメントが1件あります。')).toBeInTheDocument()
    fireEvent.click(await screen.findByRole('button', { name: `${PATH}の3行にコメント` }))
    const editor = await screen.findByRole('region', { name: 'レビューコメント入力' })
    await waitFor(() => expect(within(editor).getByRole('textbox')).toHaveValue('今の版の指摘'))
    fireEvent.click(screen.getByRole('button', { name: '議論タブで確認' }))
    expect(await list()).toHaveTextContent('古い版で書いた指摘')
    expect(saved.get(savedKey(position(oldRefs)))).toBe('古い版で書いた指摘')
    expect(writes).toEqual([])
  })

  it('lists text typed in this run once the head changes, before it is on the device', async () => {
    appendComposerBuffer(bufferKey(position(oldRefs)), '入力したばかりの指摘')
    openMergeRequest()
    openTab('議論')
    expect(await list()).toHaveTextContent('入力したばかりの指摘')
  })

  it('moves the text to where the line is now and opens its input there', async () => {
    saved.set(savedKey(position(oldRefs)), '古い版で書いた指摘')
    openMergeRequest()
    openTab('議論')
    await press('現在の行へ移す')
    // The discussion tab has an input of the same name, so take the one that names the line.
    const editor = (await screen.findByText(`${PATH}:3 にコメント`, undefined, { timeout: 5_000 })).closest<HTMLElement>('[role="region"], section')!
    expect(within(editor).getByRole('textbox')).toHaveValue('古い版で書いた指摘')
    await waitFor(() => expect(within(editor).getByRole('textbox')).toHaveFocus())
    expect(editor.closest('[data-diff-threads]')?.previousElementSibling).toHaveTextContent('line two')
    expect(screen.queryByText(/古い版の行に付いた未送信コメントが/u)).not.toBeInTheDocument()
    expect([...saved]).toEqual([[savedKey(position(newRefs, { newLine: 3, oldLine: 2 })), '古い版で書いた指摘']])
    expect(writes).toEqual([])
  })

  it.each([
    ['変更または削除', () => { compared = [diffOf('@@ -1,3 +1,3 @@\n line one\n-line two\n+line 2\n line three\n')] }],
    ['最新の差分に含まれていません', () => { diffs = [diffOf('@@ -40,1 +41,2 @@\n line forty\n+added\n')] }],
    ['確認できませんでした', () => { compared = [diffOf('', { tooLarge: true })] }],
  ])('leaves the text in the list when the line cannot be found: %s', async (reason, prepare) => {
    prepare()
    saved.set(savedKey(position(oldRefs)), '古い版で書いた指摘')
    openMergeRequest()
    openTab('議論')
    await press('現在の行へ移す')
    expect(await screen.findByText(new RegExp(reason, 'u'))).toBeInTheDocument()
    expect(await list()).toHaveTextContent('古い版で書いた指摘')
    expect([...saved]).toEqual([[savedKey(position(oldRefs)), '古い版で書いた指摘']])
  })

  it('moves the text to the new comment, after what it already holds, and puts the caret there', async () => {
    saved.set(savedKey(position(oldRefs)), '古い版で書いた指摘')
    saved.set(savedKey(), '書きかけ')
    openMergeRequest()
    openTab('議論')
    const input = await screen.findByRole('textbox', { name: 'コメント本文' })
    await waitFor(() => expect(input).toHaveValue('書きかけ'))
    await press('新規コメントへ移す')
    await waitFor(() => expect(input).toHaveValue('書きかけ\n古い版で書いた指摘'))
    await waitFor(() => expect(input).toHaveFocus())
    await waitFor(() => expect([...saved]).toEqual([[savedKey(), '書きかけ\n古い版で書いた指摘']]))
    expect(screen.queryByRole('region', { name: '古い版の行に付いた未送信コメント' })).not.toBeInTheDocument()
    expect(writes).toEqual([])
  })

  it('keeps the text where it was when its new place cannot be saved', async () => {
    saved.set(savedKey(position(oldRefs)), '古い版で書いた指摘')
    failSave = (key) => key === savedKey()
    openMergeRequest()
    openTab('議論')
    await press('新規コメントへ移す')
    expect(await screen.findByText(/本文は元の場所に残しています/u)).toBeInTheDocument()
    expect(await list()).toHaveTextContent('古い版で書いた指摘')
    expect(screen.getByRole('textbox', { name: 'コメント本文' })).toHaveValue('')
    expect([...saved]).toEqual([[savedKey(position(oldRefs)), '古い版で書いた指摘']])
  })

  it('copies the whole text and leaves it in the list', async () => {
    const writeText = vi.fn(async () => undefined)
    vi.stubGlobal('navigator', Object.assign(Object.create(navigator) as Navigator, { clipboard: { writeText } }))
    onTestFinished(() => { vi.unstubAllGlobals() })
    saved.set(savedKey(position(oldRefs)), '一行目\n\n二行目')
    openMergeRequest()
    openTab('議論')
    await press('本文をコピー')
    expect(await screen.findByText('本文をコピーしました')).toBeInTheDocument()
    expect(writeText).toHaveBeenCalledWith('一行目\n\n二行目')
    expect(within(await list()).getAllByRole('listitem')).toHaveLength(1)
  })

  it('discards only after a confirmation, and says when the device kept the text', async () => {
    saved.set(savedKey(position(oldRefs)), '古い版で書いた指摘')
    failSave = () => true
    openMergeRequest()
    openTab('議論')
    await press('破棄')
    fireEvent.click(await screen.findByRole('button', { name: '残す' }))
    await waitFor(() => expect(screen.queryByRole('button', { name: '残す' })).not.toBeInTheDocument())
    expect(await list()).toHaveTextContent('古い版で書いた指摘')

    await press('破棄')
    fireEvent.click(await screen.findByRole('button', { name: '破棄する' }))
    expect(await screen.findByText(/端末に保存した本文を削除できませんでした/u)).toBeInTheDocument()
    expect(await list()).toHaveTextContent('古い版で書いた指摘')

    failSave = () => false
    await waitFor(() => expect(screen.queryByRole('button', { name: '破棄する' })).not.toBeInTheDocument())
    await press('破棄')
    fireEvent.click(await screen.findByRole('button', { name: '破棄する' }))
    await waitFor(() => expect(saved.size).toBe(0))
    expect(screen.queryByRole('region', { name: '古い版の行に付いた未送信コメント' })).not.toBeInTheDocument()
  })

  it('says when the saved comments could not be read, and reads them again', async () => {
    saved.set(savedKey(position(oldRefs)), '古い版で書いた指摘')
    failList = true
    openMergeRequest()
    openTab('議論')
    await screen.findByText('古い版の行に付いた未送信コメントを端末から読み込めませんでした。')
    failList = false
    fireEvent.click(await screen.findByRole('button', { name: '再試行' }))
    expect(await list()).toHaveTextContent('古い版で書いた指摘')
  })
})
