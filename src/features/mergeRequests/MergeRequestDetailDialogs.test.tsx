import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { MergeRequest } from '../../types/gitlab'

const mocks = vi.hoisted(() => ({
  labels: [
    { color: null, description: '不具合', id: '1', name: 'bug' },
    { color: null, description: '', id: '2', name: 'review' },
  ],
  milestones: [{ dueDate: '2026-11-30', id: '5', state: 'active', title: 'v1.0', webUrl: null }],
  queries: [] as unknown[],
}))

vi.mock('../connections/connectionContext', () => ({
  useConnection: () => ({ session: { id: 'session-1' } }),
}))

vi.mock('../shared/useGitLabQuery', () => ({
  useGitLabQuery: (_sessionId: string | null, query: { kind: string }) => {
    mocks.queries.push(query)
    return { data: query.kind === 'labels' ? mocks.labels : mocks.milestones, error: null, loading: false, refreshing: false }
  },
}))

import { LabelsDialog, MilestoneDialog } from './MergeRequestDetailDialogs'

const mergeRequest = {
  iid: '3',
  labels: ['bug', 'wip'],
  milestone: { dueDate: null, id: '4', state: 'active', title: 'v0.9', webUrl: null },
  projectId: '7',
} as MergeRequest

describe('LabelsDialog', () => {
  beforeEach(() => { mocks.queries = [] })

  it('sends only the labels added and removed', async () => {
    const onSave = vi.fn(async () => true)
    const onClose = vi.fn()
    render(<LabelsDialog disabled={false} error={null} mergeRequest={mergeRequest} onClose={onClose} onSave={onSave} />)
    const dialog = screen.getByRole('dialog', { name: 'ラベルを編集' })
    // The label dialog searches the project's labels, ancestor groups included.
    expect(mocks.queries).toContainEqual({ kind: 'labels', page: 1, projectId: '7', search: '' })
    // A chip is no button of its own; its remove button, Base UI's ChipRemove, removes it.
    fireEvent.click(within(dialog).getByRole('button', { name: 'wip を外す' }))
    fireEvent.mouseDown(within(dialog).getByRole('combobox', { name: 'ラベル' }))
    fireEvent.click(await screen.findByRole('option', { name: /review/ }))
    expect(within(dialog).getByRole('combobox')).toHaveAttribute('aria-expanded', 'true')
    fireEvent.keyDown(within(dialog).getByRole('combobox'), { key: 'Escape' })
    fireEvent.click(within(dialog).getByRole('button', { name: '保存' }))
    await waitFor(() => expect(onSave).toHaveBeenCalledWith(['review'], ['wip']))
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
  })

  it('stays open with the choice and the reason when the save fails', async () => {
    const onClose = vi.fn()
    // An error of an earlier write is not about this save, so it shows only once this one failed.
    render(<LabelsDialog disabled={false} error="権限がありません" mergeRequest={mergeRequest} onClose={onClose} onSave={vi.fn(async () => false)} />)
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'wip を外す' }))
    fireEvent.click(screen.getByRole('button', { name: '保存' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('権限がありません')
    expect(onClose).not.toHaveBeenCalled()
    expect(screen.queryByRole('button', { name: 'wip を外す' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: '保存' })).toBeEnabled()
  })
})

describe('MilestoneDialog', () => {
  it('has nothing to remove without a milestone', () => {
    render(<MilestoneDialog disabled={false} error={null} mergeRequest={{ ...mergeRequest, milestone: null }} onClose={vi.fn()} onSave={vi.fn()} />)
    expect(screen.getByRole('button', { name: '保存' })).toBeDisabled()
    expect(screen.queryByRole('button', { name: 'マイルストーンを外す' })).not.toBeInTheDocument()
  })

  it('clears the milestone against the one the user saw, and says when that failed', async () => {
    const onSave = vi.fn(async () => false)
    render(<MilestoneDialog disabled={false} error={null} mergeRequest={mergeRequest} onClose={vi.fn()} onSave={onSave} />)
    const dialog = screen.getByRole('dialog', { name: 'マイルストーンを変更' })
    fireEvent.click(within(dialog).getByRole('button', { name: 'クリア' }))
    fireEvent.click(within(dialog).getByRole('button', { name: 'マイルストーンを外す' }))
    await waitFor(() => expect(onSave).toHaveBeenCalledWith(null, '4'))
    expect(await screen.findByRole('alert')).toHaveTextContent('マイルストーンを変更できませんでした。')
  })
})
