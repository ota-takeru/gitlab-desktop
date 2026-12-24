import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { MarkdownLinkProvider } from '../../components/MarkdownLinks'
import { renderWithQueries as render } from '../../test/renderWithQueries'
import type { Diff } from '../../types/gitlab'

const mocks = vi.hoisted(() => ({ getGitLabImage: vi.fn(), getLocalImage: vi.fn(), queryGitLab: vi.fn() }))
vi.mock('../../lib/gitlab', async () => ({ ...await vi.importActual<typeof import('../../lib/gitlab')>('../../lib/gitlab'), getGitLabImage: mocks.getGitLabImage, queryGitLab: mocks.queryGitLab }))
vi.mock('../../lib/localRepository', async () => ({ ...await vi.importActual<typeof import('../../lib/localRepository')>('../../lib/localRepository'), getLocalImage: mocks.getLocalImage }))
vi.mock('../../lib/videos', () => ({ videoAddress: (_session: string, source: string | { path: string; revision?: string }) => `video:${typeof source === 'string' ? source : `${source.path}@${source.revision ?? 'work'}`}` }))

import { DiffViewer } from './DiffViewer'

const before = 'a'.repeat(40)
const after = 'b'.repeat(40)
const gitlabSource = { beforeSha: before, projectId: '7', sessionId: 's', sha: after }
const raw = (path: string, sha: string) => `https://gitlab.example/api/v4/projects/7/repository/files/${encodeURIComponent(path)}/raw?ref=${sha}`

function changed(newPath: string, values: Partial<Diff> = {}): Diff {
  return { collapsed: false, deletedFile: false, diff: '', newFile: false, newPath, oldPath: newPath, renamedFile: false, tooLarge: false, ...values }
}

function show(diff: Diff, props: Partial<Parameters<typeof DiffViewer>[0]> = {}) {
  return render(<MarkdownLinkProvider instanceUrl="https://gitlab.example"><DiffViewer diffs={[diff]} fileSource={gitlabSource} onComment={vi.fn()} onSelectFile={vi.fn()} onViewChange={vi.fn()} selectedFile={diff.newPath} selectedPosition={undefined} view="diff" {...props} /></MarkdownLinkProvider>)
}

const source = async (version: string) => (await within(screen.getByRole('region', { name: version })).findByRole('img')).getAttribute('src')
const versions = () => screen.queryAllByRole('img', { name: /\.(?:png|svg)$/u })

beforeEach(() => {
  localStorage.clear()
  mocks.getGitLabImage.mockReset().mockImplementation((_session: string, url: string) => Promise.resolve(`data:${url}`))
  mocks.getLocalImage.mockReset().mockImplementation((_session: string, image: { path: string; revision?: string }) => Promise.resolve(`data:${image.path}@${image.revision ?? 'work'}`))
  mocks.queryGitLab.mockReset().mockResolvedValue(null)
})

describe('image diffs', () => {
  it('shows both versions of a renamed image, each from its own path and commit', async () => {
    show(changed('img/new.png', { diff: 'Binary files a/img/old.png and b/img/new.png differ\n', oldPath: 'img/old.png', renamedFile: true }))
    expect(await source('変更前')).toBe(`data:${raw('img/old.png', before)}`)
    expect(await source('変更後')).toBe(`data:${raw('img/new.png', after)}`)
  })

  it('shows one version of a new or deleted image, also when GitLab left its diff out', async () => {
    const { unmount } = show(changed('a.png', { newFile: true, tooLarge: true }))
    expect(await screen.findByRole('img', { name: 'a.png' })).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: '変更前' })).toBeNull()
    unmount()
    show(changed('b.png', { deletedFile: true }))
    expect(await screen.findByRole('img', { name: 'b.png' })).toHaveAttribute('src', `data:${raw('b.png', before)}`)
    expect(screen.queryByRole('region', { name: '変更後' })).toBeNull()
  })

  it('says when an image cannot be shown', async () => {
    mocks.getGitLabImage.mockResolvedValue(null)
    show(changed('a.png', { newFile: true }))
    expect(await screen.findByText(/画像を表示できません。/u)).toBeInTheDocument()
  })

  it('plays both versions of a video, and the whole file, reading no lines', () => {
    const played = () => [...document.querySelectorAll('video')].map((video) => video.getAttribute('src'))
    const diff = changed('docs/a.mp4', { diff: 'Binary files a/docs/a.mp4 and b/docs/a.mp4 differ\n' })
    const { unmount } = show(diff)
    expect(screen.getByRole('region', { name: '動画の差分' })).toBeInTheDocument()
    expect(played()).toEqual([`video:${raw('docs/a.mp4', before)}`, `video:${raw('docs/a.mp4', after)}`])
    unmount()
    const whole = show(diff, { view: 'file' })
    expect(played()).toEqual([`video:${raw('docs/a.mp4', after)}`])
    whole.unmount()
    show(diff, { fileSource: undefined, localSource: { before, projectId: '7', sessionId: 's', sourceBranch: 'feature' } })
    expect(played()).toEqual([`video:docs/a.mp4@${before}`, 'video:docs/a.mp4@work'])
    expect(mocks.getGitLabImage).not.toHaveBeenCalled()
  })

  it('switches an SVG between its images and its lines', async () => {
    show(changed('logo.svg', { diff: '@@ -1 +1 @@\n-<svg id="a"/>\n+<svg id="b"/>\n' }))
    await waitFor(() => expect(versions()).toHaveLength(2))
    fireEvent.click(screen.getByRole('button', { name: '画像のソースを表示' }))
    expect(screen.getAllByTestId('diff-line')).toHaveLength(2)
    fireEvent.click(screen.getByRole('button', { name: '画像として表示' }))
    expect(screen.queryByTestId('diff-line')).toBeNull()
  })

  it('shows the whole image file', async () => {
    show(changed('a.png'), { view: 'file' })
    expect(await screen.findByRole('img', { name: 'a.png' })).toHaveAttribute('src', `data:${raw('a.png', after)}`)
  })

  it('reads the images of local changes from the clone', async () => {
    show(changed('a.png'), { fileSource: undefined, localSource: { before, projectId: '7', sessionId: 's', sourceBranch: 'feature' } })
    expect(await source('変更前')).toBe(`data:a.png@${before}`)
    expect(await source('変更後')).toBe('data:a.png@work')
    expect(mocks.getGitLabImage).not.toHaveBeenCalled()
  })
})

describe('images in a Markdown diff', () => {
  const diff = changed('docs/new.md', { diff: '@@ -1 +1 @@\n-![shot](a.png)\n+![shot](b.png)\n', oldPath: 'old/guide.md', renamedFile: true })

  it('reads those of removed lines from the version before', async () => {
    show(diff, { fileContent: '![shot](b.png)\n' })
    await waitFor(() => expect(screen.getAllByRole('img', { name: 'shot' })).toHaveLength(2))
    expect(screen.getAllByRole('img', { name: 'shot' }).map((image) => image.getAttribute('src'))).toEqual([`data:${raw('old/a.png', before)}`, `data:${raw('docs/b.png', after)}`])
  })

  it('reads those of local changes from the clone', async () => {
    show(diff, { fileContent: '![shot](b.png)\n', fileSource: undefined, localSource: { before, projectId: '7', sessionId: 's' } })
    await waitFor(() => expect(screen.getAllByRole('img', { name: 'shot' })).toHaveLength(2))
    expect(screen.getAllByRole('img', { name: 'shot' }).map((image) => image.getAttribute('src'))).toEqual([`data:old/a.png@${before}`, 'data:docs/b.png@work'])
  })
})

describe('HTML diffs', () => {
  const diff = changed('page.html', { diff: '@@ -1,2 +1,2 @@\n <h1>T</h1>\n-<p>old</p>\n+<p>new</p>\n' })
  const pages = () => screen.getAllByTitle(/HTMLプレビュー/u)

  it('renders both versions in frames without scripts, and switches to the lines', () => {
    show(diff, { fileContent: '<h1>T</h1>\n<p>new</p>\n<p>rest</p>' })
    expect(pages().map((page) => page.getAttribute('srcdoc'))).toEqual(['<h1>T</h1>\n<p>old</p>\n<p>rest</p>', '<h1>T</h1>\n<p>new</p>\n<p>rest</p>'])
    for (const page of pages()) expect(page).toHaveAttribute('sandbox', '')
    fireEvent.click(screen.getByRole('button', { name: 'HTMLのソースを表示' }))
    expect(screen.queryByTitle(/HTMLプレビュー/u)).toBeNull()
    expect(screen.getAllByTestId('diff-line').length).toBeGreaterThan(1)
  })

  it('renders a new file from its diff alone', () => {
    show(changed('page.html', { diff: '@@ -0,0 +1 @@\n+<p>new</p>\n', newFile: true }))
    expect(pages().map((page) => page.getAttribute('srcdoc'))).toEqual(['<p>new</p>'])
  })

  it('shows the lines when the whole file cannot be read', () => {
    show(diff, { fileSource: undefined })
    expect(screen.getAllByTestId('diff-line').length).toBeGreaterThan(1)
  })
})
