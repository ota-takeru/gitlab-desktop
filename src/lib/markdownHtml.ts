/**
 * The HTML written inside Markdown, as GitLab shows it: only tags and attributes that display something are kept.
 * Scripts, styles, frames, forms, event handlers and `style` attributes are removed, whatever way they are written,
 * because the body is parsed as a browser parses HTML before it is filtered. Images and videos still go through the app
 * (`MarkdownBody`), so no address in the HTML is requested by the WebView.
 */
import rehypeRaw from 'rehype-raw'
import rehypeSanitize, { type Options as Schema } from 'rehype-sanitize'
import type { PluggableList } from 'unified'

import hidden from '../ui/visuallyHidden.module.css'

interface HtmlNode {
  type: string
  tagName?: string
  value?: string
  properties?: Record<string, unknown>
  children?: HtmlNode[]
}

/** The tags GitLab keeps in Markdown, without those that only its own page uses. */
const TAGS = [
  'a', 'abbr', 'b', 'bdo', 'blockquote', 'br', 'caption', 'cite', 'code', 'dd', 'del', 'details', 'dfn', 'div', 'dl', 'dt', 'em', 'figcaption', 'figure',
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'hr', 'i', 'img', 'input', 'ins', 'kbd', 'li', 'mark', 'ol', 'p', 'pre', 'q', 'rp', 'rt', 'ruby', 's', 'samp', 'section',
  'small', 'span', 'strike', 'strong', 'sub', 'summary', 'sup', 'table', 'tbody', 'td', 'tfoot', 'th', 'thead', 'time', 'tr', 'tt', 'ul', 'var', 'video', 'wbr',
]

/** Tags removed with what is inside them, which is no text to read. Any other unknown tag leaves its content. */
const REMOVED_WITH_CONTENT = ['iframe', 'math', 'noembed', 'noframes', 'noscript', 'object', 'plaintext', 'script', 'style', 'svg', 'template', 'textarea', 'title', 'xmp']

const ALIGNED = ['align']
const CELL = ['align', 'colSpan', 'rowSpan', 'scope', 'vAlign', 'width']

const schema: Schema = {
  ancestors: { tbody: ['table'], td: ['table'], tfoot: ['table'], th: ['table'], thead: ['table'], tr: ['table'] },
  attributes: {
    '*': ['dir', 'id', 'lang', 'title'],
    // The footnotes' own attributes, then the parts of the body that the app's own plugins mark.
    a: ['ariaDescribedBy', 'ariaLabel', 'dataFootnoteBackref', 'dataFootnoteRef', 'href', ['className', 'data-footnote-backref']],
    code: [['className', /^language-./u], 'dataMath'],
    details: ['open'],
    div: [...ALIGNED, 'dataAlert'],
    h1: ALIGNED,
    h2: [...ALIGNED, ['className', hidden.visuallyHidden]],
    h3: ALIGNED,
    h4: ALIGNED,
    h5: ALIGNED,
    h6: ALIGNED,
    img: ['align', 'alt', 'height', 'src', 'width'],
    input: ['checked', ['disabled', true], ['type', 'checkbox']],
    li: ['dataInapplicable', 'value', ['className', 'task-list-item']],
    ol: ['reversed', 'start', 'type', ['className', 'contains-task-list']],
    p: [...ALIGNED, 'dataAlertTitle'],
    section: ['dataFootnotes', ['className', 'footnotes']],
    span: [['className', 'idiff', 'addition', 'deletion']],
    table: ['align', 'width'],
    td: CELL,
    th: CELL,
    time: ['dateTime'],
    tr: ALIGNED,
    ul: [['className', 'contains-task-list']],
    video: ['src', 'title', 'width'],
  },
  // `ownNames` keeps ids apart from the page's own; the headings and footnotes already have the prefix.
  clobber: [],
  protocols: { href: ['http', 'https', 'mailto'], src: ['http', 'https'] },
  required: { input: { disabled: true, type: 'checkbox' } },
  strip: REMOVED_WITH_CONTENT,
  tagNames: TAGS,
}

const PREFIX = 'user-content-'
const FOOTNOTE_LABEL = 'footnote-label'

/**
 * Written ids get the prefix the app's own have, so that they cannot take the name of a part of the page; an old
 * `<a name>` is such an id. A player becomes what one written in Markdown does, and an input other than
 * a checkbox is left out, as only checkboxes are shown.
 */
function rehypeOwnNames() {
  const visit = (node: HtmlNode) => {
    node.children = node.children?.flatMap((child) => {
      if (child.type !== 'element') return [child]
      if (child.tagName === 'input' && child.properties?.type !== 'checkbox') return []
      return [child.tagName === 'video' ? video(child) : child.tagName === 'audio' ? playerLink(child) : child]
    })
    for (const child of node.children ?? []) {
      const properties = child.properties
      if (properties) {
        // The filter compares schemes as they are written, and `MAILTO:` is one too.
        if (typeof properties.href === 'string') properties.href = properties.href.replace(/^[a-z][a-z\d+.-]*:/iu, (scheme) => scheme.toLowerCase())
        const id = properties.id ?? (child.tagName === 'a' ? properties.name : undefined)
        if (typeof id === 'string' && id) properties.id = id.startsWith(PREFIX) || id === FOOTNOTE_LABEL ? id : `${PREFIX}${id}`
      }
      visit(child)
    }
  }
  return visit
}

/** A video with a link to its file inside, for where it cannot be played. One made from Markdown already has it. */
function video(player: HtmlNode): HtmlNode {
  const link = player.children?.find((child) => child.tagName === 'a') ?? playerLink(player)
  const { title, width } = player.properties ?? {}
  const src = playerSource(player)
  return { ...player, properties: { src, title: typeof title === 'string' && title ? title : src, width }, children: [link] }
}

function playerSource(player: HtmlNode): string {
  const source = player.properties?.src ?? player.children?.find((child) => child.tagName === 'source')?.properties?.src
  return typeof source === 'string' ? source : ''
}

function playerLink(player: HtmlNode): HtmlNode {
  const href = playerSource(player)
  const title = player.properties?.title
  return { ...player, tagName: 'a', properties: { href }, children: [{ type: 'text', value: typeof title === 'string' && title ? title : href }] }
}

/** Every `<details>` open, so that a change inside one is seen. */
function rehypeOpenDetails() {
  const visit = (node: HtmlNode) => {
    if (node.tagName === 'details') node.properties = { ...node.properties, open: true }
    node.children?.forEach(visit)
  }
  return visit
}

/** Something that can begin a tag, a comment or a declaration; most bodies have none and are not parsed again. */
const HTML = /<[a-z/!?]/iu

/** The plugins that show the HTML in `body`; none when it has none, as raw HTML is then not there to show. */
export function htmlPlugins(body: string, openDetails: boolean): PluggableList {
  if (!HTML.test(body)) return []
  return [rehypeRaw, rehypeOwnNames, [rehypeSanitize, schema], ...(openDetails ? [rehypeOpenDetails] : [])]
}
