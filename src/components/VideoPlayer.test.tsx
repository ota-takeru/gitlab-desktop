import { fireEvent, render, screen, within } from '@testing-library/react'
import { Activity } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../lib/videos', () => ({ videoAddress: vi.fn((_session: string, source: string | object, instance?: string) => typeof source === 'string' && !source.startsWith(`${instance}/`) ? null : `video:${typeof source === 'string' ? source : JSON.stringify(source)}`) }))

import { MarkdownBody } from './MarkdownBody'
import { MarkdownLinkProvider } from './MarkdownLinks'
import { clearParsedMarkdown } from './parsedMarkdown'
import { VideoPlayer } from './VideoPlayer'

const instance = 'https://gitlab.example'
const project = `${instance}/team/desktop`
function show(body: string, repository?: { path: string; projectId: string; ref?: string }) {
  render(<MarkdownLinkProvider instanceUrl={instance} open={() => undefined} projectUrl={project} repository={repository} sessionId="s"><MarkdownBody body={body} /></MarkdownLinkProvider>)
  return document.querySelector<HTMLElement>('[data-markdown-root]')!
}

describe('videos in Markdown', () => {
  beforeEach(clearParsedMarkdown)

  it('plays an attached video, with the link to its file and its download button under it', () => {
    const body = show('操作です。\n\n![操作](/uploads/0123abcd/demo.mp4){width=100}')
    const video = within(body).getByLabelText('操作')
    expect(video.tagName).toBe('VIDEO')
    expect(video).toHaveAttribute('src', `video:${project}/uploads/0123abcd/demo.mp4`)
    expect(video).toHaveAttribute('controls')
    expect(video).not.toHaveAttribute('autoplay')
    expect(within(body).getByRole('link', { name: '操作' })).toHaveAttribute('href', `${project}/uploads/0123abcd/demo.mp4`)
    expect(within(body).getByRole('button', { name: 'demo.mp4 をダウンロード' })).toBeInTheDocument()
    expect(body).not.toHaveTextContent('{width')
  })

  it('plays a video written in HTML, without what else it asks for', () => {
    const body = show('<video width="320" autoplay onplay="alert(1)" poster="https://media.example/p.png"><source src="/uploads/0123abcd/demo.webm"></video>\n\n![次](/uploads/0123abcd/next.mp4)')
    const videos = body.querySelectorAll('video')
    expect([...videos].map((video) => video.getAttribute('src'))).toEqual([`video:${project}/uploads/0123abcd/demo.webm`, `video:${project}/uploads/0123abcd/next.mp4`])
    expect(videos[0].style.getPropertyValue('--video-width')).toBe('320px')
    expect(body.querySelector('[autoplay], [onplay], [poster], source')).toBeNull()
    // The label of one written in Markdown stays when the body is parsed as HTML too.
    expect(within(body).getByRole('link', { name: '次' })).toBeInTheDocument()
  })

  it('reads a video with a relative path from the version of its file, and links to that file', () => {
    const body = show('![a](media/a.mp4)', { path: 'docs/guide.md', projectId: '7', ref: 'main' })
    expect(body.querySelector('video')).toHaveAttribute('src', `video:${instance}/api/v4/projects/7/repository/files/docs%2Fmedia%2Fa.mp4/raw?ref=main`)
    expect(within(body).getByRole('link', { name: 'a' })).toHaveAttribute('href', `${project}/-/blob/main/docs/media/a.mp4`)
  })

  it('only links a video of another site and an audio file', () => {
    const body = show('![v](https://media.example/a.mp4) ![s](/uploads/0123abcd/a.mp3)')
    expect(body.querySelector('video, audio')).toBeNull()
    expect(within(body).getAllByRole('link').map((link) => link.textContent)).toEqual(['v', 's'])
  })

  it('names a video in a heading only by its label in the table of contents', () => {
    const body = show('[[_TOC_]]\n\n# ![操作](/uploads/0123abcd/demo.mp4)')
    expect(body.querySelectorAll('video')).toHaveLength(1)
    expect(within(within(body).getByRole('list')).getByRole('link', { name: '操作' })).toBeInTheDocument()
  })
})

describe('the player', () => {
  it('says so when a video cannot be played, and tries another one', () => {
    const { rerender } = render(<VideoPlayer name="a.mov" size="file" src="video:a" />)
    fireEvent.error(screen.getByLabelText('a.mov'))
    expect(screen.getByRole('status')).toHaveTextContent('「a.mov」をここで再生できません。')
    rerender(<VideoPlayer name="b.mp4" size="file" src="video:b" />)
    expect(screen.getByLabelText('b.mp4')).toHaveAttribute('src', 'video:b')
  })

  it('says so when the video failed before it was placed', () => {
    // jsdom has no `error` on its media elements.
    Object.defineProperty(HTMLMediaElement.prototype, 'error', { configurable: true, value: { code: 4 } })
    render(<VideoPlayer name="a.mov" size="file" src="video:a" />)
    expect(screen.getByRole('status')).toHaveTextContent('「a.mov」をここで再生できません。')
    Reflect.deleteProperty(HTMLMediaElement.prototype, 'error')
  })

  it('pauses when its screen is left', () => {
    const pause = vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => undefined)
    const paused = vi.spyOn(HTMLMediaElement.prototype, 'paused', 'get').mockReturnValue(false)
    const screenOf = (mode: 'visible' | 'hidden') => <Activity mode={mode}><VideoPlayer name="a.mp4" size="file" src="video:a" /></Activity>
    const { rerender } = render(screenOf('visible'))
    expect(pause).not.toHaveBeenCalled()
    rerender(screenOf('hidden'))
    expect(pause).toHaveBeenCalledOnce()
    pause.mockRestore()
    paused.mockRestore()
  })
})
