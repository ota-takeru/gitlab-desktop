import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { GitLabQuery, GitLabUser } from '../../types/gitlab'
import { MergeRequestPeopleDialog } from './MergeRequestPeopleDialog'

vi.mock('../connections/connectionContext', () => ({ useConnection: () => ({ session: { id: 'session-1', user: { id: 'user-1', name: '自分', username: 'me' } } }) }))
/** GitLab's answer to the MR's participants, and the queries asked. */
const people = vi.hoisted(() => ({ answer: {} as { data?: unknown; error?: unknown; loading?: boolean; snapshot?: { nextPage: number | null } }, asked: [] as unknown[] }))
vi.mock('../shared/useGitLabQuery', () => ({ useGitLabQuery: (_sessionId: string, query: GitLabQuery | null) => {
  if (query) people.asked.push(query)
  // A read without a query stays pending, as the real hook's.
  return { data: [], error: null, loading: !query, refreshing: false, snapshot: null, ...query?.kind === 'mrParticipants' ? people.answer : {} }
} }))
vi.mock('../shared/useDebouncedValue', () => ({ useDebouncedValue: (value: unknown) => value }))

beforeEach(() => { people.answer = {}; people.asked = [] })

const participants: GitLabUser[] = [
  { id: 'user-2', name: '太田 健', username: 'ota' },
  { id: 'user-3', name: '佐藤 花子', username: 'sato' },
]

const mergeRequest = { iid: '120', projectId: '7' }
const offered = () => screen.queryAllByRole('option').map((option) => /@(\S+)$/u.exec(option.textContent)?.[1])

describe('MergeRequestPeopleDialog', () => {
  it('stays open with the reason when the save fails', async () => {
    const onClose = vi.fn()
    render(<MergeRequestPeopleDialog current={[]} disabled={false} error="権限がありません" label="担当者" mergeRequest={mergeRequest} onClose={onClose} onSave={vi.fn(async () => false)} open />)
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '自分を追加' }))
    fireEvent.click(screen.getByRole('button', { name: '変更する' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('権限がありません')
    expect(onClose).not.toHaveBeenCalled()
  })

  it('offers the people GitLab finds in the whole MR after those known here, each once and without the user', () => {
    const mentioned = { id: 'user-4', name: '鈴木 一', username: 'suzuki' }
    people.answer = { data: [{ id: 'user-1', name: '自分', username: 'me' }, participants[1], mentioned] }
    render(<MergeRequestPeopleDialog current={[]} disabled={false} error={null} label="担当者" mergeRequest={mergeRequest} onClose={vi.fn()} onSave={vi.fn(async () => true)} open participants={participants} />)
    expect(people.asked).toContainEqual({ iid: '120', kind: 'mrParticipants', projectId: '7' })
    const input = screen.getByRole('combobox', { name: '担当者' })
    fireEvent.mouseDown(input)
    expect(offered()).toEqual(['ota', 'sato', 'suzuki'])

    // One character finds them too, as nothing is asked for it.
    fireEvent.change(input, { target: { value: '鈴' } })
    expect(offered()).toEqual(['suzuki'])
    expect(screen.queryByText(/候補をすべては取得できませんでした/u)).not.toBeInTheDocument()
  })

  it.each(['@suz', '＠suz'])('finds a person by a username typed as a mention: %s', (value) => {
    people.answer = { data: [{ id: 'user-4', name: '鈴木 一', username: 'suzuki' }] }
    render(<MergeRequestPeopleDialog current={[]} disabled={false} error={null} label="担当者" mergeRequest={mergeRequest} onClose={vi.fn()} onSave={vi.fn(async () => true)} open participants={participants} />)
    const input = screen.getByRole('combobox', { name: '担当者' })
    fireEvent.mouseDown(input)
    fireEvent.change(input, { target: { value } })
    expect(offered()).toEqual(['suzuki'])
    expect(people.asked).toContainEqual({ kind: 'users', page: 1, search: 'suz' })
  })

  it.each([
    ['GitLab does not answer', { data: null, error: new Error('offline') }],
    ['there are more than one page', { data: [], snapshot: { nextPage: 2 } }],
  ])('says that people are missing when %s, and still offers those known here', (_case, answer) => {
    people.answer = answer
    render(<MergeRequestPeopleDialog current={[]} disabled={false} error={null} label="担当者" mergeRequest={mergeRequest} onClose={vi.fn()} onSave={vi.fn(async () => true)} open participants={participants} />)
    expect(screen.getByText(/候補をすべては取得できませんでした/u)).toBeInTheDocument()
    fireEvent.mouseDown(screen.getByRole('combobox', { name: '担当者' }))
    expect(offered()).toEqual(['ota', 'sato'])
  })

  it('offers the MR participants before typing and filters them by one character of a Japanese name', () => {
    render(<MergeRequestPeopleDialog current={[]} disabled={false} error={null} label="レビュアー" mergeRequest={mergeRequest} onClose={vi.fn()} onSave={vi.fn(async () => true)} open participants={participants} />)
    const input = screen.getByRole('combobox', { name: 'レビュアー' })

    fireEvent.mouseDown(input)
    expect(screen.getByRole('option', { name: /@ota/u })).toBeInTheDocument()
    expect(screen.getByRole('option', { name: /@sato/u })).toBeInTheDocument()

    fireEvent.change(input, { target: { value: '佐' } })
    expect(screen.getByRole('option', { name: /@sato/u })).toBeInTheDocument()
    expect(screen.queryByRole('option', { name: /@ota/u })).not.toBeInTheDocument()

    // The name's space may be left out.
    fireEvent.change(input, { target: { value: '太田健' } })
    expect(screen.getByRole('option', { name: /@ota/u })).toBeInTheDocument()
  })

  it('asks for a longer text, rather than searching on, when there is nobody to offer and nothing is searched for', () => {
    render(<MergeRequestPeopleDialog current={[]} disabled={false} error={null} label="担当者" mergeRequest={mergeRequest} onClose={vi.fn()} onSave={vi.fn(async () => true)} open />)
    fireEvent.mouseDown(screen.getByRole('combobox', { name: '担当者' }))
    expect(screen.getByText(/^2文字以上入力してください/u)).toBeInTheDocument()
    expect(screen.queryByText(/^検索中…/u)).not.toBeInTheDocument()
  })

  it('says that people are being looked for while the comments are read, and offers them as they come', () => {
    const dialog = (loading: boolean) => <MergeRequestPeopleDialog current={[]} disabled={false} error={null} label="担当者" mergeRequest={mergeRequest} onClose={vi.fn()} onSave={vi.fn(async () => true)} open participants={loading ? [] : participants} participantsLoading={loading} />
    const view = render(dialog(true))
    fireEvent.mouseDown(screen.getByRole('combobox', { name: '担当者' }))
    expect(screen.getByText(/^検索中…/u)).toBeInTheDocument()

    view.rerender(dialog(false))
    expect(screen.getByRole('option', { name: /@sato/u })).toBeInTheDocument()
    expect(screen.queryByText(/^検索中…/u)).not.toBeInTheDocument()
  })
})
