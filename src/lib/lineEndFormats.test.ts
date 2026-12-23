import { Editor } from '@tiptap/core'
import { afterEach, describe, expect, it } from 'vitest'

import { activeRichFormats, applyRichFormat, createRichMarkdownExtensions, getEditorMarkdown } from './richMarkdown'

let editor: Editor
afterEach(() => { editor.destroy() })

function open(body: string) {
  editor = new Editor({ content: body, contentType: 'markdown', element: document.createElement('div'), extensions: createRichMarkdownExtensions() })
  editor.commands.setTextSelection(1)
}

function press(key: string, init: KeyboardEventInit = {}) {
  editor.view.dom.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init }))
}

/** Types through the input rules, as text the browser inserts does. */
function type(text: string) {
  for (const character of text) {
    const { from, to } = editor.state.selection
    const typed = () => editor.state.tr.insertText(character, from, to)
    if (!editor.view.someProp('handleTextInput', (handle) => handle(editor.view, from, to, character, typed))) editor.view.dispatch(typed())
  }
}

/** Moves the caret to `position` and back, as the arrow keys or a click do. */
function leaveAndReturn(position = 1) {
  const { from } = editor.state.selection
  editor.commands.setTextSelection(position)
  editor.commands.setTextSelection(from)
}

const boldLine = () => { open(''); editor.commands.toggleBold(); type('abc') }

describe('formats at the end of a line', () => {
  it.each([[{}, '\n\n'], [{ shiftKey: true }, '  \n']] as const)('go on to the next line, wherever the caret has been (%o)', (keys, newline) => {
    boldLine()
    press('Enter', keys)
    leaveAndReturn(2)
    expect(activeRichFormats(editor)).toEqual(['bold'])
    type('def')
    expect(getEditorMarkdown(editor)).toBe(`**abc**${newline}**def**`)
  })

  it.each([[{}, '\n\n'], [{ shiftKey: true }, '  \n']] as const)('are dropped by Backspace on an empty line, which stays (%o)', (keys, newline) => {
    boldLine()
    press('Enter', keys)
    press('Backspace')
    leaveAndReturn(2)
    expect(activeRichFormats(editor)).toEqual([])
    type('def')
    expect(getEditorMarkdown(editor)).toBe(`**abc**${newline}def`)
  })

  it('leave the second Backspace to go back to the line before', () => {
    boldLine()
    press('Enter')
    press('Backspace')
    press('Backspace')
    expect(editor.state.doc.childCount).toBe(1)
    type('def')
    expect(getEditorMarkdown(editor)).toBe('**abcdef**')
  })

  it('stay off at the end of bold text after the caret moved', () => {
    boldLine()
    editor.commands.toggleBold()
    leaveAndReturn(2)
    type('def')
    expect(getEditorMarkdown(editor)).toBe('**abc**def')
  })

  it('go on when Enter leaves a list, and Backspace drops them before the bullet', () => {
    open('')
    applyRichFormat(editor, 'bulletList')
    editor.commands.toggleBold()
    type('abc')
    press('Enter')
    press('Enter')
    type('def')
    expect(getEditorMarkdown(editor)).toBe('- **abc**\n\n**def**')

    press('Enter')
    applyRichFormat(editor, 'bulletList')
    press('Backspace')
    expect(activeRichFormats(editor)).toEqual(['bulletList'])
    press('Backspace')
    expect(activeRichFormats(editor)).toEqual([])
  })

  it('go on when Enter moves an empty nested item out', () => {
    open('- x\n  - **abc**')
    let end = 0
    editor.state.doc.descendants((node, pos) => { if (node.text === 'abc') end = pos + 3 })
    editor.commands.setTextSelection(end)
    press('Enter')
    press('Enter')
    type('def')
    expect(getEditorMarkdown(editor)).toBe('- x\n  - **abc**\n- **def**')
  })

  it.each(['bulletList', 'numberedList', 'taskList', 'heading', 'quote'] as const)('stay when the empty line becomes a %s', (format) => {
    open('')
    editor.commands.toggleBold()
    applyRichFormat(editor, format)
    expect(activeRichFormats(editor)).toEqual(expect.arrayContaining(['bold', format]))
  })

  it('stay when typed Markdown makes the line a list item', () => {
    open('')
    editor.commands.toggleBold()
    type('- abc')
    expect(getEditorMarkdown(editor)).toBe('- **abc**')
  })

  it('come back with a line that is undone and redone', () => {
    boldLine()
    press('Enter')
    editor.commands.undo()
    editor.commands.redo()
    leaveAndReturn()
    type('def')
    expect(getEditorMarkdown(editor)).toMatch(/\*\*def\*\*$/u)
  })

  it('do not outlast the text of an editor that is cleared', () => {
    boldLine()
    press('Enter')
    editor.commands.setContent('', { contentType: 'markdown' })
    type('def')
    expect(getEditorMarkdown(editor)).toBe('def')
  })

  it('leave inline code and links on their line', () => {
    for (const [body, end] of [['`abc`', 4], ['[abc](https://example.com)', 4]] as const) {
      for (const keys of [{}, { shiftKey: true }]) {
        open(body)
        editor.commands.setTextSelection(end)
        press('Enter', keys)
        type('def')
        expect(getEditorMarkdown(editor)).toBe(`${body}${'shiftKey' in keys ? '  \n' : '\n\n'}def`)
        editor.destroy()
      }
    }
    open('')
  })
})
