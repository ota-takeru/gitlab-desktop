import { fireEvent, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { renderWithQueries as render } from '../test/renderWithQueries'
import { MarkdownLinkProvider } from './MarkdownLinks'
import { clearMermaidDiagrams, finishedMermaidDiagram, renderMermaidDiagram } from '../lib/mermaidDiagram'
import { saveGitLabAttachment } from '../lib/gitlab'
import { resolveMarkdownUrl } from '../lib/markdownLinks'
import { MarkdownBody } from './MarkdownBody'
import { clearParsedMarkdown } from './parsedMarkdown'
import syntaxStyles from './syntaxColors.module.css'

const mermaidRender = vi.hoisted(() => vi.fn())
vi.mock('mermaid', () => ({ default: { initialize: vi.fn(), render: mermaidRender } }))
vi.mock('../lib/gitlab', async (importOriginal) => ({ ...await importOriginal<typeof import('../lib/gitlab')>(), saveGitLabAttachment: vi.fn() }))
vi.mock('../lib/markdownLinks', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../lib/markdownLinks')>()
  return { ...actual, resolveMarkdownUrl: vi.fn(actual.resolveMarkdownUrl) }
})

describe('local Markdown preview', () => {
  it('parses a body again only after an explicit clear (a logout, an account replacement, a memory shortage)', () => {
    const body = '[参照](https://gitlab.example/cache-check)'
    const parses = () => vi.mocked(resolveMarkdownUrl).mock.calls.filter(([url]) => url === 'https://gitlab.example/cache-check').length
    render(<MarkdownBody body={body} />).unmount()
    const first = parses()
    expect(first).toBeGreaterThan(0)
    render(<MarkdownBody body={body} />).unmount()
    expect(parses()).toBe(first)
    clearParsedMarkdown()
    render(<MarkdownBody body={body} />).unmount()
    expect(parses()).toBe(first * 2)
  })

  it('forgets drawn diagrams when cleared', async () => {
    mermaidRender.mockResolvedValueOnce({ svg: '<svg/>' })
    await renderMermaidDiagram('graph TD\n  cleared', false)
    expect(finishedMermaidDiagram('graph TD\n  cleared', false)).toBeTruthy()
    clearMermaidDiagrams()
    expect(finishedMermaidDiagram('graph TD\n  cleared', false)).toBeUndefined()
  })

  it('draws a mermaid block as an image, keeping its source lines for a reviewed file', async () => {
    mermaidRender.mockResolvedValueOnce({ svg: '<svg><text>確認</text></svg>' })
    const source = 'graph TD\n    A["軽量版"] -->|読む| B[("Sp")]'
    const review = { changes: [], oldBody: '' }
    const { container } = render(<MarkdownBody body={`\`\`\`mermaid\n${source}\n\`\`\``} review={review} />)
    expect(container.querySelector('pre code')).toHaveTextContent('graph TD')
    const image = await screen.findByRole('img')
    expect(decodeURIComponent(image.getAttribute('src') ?? '')).toBe('data:image/svg+xml;charset=utf-8,<svg><text>確認</text></svg>')
    expect(mermaidRender.mock.lastCall?.[1]).toBe(`${source}\n`)
    expect(container.querySelector('[data-mermaid-diagram]')).toHaveAttribute('data-source-start', '1')
    expect(container.querySelector('pre')).toBeNull()
  })

  it('keeps the source of a mermaid block that cannot be drawn', async () => {
    mermaidRender.mockRejectedValueOnce(new Error('Parse error'))
    const { container } = render(<MarkdownBody body={'```mermaid\nnot a diagram\n```'} />)
    expect(await screen.findByText('図を描画できないため、ソースを表示しています。')).toBeInTheDocument()
    expect(container.querySelector('pre code')).toHaveTextContent('not a diagram')
    expect(screen.queryByRole('img')).toBeNull()
  })

  it('leaves other code blocks to the code renderer', () => {
    mermaidRender.mockClear()
    const { container } = render(<MarkdownBody body={'```\ngraph TD\n```'} />)
    expect(container.querySelector('pre code')).toHaveTextContent('graph TD')
    expect(mermaidRender).not.toHaveBeenCalled()
  })

  it('colours a code block by its language, at once when it was shown before', async () => {
    const body = '```ts:src/a.ts\nconst a = 1\n```\n\n```\nconst b = 2\n```'
    const { container, unmount } = render(<MarkdownBody body={body} />)
    expect(container.querySelector('pre code')).toHaveTextContent('const a = 1')
    await waitFor(() => expect(screen.getByText('const')).toHaveClass(syntaxStyles['hljs-keyword']))
    // Without a language nothing is guessed, and the text stays as it is for copying.
    expect([...container.querySelectorAll('pre')].map((pre) => pre.textContent)).toEqual(['const a = 1\n', 'const b = 2\n'])
    unmount()
    render(<MarkdownBody body={body} />)
    expect(screen.getByText('const')).toHaveClass(syntaxStyles['hljs-keyword'])
  })

  it('shows the new code at once when the body changes', async () => {
    const { container, rerender } = render(<MarkdownBody body={'```ts\nconst before = 1\n```'} />)
    await waitFor(() => expect(screen.getByText('const')).toBeInTheDocument())
    rerender(<MarkdownBody body={'```ts\nlet after = 2\n```'} />)
    expect(container.querySelector('pre')?.textContent).toBe('let after = 2\n')
    await waitFor(() => expect(screen.getByText('let')).toHaveClass(syntaxStyles['hljs-keyword']))
  })

  it('colours the changed lines of a code block, reading removed lines on their own', async () => {
    const review = { changes: [{ blank: false, new: { firstLine: 3, lastLine: 3 }, newLine: 3, old: { firstLine: 3, lastLine: 3 }, oldLine: 3 }], oldBody: '```ts\nlet a = 1\n/* old\nlet c = 3\n```' }
    const { container } = render(<MarkdownBody body={'```ts\nlet a = 1\nlet b = 2\nlet c = 3\n```'} review={review} />)
    await waitFor(() => expect(container.querySelectorAll(`.${syntaxStyles['hljs-keyword']}`)).toHaveLength(3))
    expect(container.querySelector('del[data-change="remove"]')).toHaveTextContent('/* old')
    expect(container.querySelector('del span')).toHaveClass(syntaxStyles['hljs-comment'])
    expect(container.querySelector('ins[data-change="add"]')).toHaveTextContent('let b = 2')
    expect(container.querySelector('pre')?.textContent).toBe('let a = 1\n/* old\nlet b = 2\nlet c = 3\n')
  })

  it('renders common review formatting and task lists', () => {
    const { container } = render(<MarkdownBody body={'**確認**\n\n- [x] 完了\n- [ ] 保留\n\n```ts\nconst value = 1\n```'} />)
    expect(container.querySelector('strong')).toHaveTextContent('確認')
    expect(screen.getAllByRole('checkbox')).toHaveLength(2)
    expect(container.querySelector('pre code')).toHaveTextContent('const value = 1')
  })

  it('keeps short table cells on one line and scrolls each table by itself', () => {
    const sentence = '環境変数が未設定のときは既定値を使うこと'
    const { container } = render(<MarkdownBody body={`| ID | 内容 |\n| --- | :--- |\n| PO-19 | ${sentence} |\n| **1234567890123456** | [12345678901234567](https://example.test/) |`} />)
    expect(container.querySelector('[data-table-scroll] > table')).toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: 'ID' })).toHaveAttribute('data-short-cell')
    expect(screen.getByRole('cell', { name: 'PO-19' })).toHaveAttribute('data-short-cell')
    expect(screen.getByRole('cell', { name: '1234567890123456' })).toHaveAttribute('data-short-cell')
    expect(screen.getByRole('cell', { name: sentence })).not.toHaveAttribute('data-short-cell')
    expect(screen.getByRole('cell', { name: '12345678901234567' })).not.toHaveAttribute('data-short-cell')
    expect(screen.getByRole('cell', { name: sentence })).toHaveStyle({ textAlign: 'left' })
  })

  it('keeps the source lines of a table in a reviewed file', () => {
    const review = { changes: [], oldBody: '' }
    const { container } = render(<MarkdownBody body={'| ID |\n| --- |\n| PO-19 |'} review={review} />)
    expect(container.querySelector('[data-table-scroll] > table')).toHaveAttribute('data-source-start', '1')
  })

  it('does not run HTML, executable links or remote image requests', () => {
    const { container } = render(<MarkdownBody body={'<script>alert(1)</script>\n\n[unsafe](javascript:alert)\n\n![private](https://example.test/private.png)\n\n[docs](https://docs.gitlab.com/)'} />)
    expect(container.querySelector('script')).toBeNull()
    expect(container.querySelector('img')).toBeNull()
    expect(screen.queryByRole('link', { name: 'unsafe' })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'docs' })).toHaveAttribute('rel', 'noopener noreferrer')
  })

  it('hides GitLab image attributes written after an image', () => {
    const { container } = render(<MarkdownBody body={'![shot](/uploads/a/shot.png){width=640 height=480} 後ろ {keep}'} />)
    expect(container).toHaveTextContent('[画像: shot · 表示できません] 後ろ {keep}')
    expect(container).not.toHaveTextContent('width')
  })

  it('ends a bare URL before full-width punctuation, keeping the code after it', () => {
    const url = 'https://gitlab.example/team/desktop/-/merge_requests/46562'
    const { container } = render(<MarkdownBody body={`> 対象 MR: ${url}（Draft、\`fix-key\` → \`patch_3.5.x\`、コミット 794aba83・11fc2b1e）`} />)
    expect(screen.getByRole('link')).toHaveAttribute('href', url)
    expect(screen.getByRole('link')).toHaveTextContent(url)
    expect([...container.querySelectorAll('code')].map((code) => code.textContent)).toEqual(['fix-key', 'patch_3.5.x'])
  })

  it('downloads an attached file from beside its link, and only an attached one', async () => {
    const saved = vi.mocked(saveGitLabAttachment).mockResolvedValue(true)
    const body = '[調査 結果](/uploads/0123abcd/log.zip) と [MR](https://gitlab.example/team/desktop/-/merge_requests/1)'
    const open = vi.fn()
    const { rerender } = render(<MarkdownLinkProvider instanceUrl="https://gitlab.example" open={open} projectUrl="https://gitlab.example/team/desktop" sessionId="s"><MarkdownBody body={body} /></MarkdownLinkProvider>)
    const button = screen.getByRole('button')
    expect(button).toHaveAccessibleName('log.zip をダウンロード')
    fireEvent.click(button)
    expect(button).toBeDisabled()
    expect(saved).toHaveBeenCalledExactlyOnceWith('s', 'https://gitlab.example/team/desktop/uploads/0123abcd/log.zip', 'log.zip', '添付ファイルの保存先')
    expect(open).not.toHaveBeenCalled()
    await waitFor(() => expect(button).toBeEnabled())
    // Without a session there is nothing to download with.
    rerender(<MarkdownLinkProvider instanceUrl="https://gitlab.example" open={open} projectUrl="https://gitlab.example/team/desktop"><MarkdownBody body={body} /></MarkdownLinkProvider>)
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('links GitLab references and relative links, and opens links through the app', () => {
    const open = vi.fn()
    render(<MarkdownLinkProvider instanceUrl="https://gitlab.example" open={open} projectUrl="https://gitlab.example/team/desktop">
      <MarkdownBody body={'See !12, #34 and team/other!5 by @alice.\n\nNot a@b.com, x#1, `!9` or [!7](https://docs.example/) twice.\n\n[upload](/uploads/abc/log.txt)'} />
    </MarkdownLinkProvider>)
    expect(screen.getByRole('link', { name: '!12' })).toHaveAttribute('href', 'https://gitlab.example/team/desktop/-/merge_requests/12')
    expect(screen.getByRole('link', { name: '#34' })).toHaveAttribute('href', 'https://gitlab.example/team/desktop/-/issues/34')
    expect(screen.getByRole('link', { name: 'team/other!5' })).toHaveAttribute('href', 'https://gitlab.example/team/other/-/merge_requests/5')
    expect(screen.getByRole('link', { name: '@alice' })).toHaveAttribute('href', 'https://gitlab.example/alice')
    expect(screen.getByRole('link', { name: '!7' })).toHaveAttribute('href', 'https://docs.example/')
    expect(screen.getByRole('link', { name: 'upload' })).toHaveAttribute('href', 'https://gitlab.example/team/desktop/uploads/abc/log.txt')
    // An e-mail address is a mail link, not a user reference.
    expect(screen.getByRole('link', { name: 'a@b.com' })).toHaveAttribute('href', 'mailto:a@b.com')
    expect(screen.getAllByRole('link')).toHaveLength(7)

    fireEvent.click(screen.getByRole('link', { name: '!12' }))
    expect(open).toHaveBeenCalledWith('https://gitlab.example/team/desktop/-/merge_requests/12')
  })

  it('leaves references as text when the project is unknown', () => {
    render(<MarkdownBody body="See !12 and #34" />)
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
  })

  it('shows GitLab emoji names as emoji, but not in code or when the name is unknown', async () => {
    const { container } = render(<MarkdownBody body={':red_circle: :white_circle: :large_blue_circle: :+1: :no_such_emoji: 10:30:00\n\n`:red_circle:`\n\n```\n:black_circle:\n```'} />)
    expect(await screen.findByText('🔴 ⚪ 🔵 👍 :no_such_emoji: 10:30:00')).toBeInTheDocument()
    expect(container.querySelector('p > code')).toHaveTextContent(':red_circle:')
    expect(container.querySelector('pre code')).toHaveTextContent(':black_circle:')
  })
})
