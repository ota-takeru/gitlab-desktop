import { Editor } from '@tiptap/core'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { MockMarkdown } from '../../components/mock/MockMarkdown'
import type { DecorationSet } from '@tiptap/pm/view'

import { canEditAsRichText, createRichMarkdownExtensions, getEditorMarkdown, softLineBreaksKey } from '../richMarkdown'
import { visualTree } from '../../test/visualTree'

vi.mock('mermaid', () => ({ default: { initialize: vi.fn(), render: vi.fn() } }))

let editor: Editor | null = null
afterEach(() => { editor?.destroy(); editor = null })

function open(body: string): Editor {
  editor = new Editor({ content: body, contentType: 'markdown', element: document.createElement('div'), extensions: createRichMarkdownExtensions() })
  return editor
}

/** Puts the caret just after the `nth` (from 1) occurrence of `text`. */
function caretAfter(text: string, nth = 1) {
  let seen = 0
  let at = -1
  editor!.state.doc.descendants((node, pos) => {
    if (at >= 0 || !node.isText) return
    for (let index = node.text!.indexOf(text); index >= 0; index = node.text!.indexOf(text, index + 1)) {
      if (++seen === nth) { at = pos + index + text.length; return }
    }
  })
  if (at < 0) throw new Error(`${text} is not in the editor`)
  editor!.commands.setTextSelection(at)
}

function press(key: string, init: KeyboardEventInit = {}) {
  editor!.view.dom.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init }))
}

/** What the rich editor shows, in the terms GitLab's rendering is compared in. */
function shown(): string {
  return visualTree(editor!.view.dom, { unwrapItemParagraphs: true, dropTrailingEmptyParagraph: true, preWrap: true })
}

/** What the posted comment will show: the Markdown the editor writes, rendered. */
function posted(): string {
  const root = document.createElement('div')
  root.innerHTML = renderToStaticMarkup(<MockMarkdown body={getEditorMarkdown(editor!)} />)
  return visualTree(root, { unwrapItemParagraphs: true })
}

/** The editor never shows a line break, paragraph or list the posted comment does not have, or the reverse. */
function expectShownAsPosted() {
  expect(shown()).toBe(posted())
}

describe('newlines in the rich editor, against what the posted comment shows', () => {
  it('shows a single newline as a space, as GitLab does, and writes it back unchanged', () => {
    open('foo\nbar')
    expect(shown()).toBe('p("foo bar")')
    expect(getEditorMarkdown(editor!)).toBe('foo\nbar')
    expectShownAsPosted()
  })

  it('keeps the single newline when text is typed after it', () => {
    open('foo\nbar')
    caretAfter('bar')
    editor!.commands.insertContent('!')
    expect(getEditorMarkdown(editor!)).toBe('foo\nbar!')
    expectShownAsPosted()
  })

  it('starts a new paragraph on Enter', () => {
    open('foo bar')
    caretAfter('foo')
    press('Enter')
    expect(getEditorMarkdown(editor!)).toBe('foo\n\n bar')
    expectShownAsPosted()
  })

  it('splits at a single newline into two paragraphs on Enter there', () => {
    open('foo\nbar')
    caretAfter('foo')
    press('Enter')
    expectShownAsPosted()
  })

  it('writes a line break that GitLab shows on Shift+Enter', () => {
    open('foo bar')
    caretAfter('foo')
    press('Enter', { shiftKey: true })
    expect(shown()).toBe('p("foo" br "bar")')
    expectShownAsPosted()
  })

  it('turns a single newline into the line break on Shift+Enter next to it, rather than adding a paragraph', () => {
    for (const [body, after] of [['foo\nbar', 'foo'], ['foo \n  bar', 'foo'], ['foo\nbar', '\n']] as const) {
      open(body)
      caretAfter(after)
      press('Enter', { shiftKey: true })
      expect(shown()).toBe('p("foo" br "bar")')
      expectShownAsPosted()
      editor!.destroy()
    }
    editor = null
  })

  it('shows line breaks in a row, at the start or at the end of a paragraph as the posted comment does', () => {
    open('foo bar')
    caretAfter('foo')
    press('Enter', { shiftKey: true })
    press('Enter', { shiftKey: true })
    expect(shown()).toBe('p("foo" br br "bar")')
    expectShownAsPosted()
    editor!.commands.setTextSelection(1)
    press('Enter', { shiftKey: true })
    expect(shown()).toBe('p(br "foo" br br "bar")')
    expectShownAsPosted()
    // The empty line holds the caret; the posted comment has nothing there.
    editor!.commands.setTextSelection(editor!.state.doc.content.size - 1)
    press('Enter', { shiftKey: true })
    expect(getEditorMarkdown(editor!)).not.toMatch(/\\$/u)
    expect(posted()).toBe('p(br "foo" br br "bar")')
  })

  it('keeps one paragraph when a line break replaces the text after a single newline', () => {
    open('foo\nbar')
    caretAfter('foo\n')
    editor!.commands.setTextSelection({ from: editor!.state.selection.from, to: editor!.state.selection.from + 3 })
    press('Enter', { shiftKey: true })
    editor!.commands.insertContent('x')
    expectShownAsPosted()
  })

  it('keeps one paragraph when only spaces stand between line breaks', () => {
    open('a')
    caretAfter('a')
    press('Enter', { shiftKey: true })
    editor!.commands.insertContent(' ')
    press('Enter', { shiftKey: true })
    editor!.commands.insertContent('b')
    expectShownAsPosted()
    editor!.commands.setTextSelection(1)
    editor!.commands.insertContent(' ')
    editor!.commands.setTextSelection(2)
    press('Enter', { shiftKey: true })
    expectShownAsPosted()
  })

  it('adds no line break to a heading, which GitLab keeps on one line', () => {
    open('# foo bar')
    caretAfter('foo')
    press('Enter', { shiftKey: true })
    expect(getEditorMarkdown(editor!)).toBe('# foo bar')
  })

  it('writes line breaks in a table cell as GitLab reads them there', () => {
    const body = '| a | b |\n| --- | --- |\n| one<br><br>two | <br>x |'
    expect(canEditAsRichText(body)).toBe(true)
    open(body)
    expect(getEditorMarkdown(editor!)).not.toContain('\\')
  })

  it('joins the lines when a selection across the single newline is deleted', () => {
    open('foo\nbar')
    caretAfter('fo')
    const from = editor!.state.selection.from
    editor!.commands.setTextSelection({ from, to: from + 3 })
    press('Delete')
    expect(getEditorMarkdown(editor!)).toBe('foar')
    expectShownAsPosted()
  })

  it('adds a list item on Enter and leaves the list on Enter in an empty item', () => {
    open('- one')
    caretAfter('one')
    press('Enter')
    editor!.commands.insertContent('two')
    expect(getEditorMarkdown(editor!)).toBe('- one\n- two')
    expectShownAsPosted()
    press('Enter')
    press('Enter')
    editor!.commands.insertContent('after')
    expect(shown()).toBe('ul(li("one") li("two")) p("after")')
    expectShownAsPosted()
  })

  it('keeps a single newline inside a list item as a space', () => {
    open('- one\n  more')
    expect(shown()).toBe('ul(li("one more"))')
    expectShownAsPosted()
  })

  it('shows pasted lines as the posted comment will', () => {
    open('start')
    caretAfter('start')
    // jsdom has no ClipboardEvent; ProseMirror reads only the clipboard data, which a pasted text does not need.
    editor!.view.pasteText('\nline1\nline2', new Event('paste') as ClipboardEvent)
    expectShownAsPosted()
  })

  it('keeps a format across a single newline as one format', () => {
    open('**foo\nbar** and [a\nlink](https://example.com)')
    expect(getEditorMarkdown(editor!)).toBe('**foo\nbar** and [a\nlink](https://example.com)')
    expectShownAsPosted()
  })

  it('folds the spaces that start a continued line, as GitLab does', () => {
    open('foo\n    bar\n  baz')
    expect(shown()).toBe('p("foo bar baz")')
    expectShownAsPosted()
  })

  it('shows a line break once two spaces are typed before the newline', () => {
    open('foo\nbar')
    caretAfter('foo')
    editor!.commands.insertContent('  ')
    expect(getEditorMarkdown(editor!)).toBe('foo  \nbar')
    expect(shown()).toBe('p("foo" br "bar")')
    expectShownAsPosted()
  })

  it('keeps a single newline after tabs a space, as only spaces make a line break', () => {
    open('foo\nbar')
    caretAfter('foo')
    editor!.commands.insertContent('\t\t')
    expect(getEditorMarkdown(editor!)).toBe('foo\t\t\nbar')
    expectShownAsPosted()
  })

  it('shows one space where a format ends just before a single newline', () => {
    open('**foo**\nbar')
    caretAfter('foo')
    editor!.commands.insertContent(' ')
    expectShownAsPosted()
  })

  it('still shows four spaces typed at the start of a paragraph, which make it a code block once posted', () => {
    open('foo')
    editor!.commands.setTextSelection(1)
    editor!.commands.insertContent('    ')
    expect(shown()).toBe('p("    foo")')
  })

  it('keeps the newline when the paragraph becomes a code block', () => {
    open('foo\nbar')
    caretAfter('foo')
    editor!.commands.toggleCodeBlock()
    expect(getEditorMarkdown(editor!)).toBe('```\nfoo\nbar\n```')
    expectShownAsPosted()
  })

  it('works out the folded spaces of the changed blocks only, to the same result as for the whole body', () => {
    open('one\ntwo\n\n- a\n  b\n\nthree  \nfour')
    caretAfter('two')
    editor!.commands.insertContent('\n  x')
    caretAfter('a')
    editor!.commands.insertContent('  ')
    caretAfter('thr')
    editor!.commands.setTextSelection({ from: editor!.state.selection.from, to: editor!.state.selection.from + 8 })
    press('Delete')
    const ranges = (set: DecorationSet) => set.find().map(({ from, to }) => `${from}-${to}`).sort()
    expect(ranges(softLineBreaksKey.getState(editor!.state)!)).toEqual(ranges(softLineBreaksKey.get(editor!.state)!.spec.state!.init({}, editor!.state)))
    expectShownAsPosted()
  })

  it('keeps a single newline when text typed into the same paragraph is read back from the page', () => {
    open('foo\nbar baz')
    // Typing changes the page first; ProseMirror then reads the changed part back, newlines included.
    const walker = document.createTreeWalker(editor!.view.dom, NodeFilter.SHOW_TEXT)
    for (let node = walker.nextNode(); node; node = walker.nextNode()) if (node.textContent === 'foo') node.textContent = 'foo!'
    ;(editor!.view as unknown as { domObserver: { flush: () => void } }).domObserver.flush()
    expect(getEditorMarkdown(editor!)).toBe('foo!\nbar baz')
    expectShownAsPosted()
  })

  it('types and deletes spaces next to a single newline itself, so the browser does not rewrite the folded space', () => {
    open('foo\nbar')
    caretAfter('foo')
    const input = (inputType: string, data?: string) => {
      const event = new InputEvent('beforeinput', { bubbles: true, cancelable: true, data, inputType })
      editor!.view.dom.dispatchEvent(event)
      return event.defaultPrevented
    }
    expect(input('insertText', ' ')).toBe(true)
    expect(input('deleteContentBackward')).toBe(true)
    expect(getEditorMarkdown(editor!)).toBe('foo\nbar')
    expect(input('insertText', ' ')).toBe(true)
    expect(input('insertText', ' ')).toBe(true)
    expect(getEditorMarkdown(editor!)).toBe('foo  \nbar')
    expectShownAsPosted()
    // Now a line break, nothing is folded there, and the browser deletes as usual.
    expect(input('deleteContentBackward')).toBe(false)
    // Typed next to folded space, text still goes through the input rules.
    open('foo\nbar')
    caretAfter('foo')
    for (const key of ' *x*') input('insertText', key)
    expect(getEditorMarkdown(editor!)).toBe('foo *x*\nbar')
    expect(shown()).toBe('p("foo " em"x" " bar")')
    // Away from folded space, the browser types as usual.
    caretAfter('ba')
    expect(input('insertText', 'x')).toBe(false)
  })

  it('keeps newlines in a code block as line breaks', () => {
    open('```\na\nb\n```')
    expect(shown()).toBe('pre(code("a\\nb"))')
    expectShownAsPosted()
  })
})
