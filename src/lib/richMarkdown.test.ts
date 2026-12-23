import { Editor } from '@tiptap/core'
import { afterEach, describe, expect, it } from 'vitest'

import type { MarkdownFormat } from './markdownFormat'
import { applyRichFormat, createRichMarkdownExtensions, getEditorMarkdown, pasteMarkdown } from './richMarkdown'

let editor: Editor | null = null
afterEach(() => { editor?.destroy(); editor = null })

/** Applies `format` to `body` with the selection between the text offsets `from` and `to` of its only paragraph. */
function format(body: string, from: number, to: number, toolbarFormat: MarkdownFormat): string {
  editor = new Editor({ content: body, contentType: 'markdown', element: document.createElement('div'), extensions: createRichMarkdownExtensions() })
  editor.commands.setTextSelection({ from: from + 1, to: to + 1 })
  applyRichFormat(editor, toolbarFormat)
  return getEditorMarkdown(editor)
}

describe('applyRichFormat', () => {
  // Lines written with single newlines share one paragraph in the rich editor.
  const lines = 'line1\nline2\nline3'

  it('changes only the line with the caret, not the other lines of its paragraph', () => {
    expect(format(lines, 8, 8, 'heading')).toBe('line1\n\n### line2\n\nline3')
    expect(format(lines, 8, 8, 'bulletList')).toBe('line1\n\n- line2\n\nline3')
  })

  it('gives each selected line its own heading or list item, and quotes the selected lines together', () => {
    expect(format(lines, 8, 14, 'numberedList')).toBe('line1\n\n1. line2\n2. line3')
    expect(format(lines, 8, 14, 'quote')).toBe('line1\n\n> line2\n> line3')
  })

  it('leaves inline formats to the selected text', () => {
    expect(format(lines, 7, 10, 'bold')).toBe('line1\nl**ine**2\nline3')
  })

  it('finds the lines after characters outside the Basic Multilingual Plane', () => {
    // 😀 is two positions in ProseMirror; `b` ends at offset 5.
    expect(format('😀a\nb\nc', 5, 5, 'heading')).toBe('😀a\n\n### b\n\nc')
  })

  it('leaves out the next line when the selection ends just after a newline', () => {
    expect(format(lines, 0, 6, 'heading')).toBe('### line1\n\nline2\nline3')
  })

  it('makes selected lines of one paragraph a code block that keeps their newlines', () => {
    expect(format(lines, 6, 17, 'code')).toBe('line1\n\n```\nline2\nline3\n```')
  })

  it('changes the list type of the selected items only', () => {
    // `- a\n- b\n- c`: the text of `b` starts at offset 7 in ProseMirror positions minus one.
    editor = new Editor({ content: '- a\n- b\n- c', contentType: 'markdown', element: document.createElement('div'), extensions: createRichMarkdownExtensions() })
    let at = 0
    editor.state.doc.descendants((node, pos) => { if (node.isText && node.text === 'b') at = pos })
    editor.commands.setTextSelection(at)
    applyRichFormat(editor, 'numberedList')
    expect(getEditorMarkdown(editor)).toBe('- a\n\n1. b\n\n- c')
  })
})

describe('Chinese, Japanese and Korean text', () => {
  const open = (body: string) => {
    editor = new Editor({ content: body, contentType: 'markdown', element: document.createElement('div'), extensions: createRichMarkdownExtensions() })
    return editor
  }
  const type = (text: string) => {
    for (const character of text) {
      const { state, view } = editor!
      const { from, to } = state.selection
      const typed = () => state.tr.insertText(character, from, to)
      if (!view.someProp('handleTextInput', (handle) => handle(view, from, to, character, typed))) view.dispatch(typed())
    }
  }

  it.each(['**結論。**理由', '**「重要」**です', 'これは*（注）*です', '~~「旧」~~です', '- **項目：**説明', '[**「資料」**](https://example.com)を見る'])('keeps the format of %s when text is added', (body) => {
    open(body)
    let end = 0
    editor!.state.doc.descendants((node, pos) => { if (node.isText) end = pos + node.nodeSize })
    editor!.commands.insertContentAt(end, 'z')
    expect(getEditorMarkdown(editor!)).toBe(`${body}z`)
  })

  it('formats text typed in Markdown right after it, and leaves a product of numbers', () => {
    open('')
    type('これは**重要**です。*斜体*と~~取消~~、2*3*4')
    expect(getEditorMarkdown(editor!)).toBe('これは**重要**です。*斜体*と~~取消~~、2\\*3\\*4')
  })
})

describe('pasteMarkdown', () => {
  const paste = (body: string, from: number, to: number, text: string) => {
    editor = new Editor({ content: body, contentType: 'markdown', element: document.createElement('div'), extensions: createRichMarkdownExtensions() })
    editor.commands.setTextSelection({ from: from + 1, to: to + 1 })
    pasteMarkdown(editor, text)
    return getEditorMarkdown(editor)
  }

  it('puts text into the line, with the spaces around it', () => {
    expect(paste('abcdef', 3, 3, 'XYZ')).toBe('abcXYZdef')
    expect(paste('abcdef', 3, 3, ' XYZ \n')).toBe('abc XYZ def')
    expect(paste('ab', 1, 1, ' ')).toBe('a b')
    expect(paste('abc def ghi', 4, 7, '**XYZ**')).toBe('abc **XYZ** ghi')
    expect(paste('abcdef', 3, 3, 'X\nY')).toBe('abcX\nYdef')
  })

  it('takes the format of the text around it', () => {
    expect(paste('**abcdef**', 3, 3, 'XYZ')).toBe('**abcXYZdef**')
    expect(paste('`abcdef`', 3, 3, '**x**')).toBe('`abc**x**def`')
  })

  it('joins the first and last paragraph to the line and keeps the blocks between them', () => {
    expect(paste('abcdef', 3, 3, 'X\n\n- item\n\nY')).toBe('abcX\n\n- item\n\nYdef')
  })

  it('reads blocks pasted on an empty line', () => {
    expect(paste('', 0, 0, '# 見出し\n- 項目')).toBe('# 見出し\n\n- 項目')
  })
})
