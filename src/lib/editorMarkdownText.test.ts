import { Editor, type JSONContent } from '@tiptap/core'
import type { Nodes } from 'mdast'
import { afterEach, describe, expect, it } from 'vitest'

import { asWritten, plainCharacters } from './editorMarkdownText'
import { markdownParser } from './markdownParser'
import { createRichMarkdownExtensions, getEditorMarkdown } from './richMarkdown'

let editor: Editor | null = null
afterEach(() => { editor?.destroy(); editor = null })

function open(body = '') {
  editor = new Editor({ content: body, contentType: 'markdown', element: document.createElement('div'), extensions: createRichMarkdownExtensions(), injectCSS: false })
  return editor
}

/** Types as the browser does: the input rules first, and Enter through the key handlers. */
function type(current: Editor, text: string) {
  for (const character of text) {
    const { state, view } = current
    const { from, to } = state.selection
    if (character === '\n') { view.someProp('handleKeyDown', (handle) => handle(view, new KeyboardEvent('keydown', { key: 'Enter' }))); continue }
    const typed = () => state.tr.insertText(character, from, to)
    if (!view.someProp('handleTextInput', (handle) => handle(view, from, to, character, typed))) view.dispatch(typed())
  }
}

describe('what is typed in the rich editor', () => {
  it.each([
    'README.md を見る', '~backend を付ける', 'snake_case_name', 'a < b', 'A & B', 'C:\\dir\\file', '@ota_ です',
    'https://x.jp/a_(b) を見る', '見て https://x.jp/a_b を', 'ota_k@example.com へ',
  ])('is saved as it is: %s', (text) => {
    const current = open()
    type(current, text)
    expect(getEditorMarkdown(current)).toBe(text)
  })

  it.each([
    ['1 * 2 * 3', '1 \\* 2 \\* 3'], ['<b>x', '\\<b>x'], ['[x](y)', '\\[x\\](y)'], ['&amp; です', '\\&amp; です'], ['_x_y', '\\_x\\_y'],
  ])('keeps an escape where the text would become Markdown: %s', (text, saved) => {
    const shown = (body: string) => shape(body)
    const current = open()
    current.commands.insertContent({ type: 'text', text })
    expect(shown(getEditorMarkdown(current))).toBe(shown(saved))
    expect(shape(getEditorMarkdown(current))).toBe(`<root><paragraph>${text}</paragraph></root>`)
  })

  it('leaves out empty paragraphs, which GitLab does not show', () => {
    const current = open()
    type(current, 'a\n\n\nb')
    expect(getEditorMarkdown(current)).toBe('a\n\nb')
  })

  it('makes a task of a list item typed as one, and leaves the items around it', () => {
    const current = open()
    type(current, '- [ ] 確認\n次')
    expect(getEditorMarkdown(current)).toBe('- [ ] 確認\n- [ ] 次')

    current.commands.setContent('- a\n- b\n- c', { contentType: 'markdown' })
    let start = 0
    current.state.doc.descendants((node, pos) => { if (node.isText && node.text === 'b') start = pos })
    current.commands.setTextSelection(start)
    type(current, '[x] ')
    expect(getEditorMarkdown(current)).toBe('- a\n\n- [x] b\n\n- c')
    // The caret stays before the item's text.
    type(current, 'z')
    expect(getEditorMarkdown(current)).toBe('- a\n\n- [x] zb\n\n- c')
  })

  it('keeps the link of a URL that has text right after it', () => {
    const body = '<https://x.jp/a>を見る'
    expect(getEditorMarkdown(open(body))).toBe(body)
    expect(getEditorMarkdown(open('[資料](https://x.jp/a_b)'))).toBe('[資料](https://x.jp/a_b)')
  })
})

/** The formats and text of `body` as GitLab shows them. */
function shape(body: string): string {
  const flat = (node: Nodes): string => {
    if (node.type === 'text') return node.value
    if (node.type === 'link') return node.children.map(flat).join('')
    if ('children' in node) return `<${node.type}>${node.children.map(flat).join('')}</${node.type}>`
    return 'value' in node ? `{${node.type}:${node.value}}` : `{${node.type}}`
  }
  return flat(markdownParser.parse(body))
}

describe('text with few escapes', () => {
  it('shows the same as with every character escaped, for random text', () => {
    let seed = 20_261_223
    // mulberry32: the same texts in every run.
    const random = (below: number) => {
      seed = (seed + 0x6d2b79f5) | 0
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
      return ((t ^ (t >>> 14)) >>> 0) % below
    }
    const pieces = ['a', 'b1', ' ', '_', '__', '~', '~~', '\\', '&', '<', '>', ';', 'あ', '。', '（', '(', ')', '"', '#', '/', '!', '\n', '*', '`', '[', ']', 'amp;', '#38;', '-', '.', ',', '@ota', ' https://x.jp/', ' www.x.jp']
    const formats = [[], ['bold'], ['italic'], ['strike'], ['bold', 'italic']]
    const { markdown } = open()
    const different: unknown[] = []
    for (let count = 0; count < 600; count += 1) {
      const content: JSONContent[] = []
      let last = -1
      for (let index = 0; index <= random(3); index += 1) {
        // Text of one format is one node in the editor.
        const format = (last + 1 + random(formats.length - 1)) % formats.length
        last = format
        let text = index === 0 ? 'q' : ''
        for (let length = random(7); length >= 0; length -= 1) text += pieces[random(pieces.length)]
        content.push({ marks: formats[format].map((name) => ({ type: name })), text: text.replace(/\s*\n\s*/gu, '\n').trimEnd() || 'z', type: 'text' })
      }
      const doc = { content: [{ content, type: 'paragraph' }], type: 'doc' }
      const escaped = markdown!.serialize(doc)
      // A format Markdown cannot write there, such as `あ**。**い`, is lost either way.
      const text = shape(escaped).replace(/<\/?(?:root|paragraph|strong|emphasis|delete)>/gu, '')
      if (text !== content.map((node) => node.text).join('')) continue
      const written = plainCharacters(markdown!.serialize(asWritten(doc)))
      if (shape(written) !== shape(escaped)) different.push([content, escaped, written])
    }
    expect(different).toEqual([])
  })
})
