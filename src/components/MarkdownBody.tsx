import { cssVars } from '../ui/cssVars'
import { TextLink } from '../ui/TextLink'
import { memo, type HTMLAttributes, type ReactElement, type ReactNode } from 'react'
import Markdown, { type Components } from 'react-markdown'
import { gitLabMarkdownBase } from '../lib/markdownParser'
import type { PluggableList } from 'unified'
import katex from 'katex'

import { useT } from '../i18n/useT'
import { attachmentLink } from '../lib/attachmentLinks'
import { codeBlock, type CodeNode } from '../lib/codeBlockTokens'
import { emojiForName, useEmojiCatalog, type EmojiCatalog } from '../lib/awardEmoji'
import { ALERT_KINDS, frontMatterAsCode, remarkGitLabMarkdown } from '../lib/markdownGitLab'
import { remarkAutolinkEnd } from '../lib/markdownAutolinkEnd'
import { htmlPlugins } from '../lib/markdownHtml'
import { imageSource, remarkGitLabReferences, resolveMarkdownUrl, type LocalImage, type MarkdownRepositoryFile } from '../lib/markdownLinks'
import { AttachmentDownloadButton } from './AttachmentDownloadButton'
import { useMarkdownLinks, type MarkdownLinks } from './markdownLinksContext'
import { blameAbove, changeBand, hasChanges, isOldVersion, rehypeReview, remarkHiddenSource, touchedLines, type ChangeBand, type MarkdownReview, type ReviewNode } from '../lib/markdownReview'
import { videoAddress } from '../lib/videos'
import { useGitLabImage } from './useGitLabImage'
import { useGridRest } from './useGridRest'
import { VideoPlayer } from './VideoPlayer'
import { mermaidSource } from '../lib/mermaidDiagram'
import { MarkdownCode } from './MarkdownCode'
import { MarkdownMermaid } from './MarkdownMermaid'
import { parsedBodies } from './parsedMarkdown'
import { markdownBody } from './markdownTypography'
import { markdownCode, markdownNote } from '../ui/markdownParts'
import hidden from '../ui/visuallyHidden.module.css'
import styles from './MarkdownBody.module.css'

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

/**
 * A web link opens through the app (in the default browser, or an MR in the app), never inside the window. The link of
 * an attached file has a button beside it to download the file.
 */
function MarkdownAnchor({ children, href, id }: { children?: ReactNode; href?: string; id?: string }) {
  const { instanceUrl, open, sessionId } = useMarkdownLinks()
  // Without an address it can still be where a link in the body goes.
  if (!href) return <span id={id}>{children}</span>
  // A heading or footnote of the same body, as the table of contents and footnotes link them.
  if (href.startsWith('#')) return <TextLink href={href} onClick={(event) => { event.preventDefault(); scrollToFragment(event.currentTarget, href.slice(1)) }}>{children}</TextLink>
  const opensThroughApp = open && /^https?:\/\//iu.test(href)
  const link = <TextLink external href={href} onClick={opensThroughApp ? (event) => { event.preventDefault(); open(href) } : undefined} title={href}>{children}</TextLink>
  const attachment = opensThroughApp && sessionId && instanceUrl ? attachmentLink(href, instanceUrl) : null
  return attachment && sessionId ? <>{link}<AttachmentDownloadButton attachment={attachment} sessionId={sessionId} /></> : link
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
  // A `$$…$$` stands in a paragraph, which holds no div; displayMath gives the span a line of its own.
  return <span className={display ? styles.displayMath : undefined} data-math-display={display ? 'true' : 'false'} data-math-source={source} dangerouslySetInnerHTML={{ __html: html }} />
}

/** The title of an alert that was given none: what its kind is called. */
function AlertTitle({ kind }: { kind: unknown }) {
  const t = useT()
  const known = ALERT_KINDS.find((item) => item === kind)
  return known ? t(`common.richMarkdown.alert.${known}`) : null
}

/** The place an image takes, as an `<img>` written in HTML asks for it. */
interface ImageSize { align?: unknown; height?: number | string; width?: number | string }

/** Images are read by Rust; WebView never follows an arbitrary image URL. */
function MarkdownImage({ alt, src, ...size }: ImageSize & { alt?: string; src?: string }) {
  const { repository, sessionId } = useMarkdownLinks()
  const source = src ? imageSource(src, repository) : undefined
  // Without a session or an address there is nothing to read, and no query client is needed (a preview, the UI catalog).
  if (!sessionId || !source) return <ImageNote alt={alt} loading={false} />
  return <SessionImage {...size} alt={alt} sessionId={sessionId} source={source} />
}

function SessionImage({ alt, sessionId, source, ...size }: ImageSize & { alt?: string; sessionId: string; source: string | LocalImage }) {
  const { data, ready } = useGitLabImage(sessionId, source)
  if (data) return <GridImage {...size} alt={alt ?? ''} src={data} />
  return <ImageNote alt={alt} loading={!ready} />
}

function ImageNote({ alt, loading }: { alt?: string; loading: boolean }) {
  const t = useT()
  return <span className={markdownNote}>{t(loading ? 'common.richMarkdown.imageLoading' : 'common.richMarkdown.imageUnavailable', { alt: alt || t('common.richMarkdown.noAlt') })}</span>
}

function GridImage({ align, alt, height, src, width }: ImageSize & { alt: string; src: string }) {
  // With a width, the height follows from it.
  const ownHeight = !width && /^\d+$/u.test(String(height ?? '')) ? `${height}px` : undefined
  const [ref, rest] = useGridRest<HTMLImageElement>()
  return <img className={styles.image} alt={alt} data-align={typeof align === 'string' ? align.toLowerCase() : undefined} loading="lazy" ref={ref} src={src} style={cssVars({ '--grid-rest': `${rest}px`, ...(ownHeight ? { '--image-height': ownHeight } : {}) })} width={width} />
}

/** A video of the connected GitLab or the linked clone, with the link to its file under it; of any other, only the link. */
function MarkdownVideo({ children, src, title, width }: { children?: ReactNode; src?: string; title?: string; width?: number | string }) {
  const { instanceUrl, repository, sessionId } = useMarkdownLinks()
  const source = src ? imageSource(src, repository) : undefined
  const address = sessionId && source ? videoAddress(sessionId, source, instanceUrl) : null
  if (!address) return children
  return <><VideoPlayer name={title ?? ''} size="text" src={address} width={width} />{children}</>
}

/** Up to this many characters a table cell keeps one line, so an ID or a date is not split to make room for a sentence. */
const SHORT_CELL_LENGTH = 16

function textLength(node: MarkdownNode | undefined): number {
  return (node?.value?.length ?? 0) + (node?.children ?? []).reduce((total, child) => total + textLength(child), 0)
}

const isShortCell = (node: MarkdownNode | undefined) => textLength(node) <= SHORT_CELL_LENGTH || undefined

/** A row of a table or lines of a code block that changed in it; their numbers show on hover, as nothing is beside them. */
function ChangedLines({ as: Element, node, ...props }: HTMLAttributes<HTMLElement> & { as: 'del' | 'ins' | 'tr'; node?: { properties?: Record<string, unknown> } }) {
  const t = useT()
  const kind = node?.properties?.['data-change']
  const lines = String(node?.properties?.['data-change-lines'])
  return <Element {...props} title={kind ? t(kind === 'remove' ? 'common.markdownReview.removedTitle' : 'common.markdownReview.addedTitle', { lines }) : props.title} />
}

const changedCode = (node: CodeNode, children: ReactNode) => <ChangedLines as={node.tagName === 'del' ? 'del' : 'ins'} data-change={node.properties?.['data-change']} node={node}>{children}</ChangedLines>

const components: Components = {
  a: ({ href, id, children }) => <MarkdownAnchor href={href} id={id}>{children}</MarkdownAnchor>,
  img: ({ node, src, ...props }) => <MarkdownImage align={node?.properties?.align} alt={props.alt} height={props.height} src={src} width={props.width} />,
  p: ({ children, node, ...props }) => <p {...props}>{node?.properties?.dataAlertTitle && !node.children.length ? <AlertTitle kind={node.properties.dataAlertTitle} /> : children}</p>,
  code: ({ children, node }) => node?.properties?.dataMath
    ? <MarkdownMath display={node.properties.dataMath === 'display'} source={String(children)} />
    : <code className={markdownCode}>{children}</code>,
  pre: ({ node, ...props }) => {
    const math = mathSource(node)
    if (math !== null) return <MarkdownMath display source={math} />
    const source = mermaidSource(node)
    if (source !== null) return <MarkdownMermaid {...props} source={source} />
    const code = codeBlock(node as CodeNode | undefined)
    return code ? <MarkdownCode {...props} {...code} renderChange={changedCode} /> : <pre {...props} />
  },
  video: ({ children, src, title, width }) => <MarkdownVideo src={src} title={title} width={width}>{children}</MarkdownVideo>,
  // A wide or long table scrolls by itself, so its scrollbars stay beside it and the text around it stays put.
  table: (props) => <div data-table-scroll><table {...{ ...props, node: undefined }} /></div>,
  tr: (props) => <ChangedLines as="tr" {...props} />,
  ins: (props) => <ChangedLines as="ins" {...props} />,
  del: (props) => <ChangedLines as="del" {...props} />,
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
const remarkRehypeOptions = { footnoteLabelProperties: { className: [hidden.visuallyHidden] } }

const MAX_PARSED_BODIES = 2000

/** A review is made once per file and not changed afterwards, so each one's key is worked out once. */
const reviewKeys = new WeakMap<MarkdownReview, string>()
function reviewKeyOf(review: MarkdownReview): string {
  let key = reviewKeys.get(review)
  if (key === undefined) {
    key = hasChanges(review) ? `${JSON.stringify(review.changes)}\n${review.oldBody}` : ''
    reviewKeys.set(review, key)
  }
  return key
}
const repositoryKey = (repository: MarkdownRepositoryFile | undefined) =>
  repository ? `${repository.local ? 'local' : 'gitlab'}:${repository.projectId}:${repository.ref ?? ''}:${repository.path}` : ''

/** What to mark in the body and how; the functions are kept with the parsed body, so they may depend on nothing else. */
interface ReviewView {
  /** The body is a changed part of a file. */
  changed?: boolean
  renderBlame?: (line: number, above: readonly number[]) => ReactNode
  renderChange?: (change: ChangeBand, children: ReactNode) => ReactNode
  review?: MarkdownReview
}
const NO_REVIEW: MarkdownReview = { changes: [], oldBody: '' }

function parseMarkdown(body: string, catalog: EmojiCatalog | null, links: MarkdownLinks, { changed = false, renderBlame, renderChange, review = renderBlame && NO_REVIEW }: ReviewView): ReactElement {
  // Bodies parsed before the emoji list loaded only know the common emoji, so they are kept apart;
  // so are bodies from different projects, whose references point elsewhere.
  const views = [catalog && 'emoji', changed && 'changed', review && 'review', renderBlame && 'blame', renderChange && 'change'].filter(Boolean).join()
  const key = [views, links.instanceUrl, links.projectUrl, repositoryKey(links.repository), review && repositoryKey(links.oldRepository), review && reviewKeyOf(review), body].join('\n')
  const cached = parsedBodies.get(key)
  if (cached) {
    parsedBodies.delete(key)
    parsedBodies.set(key, cached)
    return cached
  }
  const oldLinks = { ...links, repository: links.oldRepository ?? links.repository }
  const markdownComponents: Components = review ? {
    ...components,
    div: ({ children, node, ...props }) => {
      const change = changeBand(node)
      if (change && renderChange) return renderChange(change, children)
      const line = Number(node?.properties?.['data-review-blame-line'])
      if (!line || !renderBlame) return <div {...props}>{children}</div>
      return <div className={styles.blameLine} data-review-blame-line={line}>
        <div className={styles.blameText}>{children}</div>
        <div className={styles.blameText}>{renderBlame(line, blameAbove(node))}</div>
      </div>
    },
  } : components
  const marked = review && hasChanges(review)
  const run = (written: string, isTouched: ((line: number) => boolean) | null, rehypeLast: PluggableList) => {
    const text = frontMatterAsCode(written)
    // `Markdown` is synchronous and uses no hooks, so its output can be kept and reused.
    return Markdown({
      children: text, components: markdownComponents,
      rehypePlugins: [...htmlPlugins(text, isTouched !== null), ...rehypeLast],
      remarkPlugins: [...gitLabMarkdownBase, remarkAutolinkEnd, remarkGitLabMarkdown, remarkGitLabImageAttributes, remarkGitLabEmoji(catalog), remarkGitLabReferences(links), ...(isTouched ? [remarkHiddenSource(isTouched, text)] : [])],
      remarkRehypeOptions, skipHtml: true,
      urlTransform: (url, name, node) => resolveMarkdownUrl(url, isOldVersion(node) ? oldLinks : links, name),
    })
  }
  const touching = (side: 'old' | 'new') => {
    const lines = touchedLines(review!.changes, side)
    return (line: number) => lines.has(line)
  }
  let old: ReviewNode | null = null
  // The blocks of the old version are taken before they become elements, as they go into the new one.
  if (marked && review.oldBody) run(review.oldBody, touching('old'), [() => (root: ReviewNode) => { old = { ...root }; root.children = [] }])
  const parsed = run(body, marked ? touching('new') : changed ? () => true : null, review ? [rehypeReview(review, old, Boolean(renderBlame))] : [])
  parsedBodies.set(key, parsed)
  if (parsedBodies.size > MAX_PARSED_BODIES) parsedBodies.delete(parsedBodies.keys().next().value!)
  return parsed
}

interface MarkdownBodyProps {
  body: string
  /** The body is a changed part of a file: what is inside every `<details>` shows, and so does the source of what draws nothing. */
  changed?: boolean
  registerBlocks?: (nodes: NodeListOf<HTMLElement>) => (() => void) | undefined
  /** The blame of a line, beside each block; `above` are the lines of the two blocks right above it, the nearest first. It must not depend on anything but these. */
  renderBlame?: (line: number, above: readonly number[]) => ReactNode
  /** Draws a band of changed blocks. It must not depend on anything but its arguments and whether blame is shown. */
  renderChange?: (change: ChangeBand, children: ReactNode) => ReactNode
  /** The changes of a whole file, shown in it. */
  review?: MarkdownReview
  size?: 'body1' | 'body2'
}

/** A local preview of Markdown with its display-only HTML, GitLab emoji and references; other GitLab-specific commands are not executed. */
export const MarkdownBody = memo(function MarkdownBody({ body, changed, registerBlocks, renderBlame, renderChange, review, size = 'body2' }: MarkdownBodyProps) {
  const { catalog } = useEmojiCatalog()
  const parsed = parseMarkdown(body, catalog, useMarkdownLinks(), { changed, renderBlame, renderChange, review })
  return <div className={markdownBody(size)} data-markdown-root ref={registerBlocks ? node => {
    if (node) return registerBlocks(node.querySelectorAll<HTMLElement>('[data-source-start], [data-file-anchor]'))
  } : undefined}>{parsed}</div>
})
