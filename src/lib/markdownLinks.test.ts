import { describe, expect, it } from 'vitest'
import { projectUrlOf, remarkGitLabReferences, resolveMarkdownUrl } from './markdownLinks'
import { markdownParser } from './markdownParser'

const base = { instanceUrl: 'https://gitlab.example/gitlab/', projectUrl: 'https://gitlab.example/gitlab/team/desktop' }

describe('Markdown links', () => {
  it('keeps web links and resolves GitLab root-relative links on the instance', () => {
    expect(resolveMarkdownUrl('https://docs.gitlab.com/', base)).toBe('https://docs.gitlab.com/')
    expect(resolveMarkdownUrl('mailto:a@example.com', base)).toBe('mailto:a@example.com')
    expect(resolveMarkdownUrl('/team/other/-/issues/3', base)).toBe('https://gitlab.example/gitlab/team/other/-/issues/3')
    expect(resolveMarkdownUrl('/uploads/abc/log.txt', base)).toBe('https://gitlab.example/gitlab/team/desktop/uploads/abc/log.txt')
  })

  it('opens nothing for scripts, protocol-relative or unknown relative links', () => {
    expect(resolveMarkdownUrl('javascript:alert(1)', base)).toBe('')
    expect(resolveMarkdownUrl('//evil.example/x', base)).toBe('')
    expect(resolveMarkdownUrl('docs/readme.md', base)).toBe('')
    expect(resolveMarkdownUrl('/team/other', {})).toBe('')
  })

  it('finds the project of an MR URL', () => {
    expect(projectUrlOf('https://gitlab.example/team/desktop/-/merge_requests/12')).toBe('https://gitlab.example/team/desktop')
    expect(projectUrlOf('')).toBeUndefined()
  })
})

describe('Markdown images in repository files', () => {
  const file = { ...base, repository: { projectId: '42', path: 'docs/guide/intro.md', ref: 'feature/x' } }
  const raw = (path: string, ref = 'feature%2Fx') => `https://gitlab.example/gitlab/api/v4/projects/42/repository/files/${encodeURIComponent(path)}/raw?ref=${ref}`

  it('reads relative and root images from the file version', () => {
    expect(resolveMarkdownUrl('img/a b.png', file, 'src')).toBe(raw('docs/guide/img/a b.png'))
    expect(resolveMarkdownUrl('./a.png?raw=true', file, 'src')).toBe(raw('docs/guide/a.png'))
    expect(resolveMarkdownUrl('../../logo%20x.png', file, 'src')).toBe(raw('logo x.png'))
    expect(resolveMarkdownUrl('/assets/logo.png', file, 'src')).toBe(raw('assets/logo.png'))
    expect(resolveMarkdownUrl('a.png', { ...base, repository: { projectId: '42', path: 'README.md' } }, 'src')).toBe(raw('a.png', 'HEAD'))
  })

  it('opens relative links as the linked file on GitLab at the same version', () => {
    const blob = 'https://gitlab.example/gitlab/team/desktop/-/blob/feature/x'
    expect(resolveMarkdownUrl('../setup.md#install', file, 'href')).toBe(`${blob}/docs/setup.md#install`)
    expect(resolveMarkdownUrl('/LICENSE', file, 'href')).toBe(`${blob}/LICENSE`)
    expect(resolveMarkdownUrl('a b.md', file, 'href')).toBe(`${blob}/docs/guide/a%20b.md`)
    expect(resolveMarkdownUrl('CHANGELOG.md', { ...base, repository: { projectId: '42', path: 'README.md' } }, 'href')).toBe('https://gitlab.example/gitlab/team/desktop/-/blob/HEAD/CHANGELOG.md')
    // A section of the same file, such as one the table of contents links.
    expect(resolveMarkdownUrl('#usage', file, 'href')).toBe('#usage')
    expect(resolveMarkdownUrl('../../../a.md', file, 'href')).toBe('')
    expect(resolveMarkdownUrl('a.md', { instanceUrl: base.instanceUrl, repository: file.repository }, 'href')).toBe('')
  })

  it('opens a relative link in a comment as the file on the default branch, as GitLab links it', () => {
    const project = { instanceUrl: base.instanceUrl, projectUrl: 'https://gitlab.example/gitlab/team/desktop' }
    expect(resolveMarkdownUrl('docs/a b.md#x', project, 'href')).toBe('https://gitlab.example/gitlab/team/desktop/-/blob/HEAD/docs/a%20b.md#x')
    expect(resolveMarkdownUrl('../a.md', project, 'href')).toBe('')
    expect(resolveMarkdownUrl('a.md', { instanceUrl: base.instanceUrl }, 'href')).toBe('')
  })

  it('keeps uploads and links as before and reads nothing outside the repository', () => {
    expect(resolveMarkdownUrl('/uploads/abc/a.png', file, 'src')).toBe('https://gitlab.example/gitlab/team/desktop/uploads/abc/a.png')
    expect(resolveMarkdownUrl('/uploads/abc/a.png', file, 'href')).toBe('https://gitlab.example/gitlab/team/desktop/uploads/abc/a.png')
    expect(resolveMarkdownUrl('img/a.png', base, 'src')).toBe('')
    expect(resolveMarkdownUrl('../../../a.png', file, 'src')).toBe('')
    expect(resolveMarkdownUrl('data:image/png;base64,AA', file, 'src')).toBe('')
    expect(resolveMarkdownUrl('//evil.example/a.png', file, 'src')).toBe('')
  })
})

describe('remarkGitLabReferences', () => {
  const links = (markdown: string) => {
    const tree = markdownParser.parse(markdown)
    remarkGitLabReferences(base)()(tree as never)
    const found: string[] = []
    const visit = (node: { type: string; url?: string; children?: unknown[] }) => {
      if (node.type === 'link') found.push(node.url ?? '')
      for (const child of node.children ?? []) visit(child as typeof node)
    }
    visit(tree)
    return found
  }

  it('links MRs, issues, users and groups as GitLab does, not addresses, @all or code', () => {
    expect(links('!12 group/app#3 @ota. @team/sub 確認@sato mail@example.com @all `@kato`')).toEqual([
      'https://gitlab.example/gitlab/team/desktop/-/merge_requests/12',
      'https://gitlab.example/gitlab/group/app/-/issues/3',
      'https://gitlab.example/gitlab/ota',
      'https://gitlab.example/gitlab/team/sub',
      'https://gitlab.example/gitlab/sato',
      'mailto:mail@example.com',
    ])
  })

  it('links commits, a range of them, and labels and milestones named in quotes', () => {
    const project = 'https://gitlab.example/gitlab/team/desktop/-'
    expect(links('1a2b3c4d で直しました。コミット:9ba12248b19a04f5e33cb2b1b2bb1d4cd3d1c5f1。group/app@7b8c9d0 1a2b3c4..9f8e7d6')).toEqual([
      `${project}/commit/1a2b3c4d`,
      `${project}/commit/9ba12248b19a04f5e33cb2b1b2bb1d4cd3d1c5f1`,
      'https://gitlab.example/gitlab/group/app/-/commit/7b8c9d0',
      `${project}/compare/1a2b3c4..9f8e7d6`,
    ])
    expect(links('~"要 確認" を %"v 1.0" へ')).toEqual([`${project}/issues?label_name=%E8%A6%81%20%E7%A2%BA%E8%AA%8D`, `${project}/milestones?search_title=v%201.0&state=all`])
  })

  it.each([
    '20261223 と 1234567', 'defaced effaced', '&1a2b3c4d', 'sha256:1a2b3c4d5e6f', '3e42371a-f206-4eb1-7c1c-7825d3890abc', 'index-1a2b3c4.js', '1a2b3c4.js', 'a/1a2b3c4d/b', '`1a2b3c4d`',
    '~/work', '~100件', '50%"', '%1.1',
  ])('leaves %s as text', (text) => { expect(links(text)).toEqual([]) })
})
