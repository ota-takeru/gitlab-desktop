/**
 * GitLab Flavored Markdown beyond GFM, as GitLab renders it: front matter, the table of contents, inapplicable tasks,
 * inline diffs, math, quotes between `>>>` lines, alerts, videos and audio links. The rich editor cannot show these, so `hasGitLabOnlySyntax` tells
 * it to leave such a body to the Markdown input.
 */
import type { Blockquote, Heading, Link, List, ListItem, Nodes, Paragraph, Parent as MdastParent, PhrasingContent, Root, RootContent, Text } from 'mdast'
import { toString } from 'mdast-util-to-string'

import { markdownParser as parser } from './markdownParser'
import { renderedFileKind } from './renderedFiles'

/** GitLab's front matter: YAML, TOML or JSON between delimiter lines at the very start. */
const FRONT_MATTER = /^(---|\+\+\+|;;;)[ \t]*\r?\n([\s\S]*?\r?\n)?\1[ \t]*(?:\r?\n|$)/u
const FRONT_MATTER_LANGUAGE: Record<string, string> = { '---': 'yaml', '+++': 'toml', ';;;': 'json' }

/**
 * The body with its front matter written as a fenced code block of the same lines, as GitLab shows it; line
 * numbers stay where they were, for the review marks of a repository file.
 */
export function frontMatterAsCode(body: string): string {
  const match = FRONT_MATTER.exec(body)
  if (!match) return body
  const content = match[2] ?? ''
  // A fence longer than any backquotes inside, so the front matter cannot end it.
  const fence = '`'.repeat(Math.max(3, ...[...content.matchAll(/`+/gu)].map((run) => run[0].length + 1)))
  const end = match[0].endsWith('\n') ? '\n' : ''
  return `${fence}${FRONT_MATTER_LANGUAGE[match[1]]}\n${content}${fence}${end}${body.slice(match[0].length)}`
}

/** `[[_TOC_]]` or `[TOC]` alone in a paragraph, with up to three spaces before it. */
const TABLE_OF_CONTENTS = /^ {0,3}(?:\[\[_TOC_\]\]|\[TOC\])[ \t]*$/u
/** GitLab's inline diff: `{+ added +}`, `[+ added +]`, `{- deleted -}` or `[- deleted -]`. */
const INLINE_DIFF = /\{\+(.+?)\+\}|\[\+(.+?)\+\]|\{-(.+?)-\}|\[-(.+?)-\]/gu
const INAPPLICABLE_TASK = /^\[~\](?:[ \t]+|$)/u
/** Linked rather than shown as an image, as GitLab's page does without its player. */
const AUDIO = /\.(?:mp3|oga|ogg|spx|wav)$/iu

declare module 'mdast' {
  interface GitLabVideo extends MdastParent { type: 'gitLabVideo'; children: Link[] }
  interface PhrasingContentMap { gitLabVideo: GitLabVideo }
  interface RootContentMap { gitLabVideo: GitLabVideo }
}

type Parent = Extract<Nodes, { children: unknown[] }>

function sourceOf(node: Nodes, body: string): string {
  const { start, end } = node.position ?? {}
  return start?.offset === undefined || end?.offset === undefined ? '' : body.slice(start.offset, end.offset)
}

/** GitLab's anchor for a heading: lower case, word characters and hyphens, a number added when it repeats. */
function slugger() {
  const seen = new Map<string, number>()
  return (text: string) => {
    const base = text.trim().toLowerCase().replace(/[^\p{L}\p{N}\p{M}_\s-]/gu, '').replace(/\s/gu, '-') || 'section'
    const count = seen.get(base) ?? 0
    seen.set(base, count + 1)
    return count ? `${base}-${count}` : base
  }
}

/** The GitLab-only parts of `tree`, turned into what GitLab shows. */
export function remarkGitLabMarkdown() {
  return (tree: Root, file: { value?: unknown }) => {
    const body = typeof file.value === 'string' ? file.value : ''
    const slug = slugger()
    const headings: { depth: number; slug: string; text: PhrasingContent[] }[] = []
    const contents: Paragraph[] = []
    const visit = (node: Nodes, parent: Parent | null) => {
      let heading: { depth: number; slug: string; text: PhrasingContent[] } | null = null
      if (node.type === 'heading') {
        const anchor = slug(toString(node))
        node.data = { ...node.data, hProperties: { ...node.data?.hProperties, id: `user-content-${anchor}` } }
        heading = { depth: node.depth, slug: anchor, text: [] }
        headings.push(heading)
      }
      if (node.type === 'paragraph' && parent?.type === 'root' && TABLE_OF_CONTENTS.test(sourceOf(node, body))) contents.push(node)
      if (node.type === 'listItem') inapplicable(node)
      if (node.type === 'blockquote') alert(node, body)
      if ('children' in node) {
        const children = node.children as Nodes[]
        quoteBetweenFences(children, body)
        for (let index = 0; index < children.length; index += 1) {
          const replaced = phrasing(children, index)
          if (replaced) index += replaced - 1
          else visit(children[index], node as Parent)
        }
      }
      // Taken once the heading's own text is converted; its links are left out, as the entry is a link itself.
      if (heading) heading.text = withoutLinks(structuredClone((node as Heading).children))
    }
    visit(tree, null)
    for (const paragraph of contents) {
      const index = tree.children.indexOf(paragraph)
      tree.children.splice(index, 1, ...(headings.length ? [tableOfContentsList(headings)] : []))
    }
  }
}

/** A line of only `>>>` or more, which CommonMark reads as empty quotes inside each other. */
const QUOTE_FENCE = /^>{3,}(?=[ \t]*$)/u
const quoteFence = (node: Nodes, body: string) => node.type === 'blockquote' ? QUOTE_FENCE.exec(sourceOf(node, body))?.[0].length ?? 0 : 0

/** Makes the blocks between two `>>>` lines a quote. The line that ends it has as many `>`, or the text ends first. */
function quoteBetweenFences(children: Nodes[], body: string) {
  for (let start = 0; start < children.length; start += 1) {
    const length = quoteFence(children[start], body)
    if (!length) continue
    const closing = children.findIndex((node, index) => index > start && quoteFence(node, body) >= length)
    const end = closing < 0 ? children.length : closing
    const from = children[start].position
    const to = children[closing < 0 ? end - 1 : closing].position
    const quote: Blockquote = { type: 'blockquote', children: children.slice(start + 1, end) as Blockquote['children'], ...(from && to ? { position: { start: from.start, end: to.end } } : {}) }
    children.splice(start, end + (closing < 0 ? 0 : 1) - start, quote)
  }
}

function withoutLinks(nodes: PhrasingContent[]): PhrasingContent[] {
  return nodes.flatMap((node): PhrasingContent[] => {
    if (node.type === 'link' || node.type === 'linkReference' || node.type === 'gitLabVideo') return withoutLinks(node.children)
    return 'children' in node ? [{ ...node, children: withoutLinks(node.children as PhrasingContent[]) } as PhrasingContent] : [node]
  })
}

function tableOfContentsList(headings: { depth: number; slug: string; text: PhrasingContent[] }[]): List {
  const root: List = { type: 'list', ordered: false, spread: false, children: [] }
  const stack: { depth: number; item: ListItem | null; list: List }[] = [{ depth: 0, item: null, list: root }]
  for (const heading of headings) {
    while (stack.length > 1 && stack.at(-1)!.depth >= heading.depth) stack.pop()
    const top = stack.at(-1)!
    const item: ListItem = { type: 'listItem', spread: false, children: [{ type: 'paragraph', children: [{ type: 'link', url: `#${heading.slug}`, children: structuredClone(heading.text) }] }] }
    if (top.item && !top.item.children.some((child) => child.type === 'list')) top.item.children.push(top.list)
    top.list.children.push(item)
    stack.push({ depth: heading.depth, item, list: { type: 'list', ordered: false, spread: false, children: [] } })
  }
  return root
}

export const ALERT_KINDS = ['note', 'tip', 'important', 'caution', 'warning'] as const
export type AlertKind = (typeof ALERT_KINDS)[number]

/** `[!note]` at the start of a quote makes it an alert; what follows on the line replaces its title. */
const ALERT = new RegExp(String.raw`^\[!(${ALERT_KINDS.join('|')})\][ \t]*`, 'iu')

/** The kind of alert a quote is, with the text that starts it. */
function alertStart(quote: Blockquote): { kind: AlertKind; paragraph: Paragraph; text: Text; marker: string } | null {
  const paragraph = quote.children[0]
  const text = paragraph?.type === 'paragraph' ? paragraph.children[0] : undefined
  const match = text?.type === 'text' ? ALERT.exec(text.value) : null
  if (!match || paragraph?.type !== 'paragraph' || text?.type !== 'text') return null
  return { kind: match[1].toLowerCase() as AlertKind, marker: match[0], paragraph, text }
}

/** Turns such a quote into an alert: its title, empty when the kind names it, and the rest of the quote. */
function alert(quote: Blockquote, body: string) {
  const start = alertStart(quote)
  if (!start) return
  const { kind, marker, paragraph, text } = start
  text.value = text.value.slice(marker.length)
  const title: PhrasingContent[] = []
  let rest: PhrasingContent[] = []
  for (const [index, child] of paragraph.children.entries()) {
    const newline = child.type === 'text' ? child.value.indexOf('\n') : -1
    if (child.type === 'text' && newline >= 0) {
      title.push({ type: 'text', value: child.value.slice(0, newline) })
      rest = [{ ...child, value: child.value.slice(newline + 1) }, ...paragraph.children.slice(index + 1)]
      break
    }
    if (child.type === 'break') { rest = paragraph.children.slice(index + 1); break }
    title.push(child)
  }
  // Each part keeps its own lines, for the review marks of a repository file.
  const { start: from, end: to } = paragraph.position ?? {}
  const first = from?.offset === undefined ? 0 : body.indexOf('\n', from.offset) + 1
  const heading: Paragraph = {
    children: title.filter((child) => child.type !== 'text' || child.value.trim()), data: { hProperties: { dataAlertTitle: kind } }, type: 'paragraph',
    ...(from ? { position: { end: from, start: from } } : {}),
  }
  const content = rest.filter((child) => child.type !== 'text' || child.value)
  quote.data = { ...quote.data, hName: 'div', hProperties: { dataAlert: kind } }
  quote.children.splice(0, 1, heading, ...(content.length ? [{ ...paragraph, children: content, ...(from && to ? { position: { end: to, start: { column: 1, line: from.line + 1, offset: first } } } : {}) }] : []))
}

/** `[~]` starts a task that no longer applies: an unchecked box and its text struck through. */
function inapplicable(item: ListItem) {
  const first = item.children[0]
  const text = first?.type === 'paragraph' ? first.children[0] : undefined
  if (item.checked !== null && item.checked !== undefined) return
  if (first?.type !== 'paragraph' || text?.type !== 'text' || !INAPPLICABLE_TASK.test(text.value)) return
  text.value = text.value.replace(INAPPLICABLE_TASK, '')
  item.checked = false
  item.data = { ...item.data, hProperties: { ...item.data?.hProperties, dataInapplicable: '' } }
  first.children = [{ type: 'delete', children: first.children.filter((child) => child.type !== 'text' || child.value) }]
}

/**
 * Replaces the phrasing child at `index` when GitLab shows it differently; returns how many children now stand
 * where it was, or 0 when it is left alone.
 */
function phrasing(children: Nodes[], index: number): number {
  const node = children[index]
  if (node.type === 'text') {
    const parts = inlineDiffs(node)
    if (parts[0] === node) return 0
    children.splice(index, 1, ...parts)
    return parts.length
  }
  // Math: $`a^2`$ inline, typeset as GitLab's page does.
  if (node.type === 'inlineCode') {
    const before = children[index - 1]
    const after = children[index + 1]
    if (before?.type !== 'text' || after?.type !== 'text' || !before.value.endsWith('$') || !after.value.startsWith('$')) return 0
    before.value = before.value.slice(0, -1)
    after.value = after.value.slice(1)
    node.data = { ...node.data, hProperties: { ...node.data?.hProperties, dataMath: 'inline' } }
    return 1
  }
  const video = node.type === 'image' && renderedFileKind(pathOf(node.url)) === 'video'
  if (node.type === 'image' && (video || AUDIO.test(pathOf(node.url)))) {
    const label = node.title || node.alt || node.url
    const link: Link = { type: 'link', url: node.url, title: node.title, children: [{ type: 'text', value: label }] }
    // The link is what a video that cannot be played here shows, as in an HTML `<video>`.
    children.splice(index, 1, video ? { type: 'gitLabVideo', children: [link], data: { hName: 'video', hProperties: { src: node.url, title: label } } } : link)
    // Its attributes, such as `{width=100}`, go with it.
    const after = children[index + 1]
    if (after?.type === 'text') after.value = after.value.replace(IMAGE_ATTRIBUTES, '')
    return 1
  }
  // In `<foo\+@bar.example.com>` the escape keeps the brackets from making a link; GFM still finds the address
  // in the text (a link it finds has no position), GitLab leaves it as text.
  if (node.type === 'link' && node.url.startsWith('mailto:') && !node.position) {
    const before = children[index - 1]
    const after = children[index + 1]
    if (before?.type !== 'text' || after?.type !== 'text' || !before.value.endsWith('<') || !after.value.startsWith('>')) return 0
    children.splice(index, 1, { type: 'text', value: toString(node) })
    return 1
  }
  return 0
}

const IMAGE_ATTRIBUTES = /^\{[^{}\n]*\}/u
const pathOf = (url: string) => url.replace(/[?#].*$/u, '')

function inlineDiffs(node: Text): Nodes[] {
  const parts: Nodes[] = []
  let at = 0
  for (const match of node.value.matchAll(INLINE_DIFF)) {
    if (match.index > at) parts.push({ type: 'text', value: node.value.slice(at, match.index) })
    const added = match[1] ?? match[2]
    const value = added ?? match[3] ?? match[4]
    parts.push({ type: 'inlineDiff', data: { hName: 'span', hProperties: { className: ['idiff', added === undefined ? 'deletion' : 'addition'] } }, children: [{ type: 'text', value }] } as unknown as Nodes)
    at = match.index + match[0].length
  }
  if (!parts.length) return [node]
  if (at < node.value.length) parts.push({ type: 'text', value: node.value.slice(at) })
  return parts
}

/**
 * True when `body` uses GitLab-only Markdown that the rich editor would show as plain text: front matter, a table
 * of contents, an inapplicable task, an alert, a quote between `>>>` lines, an inline diff, inline math or image attributes.
 */
export function hasGitLabOnlySyntax(body: string): boolean {
  if (FRONT_MATTER.test(body)) return true
  const tree = parser.parse(body)
  let found = false
  const visit = (node: Nodes | RootContent) => {
    if (found) return
    if (node.type === 'paragraph' && TABLE_OF_CONTENTS.test(sourceOf(node, body))) found = true
    else if (node.type === 'listItem' && (node.checked === null || node.checked === undefined) && node.children[0]?.type === 'paragraph' && node.children[0].children[0]?.type === 'text' && INAPPLICABLE_TASK.test(node.children[0].children[0].value)) found = true
    else if (node.type === 'gitLabMath') found = true
    else if (node.type === 'blockquote' && (alertStart(node) || quoteFence(node, body))) found = true
    else if (node.type === 'text' && new RegExp(INLINE_DIFF.source, 'u').test(node.value)) found = true
    else if (node.type === 'inlineCode' && body[(node.position?.start.offset ?? 0) - 1] === '$' && body[node.position?.end.offset ?? -1] === '$') found = true
    else if (node.type === 'image' && body[node.position?.end.offset ?? -1] === '{') found = true
    if ('children' in node) (node.children as Nodes[]).forEach(visit)
  }
  visit(tree)
  return found
}

/**
 * The blocks of `body` as CommonMark and GFM read it, such as `p ul(li(p) li(p))`: headings with their level,
 * ordered lists with their first number. Link definitions and raw HTML leave nothing to compare.
 */
export function markdownBlocks(body: string): string {
  const shape = (nodes: RootContent[]): string => nodes.flatMap((node) => {
    switch (node.type) {
      case 'paragraph': return ['p']
      case 'heading': return [`h${node.depth}`]
      case 'code': return ['pre']
      case 'thematicBreak': return ['hr']
      case 'table': return ['table']
      case 'blockquote': return [`blockquote(${shape(node.children)})`]
      case 'list': return [`${node.ordered ? `ol${node.start ?? 1}` : 'ul'}(${shape(node.children)})`]
      case 'listItem': return [`li(${shape(node.children)})`]
      case 'definition': case 'html': return []
      default: return [node.type]
    }
  }).join(' ')
  return shape(parser.parse(body).children)
}
