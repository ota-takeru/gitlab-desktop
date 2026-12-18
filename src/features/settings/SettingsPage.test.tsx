import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { CacheSettings } from './SettingsPage'
import { clearGitLabCache } from '../../lib/gitlab'
import { clearLocalDrafts } from '../../lib/localDrafts'
import { clearCommentBuffers, flushComposerBuffers } from '../../components/useComposerBuffer'

vi.mock('../../lib/gitlab', () => ({ clearGitLabCache: vi.fn() }))
vi.mock('../../lib/localDrafts', () => ({ clearLocalDrafts: vi.fn() }))
vi.mock('../../components/useComposerBuffer', () => ({ clearCommentBuffers: vi.fn(), flushComposerBuffers: vi.fn() }))

beforeEach(() => {
  vi.clearAllMocks()
  vi.spyOn(globalThis, 'confirm').mockReturnValue(true)
  render(<CacheSettings sessionId="session-1" />)
})
afterEach(() => { vi.restoreAllMocks() })

const discard = () => fireEvent.click(screen.getByRole('button', { name: '未送信コメントをすべて破棄' }))

it('clears fetched data without touching unsent text', async () => {
  fireEvent.click(screen.getByRole('button', { name: 'キャッシュを削除' }))
  expect(await screen.findByText('アカウントのキャッシュを削除しました。')).toBeVisible()
  expect(clearGitLabCache).toHaveBeenCalledWith('session-1')
  expect(clearLocalDrafts).not.toHaveBeenCalled()
  expect(clearCommentBuffers).not.toHaveBeenCalled()
})

it('preserves input on failed flush and permits a new explicit discard', async () => {
  vi.mocked(flushComposerBuffers).mockResolvedValueOnce(false).mockResolvedValueOnce(true)
  discard()
  expect(await screen.findByText('未送信コメントを保存できないため、入力を保持しています。')).toBeVisible()
  expect(clearLocalDrafts).not.toHaveBeenCalled()
  expect(clearCommentBuffers).not.toHaveBeenCalled()
  discard()
  expect(await screen.findByText('未送信コメントを破棄しました。')).toBeVisible()
  expect(clearLocalDrafts).toHaveBeenCalledWith('session-1')
  expect(clearCommentBuffers).toHaveBeenCalledOnce()
  expect(clearGitLabCache).not.toHaveBeenCalled()
})

it('keeps the in-memory draft when the local delete fails', async () => {
  vi.mocked(flushComposerBuffers).mockResolvedValueOnce(true)
  vi.mocked(clearLocalDrafts).mockRejectedValueOnce(new Error('storage'))
  discard()
  expect(await screen.findByText('未送信コメントを破棄できませんでした。入力を保持しています。')).toBeVisible()
  expect(clearCommentBuffers).not.toHaveBeenCalled()
})
