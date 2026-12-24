import { fireEvent, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { renderWithQueries as render } from '../../test/renderWithQueries'

const mocks = vi.hoisted(() => ({ getGitLabAttachmentText: vi.fn(), getGitLabImage: vi.fn(), notify: vi.fn(), openGitLabUrl: vi.fn(), saveGitLabAttachment: vi.fn() }))

vi.mock('../../components/feedbackContext', () => ({ useNotify: () => mocks.notify }))
vi.mock('../../lib/gitlab', () => ({
  getGitLabAttachmentText: mocks.getGitLabAttachmentText,
  getGitLabImage: mocks.getGitLabImage,
  normalizeGitLabError: (error: unknown) => error instanceof Error ? error : new Error('GitLab error'),
  openGitLabUrl: mocks.openGitLabUrl,
  saveGitLabAttachment: mocks.saveGitLabAttachment,
}))
vi.mock('../connections/connectionContext', () => ({ useConnection: () => ({ session: { id: 'session-1', instanceUrl: 'https://gitlab.example' } }) }))

vi.mock('../../lib/videos', () => ({ videoAddress: (_session: string, url: string) => `video:${url}` }))

import { AttachmentPreviewDialog } from './AttachmentPreviewDialog'

const attachment = { url: 'https://gitlab.example/team/desktop/uploads/0123abcd/build.log', name: 'build.log', image: false, text: true, video: false }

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

  it('renders Markdown and HTML, and switches to the source', async () => {
    mocks.getGitLabAttachmentText.mockResolvedValue('# Title')
    const { rerender } = render(<AttachmentPreviewDialog attachment={{ ...attachment, name: 'notes.md', url: `${attachment.url}.md` }} onClose={vi.fn()} />)
    expect(await screen.findByRole('heading', { level: 1, name: 'Title' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'ソースを表示' }))
    expect(screen.getByText('# Title').tagName).toBe('PRE')
    fireEvent.click(screen.getByRole('button', { name: 'レンダリングして表示' }))
    expect(screen.queryByText('# Title')).toBeNull()

    mocks.getGitLabAttachmentText.mockResolvedValue('<p>report</p><script>alert(1)</script>')
    rerender(<AttachmentPreviewDialog attachment={{ ...attachment, name: 'report.html', url: `${attachment.url}.html` }} onClose={vi.fn()} />)
    expect(await screen.findByTitle('report.html')).toHaveAttribute('sandbox', '')
  })

  it('shows an image, reading no text', async () => {
    mocks.getGitLabImage.mockResolvedValue('data:image/png;base64,AA==')
    const url = 'https://gitlab.example/team/desktop/uploads/0123abcd/shot.png'
    render(<AttachmentPreviewDialog attachment={{ image: true, name: 'shot.png', text: false, video: false, url }} onClose={vi.fn()} />)
    expect(await screen.findByRole('img', { name: 'shot.png' })).toHaveAttribute('src', 'data:image/png;base64,AA==')
    expect(mocks.getGitLabImage).toHaveBeenCalledWith('session-1', url)
    expect(mocks.getGitLabAttachmentText).not.toHaveBeenCalled()
    mocks.saveGitLabAttachment.mockResolvedValueOnce(false)
    fireEvent.click(screen.getByRole('button', { name: 'ダウンロード' }))
    expect(mocks.saveGitLabAttachment).toHaveBeenCalledWith('session-1', url, 'shot.png', '添付ファイルの保存先')
    await waitFor(() => expect(screen.getByRole('button', { name: 'ダウンロード' })).toBeEnabled())
  })

  it('plays a video, reading no text', () => {
    const url = 'https://gitlab.example/team/desktop/uploads/0123abcd/demo.mp4'
    render(<AttachmentPreviewDialog attachment={{ image: false, name: 'demo.mp4', text: false, video: true, url }} onClose={vi.fn()} />)
    expect(screen.getByLabelText('demo.mp4', { selector: 'video' })).toHaveAttribute('src', `video:${url}`)
    expect(mocks.getGitLabAttachmentText).not.toHaveBeenCalled()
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

  it('downloads the file, and says how it went unless the user cancelled', async () => {
    mocks.getGitLabAttachmentText.mockResolvedValue('text')
    render(<AttachmentPreviewDialog attachment={attachment} onClose={vi.fn()} />)
    const button = screen.getByRole('button', { name: 'ダウンロード' })

    mocks.saveGitLabAttachment.mockResolvedValueOnce(false)
    fireEvent.click(button)
    expect(mocks.saveGitLabAttachment).toHaveBeenCalledWith('session-1', attachment.url, 'build.log', '添付ファイルの保存先')
    await waitFor(() => expect(button).toBeEnabled())
    expect(mocks.notify).not.toHaveBeenCalled()

    mocks.saveGitLabAttachment.mockResolvedValueOnce(true)
    fireEvent.click(button)
    await waitFor(() => expect(mocks.notify).toHaveBeenCalledWith({ message: 'build.log を保存しました。', severity: 'success' }))

    mocks.saveGitLabAttachment.mockRejectedValueOnce(new Error('空き容量がありません'))
    await waitFor(() => expect(button).toBeEnabled())
    fireEvent.click(button)
    await waitFor(() => expect(mocks.notify).toHaveBeenCalledWith({ message: 'build.log を保存できませんでした: 空き容量がありません', severity: 'error' }))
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
