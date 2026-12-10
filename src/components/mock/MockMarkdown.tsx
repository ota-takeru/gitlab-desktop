import Box from '@mui/material/Box'
import Link from '@mui/material/Link'
import Typography from '@mui/material/Typography'
import { memo, useEffect, useRef, useState, type ReactElement, type ReactNode } from 'react'
import Markdown, { type Components } from 'react-markdown'
import remarkGfm from 'remark-gfm'
import katex from 'katex'

import { useT } from '../../i18n/useT'
import { emojiForName, useEmojiCatalog, type EmojiCatalog } from '../../lib/awardEmoji'
import { frontMatterAsCode, remarkGitLabMarkdown } from '../../lib/markdownGitLab'
import { remarkGitLabReferences, resolveMarkdownUrl, type MarkdownLinkBase } from '../../lib/markdownLinks'
import { useMarkdownLinks } from '../markdownLinksContext'
import { markdownBodySx } from '../markdownBodySx'
import { rehypeReviewDiff } from '../../lib/markdownReview'
import { grid } from '../../theme'
import type { FullFileDiffAnnotations } from '../../features/mergeRequests/fullFileAnnotations'
import { useGitLabImage } from '../../features/shared/useGitLabImage'
import { alignTop } from '../rows'
import { mermaidSource } from '../../lib/mermaidDiagram'
import { MarkdownMermaid } from './MarkdownMermaid'
import { parsedBodies } from './parsedMarkdown'

interface MarkdownNode { type: string; value?: string; children?: MarkdownNode[] }

/** Replaces GitLab's `:name:` emoji in text; code keeps its own node types and is left as written. */
function remarkGitLabEmoji(catalog: EmojiCatalog | null) {
  const replace = (node: MarkdownNode) => {
    if (node.type === 'text' && node.value) node.value = node.value.replace(/:([a-z0-9_+-]+):/g, (_written, name: string) => emojiForName(name, catalog))
    node.children?.forEach(replace)
  }
  return () => replace
}

/** Drops GitLab's image attributes such as `{width=100 height=50}` written right after an image. */
function remarkGitLabImageAttributes() {
  const strip = (node: MarkdownNode) => {
    node.children?.forEach((child, index, siblings) => {
      const next = siblings[index + 1]
      if (child.type === 'image' && next?.type === 'text' && next.value) next.value = next.value.replace(/^\{[^{}\n]*\}/, '')
      strip(child)
    })
  }
  return strip
}

/** A web link opens through the app (in the default browser, or an MR in the app), never inside the window. */
function MarkdownAnchor({ children, href }: { children?: ReactNode; href?: string }) {
  const { open } = useMarkdownLinks()
  if (!href) return <span>{children}</span>
  // A heading or footnote of the same body, as the table of contents and footnotes link them.
  if (href.startsWith('#')) return <Link href={href} onClick={(event) => { event.preventDefault(); scrollToFragment(event.currentTarget, href.slice(1)) }}>{children}</Link>
  const opensThroughApp = open && /^https?:\/\//iu.test(href)
  return <Link href={href} onClick={opensThroughApp ? (event) => { event.preventDefault(); open(href) } : undefined} rel="noopener noreferrer" target="_blank" title={href}>{children}</Link>
}

function scrollToFragment(from: Element, fragment: string) {
  let name = fragment
  try { name = decodeURIComponent(fragment) } catch { /* written as it is */ }
  const root = from.closest('[data-markdown-root]')
  const target = root?.querySelector(`[id="${CSS.escape(name)}"], [id="user-content-${CSS.escape(name)}"]`)
  target?.scrollIntoView({ block: 'start' })
}

/** Math, typeset as MathML (as GitLab's page typesets it), with its source kept for reading and copying. */
function MarkdownMath({ display, source }: { display: boolean; source: string }) {
  const html = katex.renderToString(source, { displayMode: display, output: 'mathml', throwOnError: false })
  return <Box component={display ? 'div' : 'span'} data-math-display={display ? 'true' : 'false'} data-math-source={source} dangerouslySetInnerHTML={{ __html: html }} sx={display ? { my: 1, overflowX: 'auto' } : undefined} />
}

/** Uploads are read by Rust; WebView never follows an arbitrary image URL. */
function MarkdownImage({ alt, src }: { alt?: string; src?: string }) {
  const { sessionId } = useMarkdownLinks()
  const { data, ready } = useGitLabImage(sessionId, src)
  const t = useT()
  if (data) return <GridImage alt={alt ?? ''} src={data} />
  return <Typography component="span" color="textSecondary" variant="caption">{t(sessionId && src && !ready ? 'common.richMarkdown.imageLoading' : 'common.richMarkdown.imageUnavailable', { alt: alt || t('common.richMarkdown.noAlt') })}</Typography>
}

function GridImage({ alt, src }: { alt: string; src: string }) {
  const ref = useRef<HTMLImageElement | null>(null)
  const [rest, setRest] = useState(0)
  useEffect(() => {
    const image = ref.current
    if (!image || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => {
      const height = image.getBoundingClientRect().height
      setRest(Math.ceil(height / grid - 0.01) * grid - height)
    })
    observer.observe(image)
    return () => observer.disconnect()
  }, [])
  return <Box component="img" alt={alt} loading="lazy" ref={ref} src={src} sx={{ display: 'block', height: 'auto', maxHeight: 480, maxWidth: '100%', mb: `${rest}px`, objectFit: 'contain' }} />
}

/** Up to this many characters a table cell keeps one line, so an ID or a date is not split to make room for a sentence. */
const SHORT_CELL_LENGTH = 16

function textLength(node: MarkdownNode | undefined): number {
  return (node?.value?.length ?? 0) + (node?.children ?? []).reduce((total, child) => total + textLength(child), 0)
}

const isShortCell = (node: MarkdownNode | undefined) => textLength(node) <= SHORT_CELL_LENGTH || undefined

const components: Components = {
  a: ({ href, children }) => <MarkdownAnchor href={href}>{children}</MarkdownAnchor>,
  img: ({ alt, src }) => <MarkdownImage alt={alt} src={src} />,
  code: ({ children, node }) => node?.properties?.dataMath === 'inline'
    ? <MarkdownMath display={false} source={String(children)} />
    : <Typography component="code" variant="code" sx={{ fontSize: 'inherit', whiteSpace: 'pre-wrap' }}>{children}</Typography>,
  pre: ({ node, ...props }) => {
    const math = mathSource(node)
    if (math !== null) return <MarkdownMath display source={math} />
    const source = mermaidSource(node)
    return source === null ? <pre {...props} /> : <MarkdownMermaid {...props} source={source} />
  },
  // A wide or long table scrolls by itself, so its scrollbars stay beside it and the text around it stays put.
  table: (props) => <div data-table-scroll><table {...{ ...props, node: undefined }} /></div>,
  td: ({ node, ...props }) => <td {...props} data-short-cell={isShortCell(node)} />,
  th: ({ node, ...props }) => <th {...props} data-short-cell={isShortCell(node)} />,
}

/** The source of a ```math block, or null for any other code block. */
function mathSource(node: { children?: unknown[] } | undefined): string | null {
  const code = node?.children?.[0] as { tagName?: string; properties?: { className?: unknown }; children?: { value?: string }[] } | undefined
  const classes = code?.properties?.className
  if (code?.tagName !== 'code' || !Array.isArray(classes) || !classes.includes('language-math')) return null
  return (code.children ?? []).map((child) => child.value ?? '').join('').replace(/\n$/u, '')
}

/** GitLab keeps the footnotes' heading for screen readers only. */
const remarkRehypeOptions = { footnoteLabelProperties: { style: 'position:absolute;width:1px;height:1px;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap' } }

const MAX_PARSED_BODIES = 2000

/** Annotations are built once per file and not changed afterwards, so each one's key is worked out once. */
const reviewKeys = new WeakMap<FullFileDiffAnnotations, string>()
function reviewKeyOf(annotations: FullFileDiffAnnotations): string {
  let key = reviewKeys.get(annotations)
  if (key === undefined) {
    key = `${[...annotations.addedLines].join(',')}|${[...annotations.removedByAnchor.values()].flat().map((item) => `${item.anchorLine}:${item.oldStart}:${item.text}`).join('|')}`
    reviewKeys.set(annotations, key)
  }
  return key
}
/** The key of the empty annotations a blame-only body is given. */
const EMPTY_REVIEW_KEY = '|'

function parseMarkdown(body: string, catalog: EmojiCatalog | null, base: MarkdownLinkBase, review?: FullFileDiffAnnotations, renderBlame?: (line: number) => ReactNode): ReactElement {
  // Bodies parsed before the emoji list loaded only know the common emoji, so they are kept apart;
  // so are bodies from different projects, whose references point elsewhere.
  const annotations = review ?? (renderBlame ? { addedLines: new Set<number>(), removedByAnchor: new Map() as FullFileDiffAnnotations['removedByAnchor'], consistent: true } : undefined)
  const reviewKey = review ? reviewKeyOf(review) : annotations ? EMPTY_REVIEW_KEY : ''
  const repository = base.repository ? `${base.repository.projectId}:${base.repository.ref ?? ''}:${base.repository.path}` : ''
  const key = `${catalog ? 'emoji' : 'common'}\n${base.instanceUrl ?? ''}\n${base.projectUrl ?? ''}\n${repository}\n${renderBlame ? 'blame' : 'plain'}\n${reviewKey}\n${body}`
  const cached = parsedBodies.get(key)
  if (cached) {
    parsedBodies.delete(key)
    parsedBodies.set(key, cached)
    return cached
  }
  const remarkPlugins = [remarkGfm, remarkGitLabMarkdown, remarkGitLabImageAttributes, remarkGitLabEmoji(catalog),remarkGitLabReferences(base)]
  const urlTransform = (url: string, key: string) => resolveMarkdownUrl(url, base, key)
  // `Markdown` is synchronous and uses no hooks, so its output can be kept and reused.
  const markdownComponents: Components = renderBlame ? {
    ...components,
    div: ({ children, node }) => {
      const value = node?.properties?.['data-review-blame-line']
      const line = typeof value === 'string' ? Number(value) : NaN
      if (!Number.isSafeInteger(line) || line < 1) return <div>{children}</div>
      return <Box component="div" data-review-blame-line={line} sx={{ ...alignTop, display: 'grid', gap: 1, gridTemplateColumns: 'minmax(110px, 132px) minmax(0, 1fr)', minWidth: 0 }}>
        <Box className="markdown-blame-cell" sx={{ minWidth: 0 }}>{renderBlame(line)}</Box>
        <Box sx={{ minWidth: 0 }}>{children}</Box>
      </Box>
    },
  } : components
  const parsed = Markdown({ children: frontMatterAsCode(body), components: markdownComponents, rehypePlugins: annotations ? [rehypeReviewDiff(annotations, Boolean(renderBlame))] : [], remarkPlugins, remarkRehypeOptions, skipHtml: true, urlTransform })
  parsedBodies.set(key, parsed)
  if (parsedBodies.size > MAX_PARSED_BODIES) parsedBodies.delete(parsedBodies.keys().next().value!)
  return parsed
}

/** A local preview of basic Markdown, GitLab emoji and references; other GitLab-specific commands are not executed. */
export const MockMarkdown = memo(function MockMarkdown({ body, renderBlame, review, size = 'body2' }: { body: string; renderBlame?: (line: number) => ReactNode; review?: FullFileDiffAnnotations; size?: 'body1' | 'body2' }) {
  const { catalog } = useEmojiCatalog()
  const { instanceUrl, projectUrl, repository } = useMarkdownLinks()
  return <Box data-markdown-root sx={markdownBodySx(size)}>{parseMarkdown(body, catalog, { instanceUrl, projectUrl, repository }, review, renderBlame)}</Box>
})
