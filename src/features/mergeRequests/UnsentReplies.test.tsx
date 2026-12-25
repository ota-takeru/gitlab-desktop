import { clearMocks, mockIPC } from '@tauri-apps/api/mocks'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { FeedbackProvider } from '../../components/Feedback'
import { clearComposerBufferStore, createComposerBackendKey, createComposerBufferKey, flushComposerBuffers } from '../../components/useComposerBuffer'
import { renderWithQueries } from '../../test/renderWithQueries'
import { keyMapWrapper } from '../../test/WithKeyMap'
import type { Diff, Discussion, Draft, GitLabQuery, GitLabSession, MergeRequest, Position } from '../../types/gitlab'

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
let drafts: Draft[]
let answerWrite: Promise<null> | null

function answer(query: GitLabQuery): unknown {
  switch (query.kind) {
    case 'mr': return mergeRequest
    case 'diffs': return query.page === 1 ? diffs : []
    case 'discussions': return discussions
    case 'drafts': return drafts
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
  drafts = []
  answerWrite = null
  Object.defineProperty(globalThis, 'isTauri', { configurable: true, value: true })
  mockIPC((command, args) => {
    const payload = (args ?? {}) as Record<string, unknown>
    switch (command) {
      case 'query_gitlab': {
        const { mode, query } = payload.input as { mode: string; query: GitLabQuery }
        return mode === 'cache' ? null : { completeness: 'complete', data: answer(query), fetchedAt: Date.now(), nextPage: null, source: 'network', totalPages: 1 }
      }
      case 'mutate_gitlab': writes.push((payload.input as { action: { kind: string; body?: string } }).action); return answerWrite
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

describe('a click elsewhere while something is being written', () => {
  const InApp = keyMapWrapper()
  const openInApp = () => renderWithQueries(<InApp><FeedbackProvider><MergeRequestDetail initialMergeRequest={mergeRequest} /></FeedbackProvider></InApp>)
  const press = (element: Element, init: MouseEventInit = {}) => { fireEvent.pointerDown(element, init); fireEvent.click(element, init) }
  const heading = () => screen.getByRole('heading', { level: 1 })
  const field = (name: string) => screen.queryByRole('textbox', { name })
  const typeIn = async (name: string, value: string) => {
    const input = await screen.findByRole('textbox', { name })
    await waitFor(() => expect(input).toBeEnabled())
    fireEvent.change(input, { target: { value } })
  }
  const lineButton = async (line: number) => await screen.findByRole('button', { name: `${PATH}の${line}行目にコメント` })
  const lineEditor = () => document.querySelector('[data-diff-threads] [data-composer]')
  const unsentLine = () => screen.queryByRole('region', { name: /^行コメント（/u })

  it('closes a reply, shows its text, and does what it was made for', async () => {
    openInApp()
    openTab('議論')
    await write('first', '書きかけの返信')
    press(within(await threadOf('second')).getByRole('button', { name: '返信' }))
    expect(await unsentIn('first')).toHaveTextContent('書きかけの返信')
    expect(await editorIn('second')).toHaveValue('')
    // Nothing written: the field is back.
    press(heading())
    expect(await within(await threadOf('second')).findByRole('button', { name: '返信' })).toBeInTheDocument()
    // Going on takes the focus, with the caret where it was.
    fireEvent.click(within(await unsentIn('first')).getByRole('button', { name: '続きを書く' }))
    expect(await editorIn('first')).toHaveFocus()
  })

  it('leaves a reply open for the controls that belong to it, and while it is being sent', async () => {
    openInApp()
    openTab('議論')
    await write('first', '破棄する返信')
    press(within(await threadOf('first')).getByRole('button', { name: '入力を破棄' }))
    expect(await editorIn('first')).toHaveValue('')
    press(screen.getByRole('button', { name: '元に戻す' }))
    expect(await editorIn('first')).toHaveValue('破棄する返信')

    let refuse!: (error: unknown) => void
    answerWrite = new Promise<null>((_, reject) => { refuse = reject })
    press(within(await threadOf('first')).getByRole('button', { name: '返信' }))
    await waitFor(() => expect(writes).toHaveLength(1))
    press(heading())
    expect(await editorIn('first')).toHaveValue('破棄する返信')
    await act(async () => { refuse({ kind: 'validation', message: 'refused' }) })
  })

  it('closes an empty line comment, and shows one with text under its line', async () => {
    openInApp()
    openTab('変更')
    press(await lineButton(2))
    await waitFor(() => expect(lineEditor()).toBeInTheDocument())
    press(heading())
    expect(lineEditor()).not.toBeInTheDocument()
    expect(unsentLine()).not.toBeInTheDocument()

    press(await lineButton(2))
    await typeIn('コメント本文', '書きかけの行コメント')
    press(heading())
    expect(lineEditor()).not.toBeInTheDocument()
    expect(unsentLine()).toHaveTextContent('書きかけの行コメント')
    fireEvent.click(within(unsentLine()!).getByRole('button', { name: '続きを書く' }))
    expect(await screen.findByRole('textbox', { name: 'コメント本文' })).toHaveValue('書きかけの行コメント')
    expect(unsentLine()).not.toBeInTheDocument()
  })

  it('moves a line comment with its text to the lines chosen with the 「+」', async () => {
    openInApp()
    openTab('変更')
    press(await lineButton(2))
    await typeIn('コメント本文', '範囲へのコメント')
    // Upwards the last line stays, downwards the text goes to another one.
    press(await lineButton(1), { shiftKey: true })
    expect(await screen.findByText(`${PATH}:1〜2 にコメント`)).toBeInTheDocument()
    expect(field('コメント本文')).toHaveValue('範囲へのコメント')
    press(await lineButton(3), { shiftKey: true })
    expect(await screen.findByText(new RegExp(`^${PATH}:\\d〜3 にコメント$`, 'u'))).toBeInTheDocument()
    await waitFor(() => expect(field('コメント本文')).toHaveValue('範囲へのコメント'))
  })

  it.each([
    ['an own comment', '自分のコメント', 'コメントを編集', /のコメント「元の本文」を編集$/u],
    ['a draft of the review', '下書き', '下書きを編集', /^下書き「元の本文」を編集$/u],
  ])('closes the edit of %s and marks it when it was changed', async (_, kind, name, pencil) => {
    if (kind === '下書き') drafts = [{ body: '元の本文', discussionId: null, id: 'draft-1', position: null }]
    else discussions = [{ id: 'own', individualNote: false, notes: [{ ...thread('own', '元の本文').notes[0], author: session.user, position: null }] }]
    openInApp()
    openTab('議論')
    fireEvent.click(await screen.findByRole('button', { name: pencil }))
    await waitFor(() => expect(field(name)).toHaveValue('元の本文'))
    press(heading())
    expect(field(name)).not.toBeInTheDocument()
    expect(screen.queryByText('編集中')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: pencil }))
    await typeIn(name, '直した本文')
    press(heading())
    expect(field(name)).not.toBeInTheDocument()
    expect(screen.getByText('編集中')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: pencil }))
    await waitFor(() => expect(field(name)).toHaveValue('直した本文'))
    expect(writes).toEqual([])
  })

  it('closes the description only while it is unchanged, as no draft of it is kept', async () => {
    openInApp()
    openTab('議論')
    fireEvent.click(await screen.findByRole('button', { name: '説明を編集' }))
    expect(await screen.findByRole('textbox', { name: '説明を編集' })).toBeInTheDocument()
    press(heading())
    expect(field('説明を編集')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '説明を編集' }))
    await typeIn('説明を編集', '書きかけの説明')
    press(heading())
    expect(field('説明を編集')).toHaveValue('書きかけの説明')
  })
})
