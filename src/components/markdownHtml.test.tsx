import { render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { MarkdownBody } from './MarkdownBody'
import { MarkdownLinkProvider } from './MarkdownLinks'
import type { MarkdownReview } from '../lib/markdownReview'

const images = vi.hoisted(() => ({ useGitLabImage: vi.fn((_session: string | undefined, source: unknown) => ({ data: `data:image/png;base64,${btoa(JSON.stringify(source))}`, error: null, ready: true })) }))
vi.mock('./useGitLabImage', () => images)

function show(body: string, props: Partial<Parameters<typeof MarkdownBody>[0]> = {}) {
  return render(<MarkdownLinkProvider instanceUrl="https://gitlab.example" projectUrl="https://gitlab.example/team/app" repository={{ path: 'docs/a.md', projectId: '7', ref: 'main' }} sessionId="s"><MarkdownBody body={body} {...props} /></MarkdownLinkProvider>).container
}

describe('HTML in Markdown', () => {
  it('shows display tags, with Markdown inside them', () => {
    const body = show('<p align="center">centred</p>\n\n<details>\n<summary>More</summary>\n\n**bold** inside\n\n</details>\n\nline<br>break, H<sub>2</sub>O and <kbd>Ctrl</kbd>\n\n<table><tr><th>A</th></tr><tr><td colspan="2">B</td></tr></table>')
    expect(body.querySelector('p[align="center"]')).toHaveTextContent('centred')
    const details = body.querySelector('details')!
    expect(details).not.toHaveAttribute('open')
    expect(details.querySelector('summary')).toHaveTextContent('More')
    expect(details.querySelector('strong')).toHaveTextContent('bold')
    expect(body.querySelector('br')).not.toBeNull()
    expect(body.querySelector('sub')).toHaveTextContent('2')
    expect(body.querySelector('kbd')).toHaveTextContent('Ctrl')
    expect(body.querySelector('[data-table-scroll] td[colspan="2"]')).toHaveTextContent('B')
  })

  it('reads an <img> as it reads a Markdown image, at the size it asks for', () => {
    const body = show('<img src="./logo.png" alt="Logo" width="120" onerror="alert(1)" style="position:fixed">')
    const image = within(body).getByRole('img', { name: 'Logo' })
    expect(images.useGitLabImage).toHaveBeenLastCalledWith('s', 'https://gitlab.example/api/v4/projects/7/repository/files/docs%2Flogo.png/raw?ref=main')
    expect(image).toHaveAttribute('width', '120')
    expect(image).not.toHaveAttribute('onerror')
    expect(image.getAttribute('style')).not.toContain('fixed')
    expect(image.getAttribute('src')).toMatch(/^data:/u)
  })

  it.each([
    ['a script', '<script>alert(1)</script>', 'script'],
    ['a script written to hide', '<scr<script>ipt>alert(1)</scr</script>ipt>', 'script'],
    ['a style sheet', '<style>body{display:none}</style>', 'style'],
    ['a frame', '<iframe src="https://evil.example" srcdoc="<script>alert(1)</script>"></iframe>', 'iframe'],
    ['a form', '<form action="https://evil.example"><input type="password" name="p"><button>Go</button></form>', 'form, button, input'],
    ['a text area', '<textarea><img src=x onerror=alert(1)></textarea>', 'textarea, img'],
    ['an SVG', '<svg onload="alert(1)"><script>alert(1)</script><a xlink:href="javascript:alert(1)"><text>x</text></a></svg>', 'svg, script, a'],
    ['a plug-in', '<object data="x.swf"></object><embed src="x.swf">', 'object, embed'],
    ['page metadata', '<base href="https://evil.example/"><meta http-equiv="refresh" content="0;url=https://evil.example"><link rel="stylesheet" href="https://evil.example/a.css">', 'base, meta, link'],
    ['a template', '<template><script>alert(1)</script></template>', 'template, script'],
    ['MathML around HTML', '<math><mtext><table><mglyph><style><!--</style><img title="--&gt;&lt;img src=1 onerror=alert(1)&gt;"></table></mtext></math>', 'math, style, img[onerror]'],
  ])('leaves out %s', (_name, html, selector) => {
    const body = show(`before\n\n${html}\n\nafter`)
    expect(body.querySelector(selector)).toBeNull()
    expect(body).toHaveTextContent('before')
    expect(body.textContent).not.toContain('alert(1)</')
  })

  it('keeps no handler, style, foreign class or marker of the app', () => {
    const body = show('<div onclick="alert(1)" style="position:fixed;inset:0" class="appFrame" data-change="add" data-review-blame-line="1" data-math-source="x">text</div>\n\n<a href="#x" onmouseover="alert(1)">link</a>')
    for (const element of body.querySelectorAll('[data-markdown-root] *')) {
      for (const { name } of element.attributes) expect(name).not.toMatch(/^on|^data-(?:change|review|math)/u)
    }
    expect(body.querySelector('[style], .appFrame')).toBeNull()
  })

  it('opens no address that a Markdown link could not', () => {
    const body = show('<a href="javascript:alert(1)">a</a> <a href=" java&#10;script:alert(1)">b</a> <a href="data:text/html,x">c</a> <a href="https://docs.example/">d</a>')
    expect([...body.querySelectorAll('a')].map((link) => link.getAttribute('href'))).toEqual(['https://docs.example/'])
  })

  it('requests nothing itself: players become links, and only the app reads images', () => {
    const body = show('<video src="https://media.example/a.mp4" autoplay></video>\n\n<picture><source srcset="https://media.example/dark.png"><img src="/uploads/ab/light.png" srcset="https://media.example/2x.png 2x" alt="P"></picture>')
    expect(body.querySelector('video, source, [srcset], [autoplay]')).toBeNull()
    expect(within(body).getByRole('link', { name: 'https://media.example/a.mp4' })).toBeInTheDocument()
    expect(within(body).getByRole('img', { name: 'P' }).getAttribute('src')).toMatch(/^data:/u)
  })

  it('keeps written ids apart from the page’s, and headings and footnotes as they were', () => {
    const body = show('<a name="setup"></a>\n\n<div id="root">x</div>\n\n# Title\n\nNote[^1]\n\n[^1]: text')
    expect(body.querySelector('#root')).toBeNull()
    expect(body.querySelector('#user-content-root')).toHaveTextContent('x')
    expect(body.querySelector('#user-content-setup')).not.toBeNull()
    expect(body.querySelector('h1')).toHaveAttribute('id', 'user-content-title')
    expect(body.querySelector('#user-content-fn-1')).not.toBeNull()
    expect(body.querySelector('a[href="#user-content-fn-1"]')).not.toBeNull()
  })

  it('shows GitLab Markdown the same with HTML beside it', () => {
    const markdown = '- [x] done\n- [~] dropped\n\n$`a^2`$ and {+ new +}\n\n```ts\nconst a = 1\n```\n\n| A | B |\n| :-: | - |\n| 1 | 2 |'
    const plain = show(markdown).querySelector('[data-markdown-root]')!.innerHTML
    const beside = show(`${markdown}\n\n<div>html</div>`).querySelector('[data-markdown-root]')!.innerHTML
    expect(beside.replaceAll('\n', '')).toBe(`${plain}<div>html</div>`.replaceAll('\n', ''))
  })
})

/** A review of a file that had none of `lines`. */
const added = (...lines: number[]): MarkdownReview => ({ changes: lines.map((line) => ({ blank: false, new: { firstLine: line, lastLine: line }, newLine: line, old: null, oldLine: line })), oldBody: '' })

describe('HTML in a reviewed file', () => {
  it('marks the changed part of HTML at its own line, and the block when nothing smaller holds it', () => {
    const body = show('# Title\n\n<table>\n<tr><td>one</td></tr>\n<tr><td>two</td></tr>\n</table>\n\n<img src="a.png" alt="A">\n\nend', { review: added(5, 8) })
    const marked = [...body.querySelectorAll('[data-change="add"]')]
    expect(marked).toHaveLength(2)
    expect(marked[0].tagName).toBe('TR')
    expect(marked[0]).toHaveTextContent('two')
    expect(within(marked[1] as HTMLElement).getByRole('img', { name: 'A' })).toBeInTheDocument()
  })

  it('opens <details>, and puts a deletion between the blocks inside it', () => {
    const lines = ['<details>', '<summary>More</summary>', '', 'first', '', 'gone', '', 'second', '', '</details>', '', 'end']
    const review = { changes: [{ blank: false, new: null, newLine: 6, old: { firstLine: 6, lastLine: 7 }, oldLine: 6 }], oldBody: lines.join('\n') }
    const body = show(lines.filter((_line, index) => index !== 5 && index !== 6).join('\n'), { review })
    expect(body.querySelector('details')).toHaveAttribute('open')
    expect(body.querySelector('[data-change="remove"]')).toHaveTextContent(/^gone$/u)
    expect(body.querySelector('[data-markdown-root]')).toHaveTextContent('Morefirstgonesecondend')
  })

  it('leaves <details> closed in a file without changes', () => {
    const body = show('<details><summary>More</summary>text</details>', { review: added() })
    expect(body.querySelector('details')).not.toHaveAttribute('open')
  })

  it('keeps the lines of the Markdown after HTML', () => {
    const body = show('<div>\n\nin\n\n</div>\n\n## After\n\ntext', { review: added(9) })
    expect(body.querySelector('h2')).toHaveAttribute('data-source-start', '7')
    expect(body.querySelector('[data-change="add"]')).toHaveTextContent('text')
  })
})

describe('alerts', () => {
  it('shows each kind under its title', () => {
    const body = show('> [!note]\n> Read *this*.\n\n> [!WARNING] Data loss\n> Back up.\n>\n> - first')
    const [note, warning] = body.querySelectorAll('[data-alert]')
    expect(note).toHaveAttribute('data-alert', 'note')
    expect(note.children[0]).toHaveTextContent('注記')
    expect(note.children[1].querySelector('em')).toHaveTextContent('this')
    expect(warning).toHaveAttribute('data-alert', 'warning')
    expect(warning.children[0]).toHaveTextContent(/^Data loss$/u)
    expect(warning.querySelector('li')).toHaveTextContent('first')
    expect(screen.queryByText(/\[!/u)).toBeNull()
  })

  it('leaves other quotes as they are', () => {
    const body = show('> [!unknown]\n> text\n\n> see [!note] here')
    expect(body.querySelector('[data-alert]')).toBeNull()
    expect(body.querySelectorAll('blockquote')).toHaveLength(2)
  })

  it('keeps the kind and the lines beside HTML and in a review', () => {
    const body = show('> [!tip]\n> one\n> two\n\n<div>html</div>', { review: added(2) })
    expect(body.querySelector('[data-alert="tip"] > p')).toHaveTextContent('ヒント')
    expect(body.querySelector('[data-change="add"]')).toHaveTextContent('one two')
  })
})
