import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'

import { MockMarkdown } from '../components/mock/MockMarkdown'

vi.mock('mermaid', () => ({ default: { initialize: vi.fn(), render: vi.fn() } }))

const render = (body: string) => renderToStaticMarkup(<MockMarkdown body={body} />)

describe('GitLab-only Markdown in a comment', () => {
  it('typesets inline math, without its dollar signs', () => {
    const html = render('x $`a^2`$ y')
    expect(html).toContain('<math')
    expect(html).not.toContain('$')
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
