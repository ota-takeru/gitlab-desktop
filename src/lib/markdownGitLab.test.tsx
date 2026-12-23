import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'

import { MarkdownBody } from '../components/MarkdownBody'
import { canEditAsRichText } from './richMarkdown'

vi.mock('mermaid', () => ({ default: { initialize: vi.fn(), render: vi.fn() } }))

const render = (body: string) => renderToStaticMarkup(<MarkdownBody body={body} />)

describe('GitLab-only Markdown in a comment', () => {
  it('typesets inline math, without its dollar signs', () => {
    const html = render('x $`a^2`$ y')
    expect(html).toContain('<math')
    expect(html).not.toContain('$')
  })

  it('typesets math between dollar signs, and leaves prices, variables and code', () => {
    const math = (body: string) => [...render(body).matchAll(/data-math-display="(\w+)" data-math-source="([^"]*)"/gu)].map((match) => [match[1] === 'true' ? 'block' : 'inline', match[2]])
    expect(math('面積は$a_1*b_1$です。$$\nx = \\frac{1}{2}\n$$')).toEqual([['inline', 'a_1*b_1'], ['block', '\nx = \\frac{1}{2}\n']])
    expect(math('$a\nb$ と $c\\$d$')).toEqual([['inline', 'a b'], ['inline', 'c\\$d']])
    for (const text of ['$100 と $200', '$100と$200', '$ a $', '$a $', '$$$a$$$', '`$HOME` と `$PATH`', '\\$a$', '費用は$5', '$$$$']) expect(math(text), text).toEqual([])
  })

  it('quotes what stands between lines of >>>', () => {
    expect(render('前\n\n>>>\n一\n\n- 二\n>>>\n\n後').replace(/ (?:class|dir)="[^"]*"/gu, '').replace(/\n/gu, '')).toContain('<p>前</p><blockquote><p>一</p><ul><li>二</li></ul></blockquote><p>後</p>')
    // A longer line holds shorter ones, and without a last line the text's end is the quote's.
    expect(render('>>>>\n一\n\n>>>\n二\n>>>\n\n三\n>>>>').replace(/\n/gu, '')).toContain('<blockquote><p>一</p><blockquote><p>二</p></blockquote><p>三</p></blockquote>')
    expect(render('>>>\n一\n\n二').replace(/\n/gu, '')).toContain('<blockquote><p>一</p><p>二</p></blockquote>')
    expect(render('>>> 一').match(/<blockquote>/gu)).toHaveLength(3)
  })

  it('leaves a body with either to the Markdown input', () => {
    expect(canEditAsRichText('面積は$a$です')).toBe(false)
    expect(canEditAsRichText('>>>\n一\n>>>')).toBe(false)
    expect(canEditAsRichText('$100 と $200')).toBe(true)
  })

  it('links table of contents entries to the headings, leaving out links of their own', () => {
    const html = render('[[_TOC_]]\n\n## [link](http://e.com) h\n\n### {+new+}')
    expect(html).toContain('href="#link-h"')
    expect(html).toContain('id="user-content-link-h"')
    expect(html).not.toMatch(/<a [^>]*>[^<]*<a /u)
    // The heading's own text, as it is shown, is shown in its entry too.
    expect(html).not.toContain('{+')
  })

  it('links audio and video without their image attributes', () => {
    const html = render('![v](https://gitlab.example/a.mp4){width=100}')
    expect(html).toContain('href="https://gitlab.example/a.mp4"')
    expect(html).not.toContain('{width')
  })
})
