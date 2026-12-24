/** What pasted text is read as in the rich editor: Markdown, or what the page or editor it was copied from made of it. */
import type { Nodes } from 'mdast'
import { toString } from 'mdast-util-to-string'

import { hasGitLabOnlySyntax } from './markdownGitLab'
import { markdownParser } from './markdownParser'

const contains = (node: Nodes, test: (node: Nodes) => boolean): boolean =>
  test(node) || ('children' in node && (node.children as Nodes[]).some((child) => contains(child, test)))

/** Elements that only divide text into lines or colour it, as a page or an editor copies text without formatting. */
const UNFORMATTED: ReadonlySet<string> = new Set(['html', 'head', 'meta', 'title', 'style', 'body', 'div', 'p', 'span', 'font', 'br'])

/** Text copied in the rich editor itself (`data-pm-slice`) counts as formatted, as it already is what the editor shows. */
const isFormatted = (html: string) => [...new DOMParser().parseFromString(html, 'text/html').getElementsByTagName('*')]
  .some((element) => !UNFORMATTED.has(element.localName) || element.hasAttribute('data-pm-slice'))

/** Whether `text` has Markdown to convert. Plain URLs, tags and indented lines do not count, as other text has them too. */
function hasMarkdown(text: string): boolean {
  return contains(markdownParser.parse(text), (node) => {
    const source = text.slice(node.position?.start.offset, node.position?.end.offset)
    switch (node.type) {
      case 'root': case 'paragraph': case 'text': case 'break': case 'html': return false
      case 'link': return source !== toString(node)
      case 'code': return source.startsWith('```') || source.startsWith('~~~')
      default: return true
    }
  })
}

/**
 * Whether the plain text of a paste is read as Markdown. Formatted text from a page keeps its formatting, and code from
 * VS Code becomes a code block. VS Code and web pages also add HTML to text without any formatting; that HTML would show
 * `# 見出し` as it is written, or all of a Markdown file as code.
 */
export function pastesAsMarkdown(data: DataTransfer): boolean {
  const html = data.getData('text/html')
  const editorData = data.getData('vscode-editor-data')
  const language = editorData ? (JSON.parse(editorData) as { mode?: string }).mode : undefined
  if (!html || language === 'markdown') return true
  // Text without Markdown keeps the lines its HTML has; Markdown would join them.
  return (!language || language === 'plaintext') && !isFormatted(html) && hasMarkdown(data.getData('text/plain'))
}

/** Whether `markdown` has syntax the rich editor has nothing for, so that it would be lost: tags, footnotes and GitLab's own. */
export function hasSourceOnlySyntax(markdown: string): boolean {
  return hasGitLabOnlySyntax(markdown)
    || contains(markdownParser.parse(markdown), ({ type }) => type === 'html' || type === 'footnoteReference' || type === 'footnoteDefinition')
}
