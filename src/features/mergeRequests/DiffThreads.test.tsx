import { fireEvent, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { renderWithQueries as render } from '../../test/renderWithQueries'

import type { Discussion, GitLabUser } from '../../types/gitlab'
import type { ParsedLine } from './diffParser'
import { LineThreads, type ThreadView } from './DiffThreads'

const author: GitLabUser = { id: '2', name: '他の人', username: 'colleague' }
const line: ParsedLine = { commentable: true, kind: 'add', newLine: 3, newPath: 'a.ts', oldPath: 'a.ts', prefix: '+', text: 'x' }
const thread = (resolved: boolean): Discussion => ({ id: 'd1', individualNote: false, notes: [{ author, body: 'スレッドの本文', createdAt: '2026-01-01T00:00:00.000Z', id: 'n1', position: null, resolvable: true, resolved, system: false }] })
const view = (resolved: boolean, onResolve = vi.fn()): ThreadView => ({ actions: { disabled: false, onReply: vi.fn(), onResolve, replyComposer: null, replyDiscussionId: null }, threads: new Map([['n:3', [thread(resolved)]]]) })
const threads = (value: ThreadView) => <LineThreads line={line} view={value} />

describe('line threads in the diff', () => {
  it('starts a resolved thread folded and folds an open one when someone else resolves it', () => {
    const folded = render(threads(view(true)))
    expect(screen.queryByText('スレッドの本文')).not.toBeInTheDocument()
    folded.unmount()

    const open = render(threads(view(false)))
    expect(screen.getByText('スレッドの本文')).toBeInTheDocument()
    open.rerender(threads(view(true)))
    expect(screen.queryByText('スレッドの本文')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '表示' }))
    expect(screen.getByText('スレッドの本文')).toBeInTheDocument()
  })

  it('folds a thread resolved here once GitLab reports it resolved', () => {
    const onResolve = vi.fn()
    const open = render(threads(view(false, onResolve)))
    fireEvent.click(screen.getByRole('button', { name: /解決/u }))
    expect(onResolve).toHaveBeenCalledWith(expect.objectContaining({ id: 'd1' }), true)
    open.rerender(threads(view(true, onResolve)))
    expect(screen.queryByText('スレッドの本文')).not.toBeInTheDocument()
  })

  it('offers the reply in an open thread and puts the editor in place of the field', () => {
    const value = view(true)
    const shown = render(threads(value))
    expect(screen.queryByRole('button', { name: '返信' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '表示' }))
    fireEvent.click(screen.getByRole('button', { name: '返信' }))
    expect(value.actions?.onReply).toHaveBeenCalledWith(expect.objectContaining({ id: 'd1' }))

    shown.rerender(threads({ ...value, actions: { ...value.actions!, replyComposer: <p>返信の入力欄</p>, replyDiscussionId: 'd1' } }))
    expect(screen.getByText('返信の入力欄')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '返信' })).not.toBeInTheDocument()
  })
})
