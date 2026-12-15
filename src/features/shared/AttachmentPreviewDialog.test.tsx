import { fireEvent, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { renderWithQueries as render } from '../../test/renderWithQueries'

const mocks = vi.hoisted(() => ({ getGitLabAttachmentText: vi.fn(), notify: vi.fn(), openGitLabUrl: vi.fn() }))

vi.mock('../../components/feedbackContext', () => ({ useNotify: () => mocks.notify }))
vi.mock('../../lib/gitlab', () => ({
  getGitLabAttachmentText: mocks.getGitLabAttachmentText,
  normalizeGitLabError: (error: unknown) => error instanceof Error ? error : new Error('GitLab error'),
  openGitLabUrl: mocks.openGitLabUrl,
}))
vi.mock('../connections/connectionContext', () => ({ useConnection: () => ({ session: { id: 'session-1', instanceUrl: 'https://gitlab.example' } }) }))

import { AttachmentPreviewDialog } from './AttachmentPreviewDialog'

const attachment = { url: 'https://gitlab.example/team/desktop/uploads/0123abcd/build.log', name: 'build.log', text: true }

describe('AttachmentPreviewDialog', () => {
  beforeEach(() => {
    mocks.getGitLabAttachmentText.mockReset()
    mocks.notify.mockReset()
    mocks.openGitLabUrl.mockReset().mockResolvedValue(undefined)
  })

  it('shows the text of the file under its name', async () => {
    mocks.getGitLabAttachmentText.mockResolvedValue('ビルド開始\n  step 1\n')
    render(<AttachmentPreviewDialog attachment={attachment} onClose={vi.fn()} />)

    expect(screen.getByRole('dialog', { name: 'build.log' })).toBeInTheDocument()
    expect(screen.getByRole('progressbar', { name: '添付ファイルを読み込み中…' })).toBeInTheDocument()
    await waitFor(() => expect(screen.getByText(/ビルド開始/u).textContent).toBe('ビルド開始\n  step 1\n'))
    expect(mocks.getGitLabAttachmentText).toHaveBeenCalledWith('session-1', attachment.url)
  })

  it('says so when the file is empty', async () => {
    mocks.getGitLabAttachmentText.mockResolvedValue('')
    render(<AttachmentPreviewDialog attachment={attachment} onClose={vi.fn()} />)

    expect(await screen.findByText('このファイルは空です。')).toBeInTheDocument()
  })

  it('shows why the file cannot be shown, and still opens it in the browser', async () => {
    mocks.getGitLabAttachmentText.mockRejectedValue(new Error('テキストではありません'))
    render(<AttachmentPreviewDialog attachment={attachment} onClose={vi.fn()} />)

    expect(await screen.findByText('添付ファイルを表示できませんでした: テキストではありません')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'ブラウザーで開く' }))
    expect(mocks.openGitLabUrl).toHaveBeenCalledWith('session-1', attachment.url)
  })

  it('reads nothing while closed, and closes from its button', () => {
    const onClose = vi.fn()
    const { rerender } = render(<AttachmentPreviewDialog attachment={null} onClose={onClose} />)
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(mocks.getGitLabAttachmentText).not.toHaveBeenCalled()

    mocks.getGitLabAttachmentText.mockReturnValue(new Promise(() => undefined))
    rerender(<AttachmentPreviewDialog attachment={attachment} onClose={onClose} />)
    fireEvent.click(screen.getByRole('button', { name: '閉じる' }))
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})
