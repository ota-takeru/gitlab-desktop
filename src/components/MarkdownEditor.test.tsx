import { EditorSession } from './editorSelection'
import { editorMode } from '../app/preferences/editor'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { Editor } from '@tiptap/core'
import { Activity, useState } from 'react'
import { describe, expect, it, vi } from 'vitest'

import { MarkdownEditor, type MarkdownEditorHandle } from './MarkdownEditor'

function richEditor(label: string): Editor {
  const dom = screen.getByRole('textbox', { name: label }) as HTMLElement & { editor?: Editor }
  if (!dom.editor) throw new Error('rich editor is not mounted')
  return dom.editor
}

describe('MarkdownEditor', () => {
  it('reports typed rich text as Markdown and follows outside changes', async () => {
    localStorage.setItem(editorMode.key, 'rich')
    const onChange = vi.fn()
    const view = render(<MarkdownEditor label="本文" onChange={onChange} value="" />)

    act(() => { richEditor('本文').chain().insertContent('確認').toggleBold().insertContent('太字').run() })
    expect(onChange).toHaveBeenLastCalledWith('確認**太字**')

    view.rerender(<MarkdownEditor label="本文" onChange={onChange} value="" />)
    await waitFor(() => expect(richEditor('本文').getText()).toBe(''))
    const calls = onChange.mock.calls.length

    view.rerender(<MarkdownEditor label="本文" onChange={onChange} value="> 復元した本文" />)
    await waitFor(() => expect(within(screen.getByRole('textbox', { name: '本文' })).getByText('復元した本文').closest('blockquote')).not.toBeNull())
    expect(onChange).toHaveBeenCalledTimes(calls)
  })

  it('opens bodies the rich editor would change as Markdown and keeps them unchanged', () => {
    localStorage.setItem(editorMode.key, 'rich')
    const onChange = vi.fn()
    render(<MarkdownEditor label="本文" onChange={onChange} value="<details><summary>詳細</summary>中身</details>" />)

    expect(screen.getByRole('textbox', { name: '本文' })).toHaveValue('<details><summary>詳細</summary>中身</details>')
    expect(screen.getByText(/リッチ表示で保持できない記法/u)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'リッチ' }))
    expect(screen.getByRole('textbox', { name: '本文' })).toHaveValue('<details><summary>詳細</summary>中身</details>')
    expect(onChange).not.toHaveBeenCalled()
  })

  it('remembers the chosen input mode', () => {
    localStorage.setItem(editorMode.key, 'rich')
    const view = render(<MarkdownEditor label="本文" onChange={() => undefined} value="**太字**" />)

    fireEvent.click(screen.getByRole('button', { name: 'Markdown' }))
    expect(screen.getByRole('textbox', { name: '本文' })).toHaveValue('**太字**')
    expect(localStorage.getItem(editorMode.key)).toBe('source')

    view.unmount()
    render(<MarkdownEditor label="本文" onChange={() => undefined} value="**太字**" />)
    expect(screen.getByRole('textbox', { name: '本文' })).toHaveValue('**太字**')
  })

  it('lets the caller handle keys and replaces a mention at the caret in rich mode', () => {
    localStorage.setItem(editorMode.key, 'rich')
    const onKeyDown = vi.fn((event: { ctrlKey: boolean; key: string }) => event.ctrlKey && event.key === 'Enter')
    const onMentionQueryChange = vi.fn()
    let handle: MarkdownEditorHandle | null = null
    function Harness() {
      const [value, setValue] = useState('hello @al tail')
      return <MarkdownEditor label="本文" onChange={setValue} onKeyDown={onKeyDown} onMentionQueryChange={onMentionQueryChange} ref={(current) => { handle = current }} value={value} />
    }
    render(<Harness />)

    const editor = richEditor('本文')
    act(() => { editor.commands.setTextSelection(10) })
    expect(onMentionQueryChange).toHaveBeenLastCalledWith('al')

    act(() => { handle?.insertMention('@alice') })
    expect(editor.getMarkdown()).toBe('hello @alice tail')

    fireEvent.keyDown(editor.view.dom, { ctrlKey: true, key: 'Enter' })
    expect(onKeyDown).toHaveBeenLastCalledWith(expect.objectContaining({ ctrlKey: true, key: 'Enter' }))
  })

  it('moves Up from the line after a leading line break to the empty line above', () => {
    localStorage.setItem(editorMode.key, 'rich')
    render(<MarkdownEditor label="本文" onChange={() => undefined} value="" />)
    const editor = richEditor('本文')
    act(() => { editor.chain().setHardBreak().insertContent('abc').setTextSelection(2).run() })

    fireEvent.keyDown(editor.view.dom, { key: 'ArrowUp' })
    expect(editor.state.selection.from).toBe(1)

    act(() => { editor.commands.setTextSelection(4) })
    fireEvent.keyDown(editor.view.dom, { key: 'ArrowUp' })
    // Further along the line the browser moves the caret as usual.
    expect(editor.state.selection.from).toBe(4)

    act(() => { editor.commands.setTextSelection(2) })
    fireEvent.keyDown(editor.view.dom, { key: 'ArrowUp', shiftKey: true })
    expect(editor.state.selection).toMatchObject({ anchor: 2, head: 1 })
  })

  it('keeps the selection of a rich editor created again when a hidden screen shows', async () => {
    localStorage.setItem(editorMode.key, 'rich')
    const screenWith = (mode: 'hidden' | 'visible') => <Activity mode={mode}><MarkdownEditor requestFocus label="本文" onChange={() => undefined} value="abcdefghij" /></Activity>
    const view = render(screenWith('visible'))
    const first = richEditor('本文')
    await waitFor(() => expect(first.state.selection.head).toBe(11))
    act(() => { first.commands.setTextSelection(4) })

    view.rerender(screenWith('hidden'))
    await waitFor(() => expect(first.isDestroyed).toBe(true))
    view.rerender(screenWith('visible'))
    await waitFor(() => expect(richEditor('本文')).not.toBe(first))
    await act(() => new Promise((resolve) => { setTimeout(resolve, 20) }))
    expect(richEditor('本文').state.selection.head).toBe(4)
  })

  it('leaves the editor options alone while typing, and a rich editor created again keeps the text typed since', async () => {
    localStorage.setItem(editorMode.key, 'rich')
    function Controlled({ mode }: { mode: 'hidden' | 'visible' }) {
      const [value, setValue] = useState('最初')
      return <Activity mode={mode}><MarkdownEditor label="本文" onChange={setValue} value={value} /></Activity>
    }
    const view = render(<Controlled mode="visible" />)
    const first = richEditor('本文')
    // Applying options redraws the editor and ends an IME conversion in progress.
    const setOptions = vi.spyOn(first, 'setOptions')
    act(() => { first.commands.insertContentAt(first.state.doc.content.size - 1, 'の続き') })
    act(() => { first.commands.insertContentAt(first.state.doc.content.size - 1, '、さらに') })
    expect(setOptions).not.toHaveBeenCalled()

    view.rerender(<Controlled mode="hidden" />)
    await waitFor(() => expect(first.isDestroyed).toBe(true))
    view.rerender(<Controlled mode="visible" />)
    await waitFor(() => expect(richEditor('本文')).not.toBe(first))
    expect(richEditor('本文').getText()).toBe('最初の続き、さらに')
    // Taking the text back is not an edit Ctrl+Z undoes.
    act(() => { richEditor('本文').commands.undo() })
    expect(richEditor('本文').getText()).toBe('最初の続き、さらに')
  })

  it('shows the formats at the caret on the toolbar in rich mode only', () => {
    localStorage.setItem(editorMode.key, 'rich')
    render(<MarkdownEditor label="本文" onChange={() => undefined} value={'普通**太字**\n\n- 項目'} />)
    const pressed = () => within(screen.getByRole('toolbar')).queryAllByRole('button', { pressed: true }).map((button) => button.getAttribute('aria-label'))
    const editor = richEditor('本文')
    act(() => { editor.commands.setTextSelection(2) })
    expect(pressed()).toEqual([])
    act(() => { editor.commands.setTextSelection(5) })
    expect(pressed()).toEqual(['太字を挿入'])
    act(() => { editor.commands.toggleBold() })
    expect(pressed()).toEqual([])
    act(() => { editor.commands.setTextSelection(editor.state.doc.content.size - 5) })
    expect(pressed()).toEqual(['箇条書きを挿入'])

    fireEvent.click(screen.getByRole('button', { name: 'Markdown' }))
    expect(screen.getByRole('button', { name: '太字を挿入' })).not.toHaveAttribute('aria-pressed')
  })

  it('reads pasted plain text as Markdown in rich mode', () => {
    localStorage.setItem(editorMode.key, 'rich')
    const onChange = vi.fn()
    render(<MarkdownEditor label="本文" onChange={onChange} value="" />)
    const clipboardData = { getData: (type: string) => (type === 'text/plain' ? '# 見出し\n- 項目' : ''), items: [] }
    fireEvent.paste(screen.getByRole('textbox', { name: '本文' }), { clipboardData })

    expect(onChange).toHaveBeenLastCalledWith('# 見出し\n\n- 項目')
  })

  describe('pasting copied Markdown in rich mode', () => {
    const markdown = '# 見出し\n\n- 項目\n\n**太字**です'
    /** Lines as VS Code and code views copy them: coloured, without any formatting. */
    const coloured = (text: string) => `<meta charset='utf-8'><div style="font-family: Consolas; white-space: pre;">${text.split('\n').map((line) => `<div><span style="color: blue; font-weight: bold;">${line}</span></div>`).join('')}</div>`
    const paste = (data: Record<string, string>, value = '') => {
      localStorage.setItem(editorMode.key, 'rich')
      const onChange = vi.fn()
      function Buffer() {
        const [body, setBody] = useState(value)
        return <MarkdownEditor label="本文" onChange={(next) => { onChange(next); setBody(next) }} value={body} />
      }
      render(<Buffer />)
      act(() => { richEditor('本文').commands.focus('end') })
      fireEvent.paste(screen.getByRole('textbox', { name: '本文' }), { clipboardData: { getData: (type: string) => data[type] ?? '', items: [] } })
      return onChange
    }

    it.each([
      ['a Markdown file in VS Code', { 'text/html': coloured(markdown), 'vscode-editor-data': '{"version":1,"mode":"markdown"}' }],
      ['a new file in VS Code', { 'text/html': coloured(markdown), 'vscode-editor-data': '{"version":1,"mode":"plaintext"}' }],
      ['a page that shows it as text', { 'text/html': '<p># 見出し</p><p>- 項目</p><p>**太字**です</p>' }],
    ])('reads it from %s', (_source, data) => {
      expect(paste({ 'text/plain': markdown, ...data })).toHaveBeenLastCalledWith(markdown)
    })

    it('keeps formatted text, code and lines without Markdown as they were copied', () => {
      expect(paste({ 'text/html': '<h2>見出し</h2><p># そのまま</p>', 'text/plain': '見出し\n\n# そのまま' })).toHaveBeenLastCalledWith('## 見出し\n\n\\# そのまま')
      cleanup()
      expect(paste({ 'text/html': coloured('# comment'), 'text/plain': '# comment', 'vscode-editor-data': '{"version":1,"mode":"python"}' })).toHaveBeenLastCalledWith('```python\n# comment\n```')
      cleanup()
      expect(paste({ 'text/html': '<div>一行目 https://x.jp/a</div><div>二行目</div>', 'text/plain': '一行目 https://x.jp/a\n二行目' })).toHaveBeenLastCalledWith('一行目 https://x.jp/a\n\n二行目')
      cleanup()
      expect(paste({ 'text/html': '<p data-pm-slice="1 1 []"># そのまま</p>', 'text/plain': '# そのまま' })).toHaveBeenLastCalledWith('\\# そのまま')
    })

    it('goes on in the Markdown input when rich text would lose a part of it', () => {
      const details = '<details><summary>詳細</summary>\n\n中身\n\n</details>'
      const onChange = paste({ 'text/plain': details.replaceAll('\n', '\r\n') }, '**前**の文')
      expect(onChange).toHaveBeenCalledExactlyOnceWith(`**前**の文${details}`)
      const input = screen.getByRole('textbox', { name: '本文' }) as HTMLTextAreaElement
      expect(input).toHaveValue(`**前**の文${details}`)
      expect(input).toHaveFocus()
      expect(input.selectionStart).toBe(input.value.length)
      expect(screen.getByText(/リッチ表示で保持できない記法/u)).toBeInTheDocument()
    })
  })

  it('applies a toolbar format once the IME has confirmed its text', () => {
    vi.useFakeTimers()
    try {
      localStorage.setItem(editorMode.key, 'source')
      const onChange = vi.fn()
      render(<MarkdownEditor label="本文" onChange={onChange} value="日本" />)
      const textarea = screen.getByRole('textbox', { name: '本文' }) as HTMLTextAreaElement
      textarea.setSelectionRange(0, 2)
      fireEvent.compositionStart(textarea)
      fireEvent.click(screen.getByRole('button', { name: '太字を挿入' }))
      expect(onChange).not.toHaveBeenCalled()

      fireEvent.compositionEnd(textarea)
      act(() => { vi.runAllTimers() })
      expect(onChange).toHaveBeenLastCalledWith('**日本**')
    } finally {
      vi.useRealTimers()
    }
  })

  it('keeps the place after a link and a selected range across a mode switch', async () => {
    localStorage.setItem(editorMode.key, 'source')
    const value = '[A](https://example.com/long/path)BCDEFGHIJ'
    render(<MarkdownEditor label="本文" onChange={() => undefined} value={value} />)
    const textarea = screen.getByRole('textbox', { name: '本文' }) as HTMLTextAreaElement
    textarea.setSelectionRange(value.indexOf('B'), value.indexOf('D'))

    fireEvent.click(screen.getByRole('button', { name: 'リッチ' }))
    // Shown text `ABCDEFGHIJ` starts at position 1: B to D is 2 to 4.
    await waitFor(() => expect(richEditor('本文').state.selection).toMatchObject({ from: 2, to: 4 }))

    fireEvent.click(screen.getByRole('button', { name: 'Markdown' }))
    const source = screen.getByRole('textbox', { name: '本文' }) as HTMLTextAreaElement
    expect([source.selectionStart, source.selectionEnd]).toEqual([value.indexOf('B'), value.indexOf('D')])
  })

  it('carries the caret across a mode switch and closes mention candidates', async () => {
    localStorage.setItem(editorMode.key, 'source')
    const onMentionQueryChange = vi.fn()
    render(<MarkdownEditor label="本文" onChange={() => undefined} onMentionQueryChange={onMentionQueryChange} value="abcdefghij" />)
    const textarea = screen.getByRole('textbox', { name: '本文' }) as HTMLTextAreaElement
    textarea.setSelectionRange(5, 5)

    fireEvent.click(screen.getByRole('button', { name: 'リッチ' }))
    expect(onMentionQueryChange).toHaveBeenLastCalledWith(null)
    await waitFor(() => expect(richEditor('本文').state.selection.head).toBe(6))

    act(() => { richEditor('本文').commands.setTextSelection(3) })
    fireEvent.click(screen.getByRole('button', { name: 'Markdown' }))
    const source = screen.getByRole('textbox', { name: '本文' }) as HTMLTextAreaElement
    expect(source).toHaveFocus()
    expect(source.selectionStart).toBe(2)
  })

  it('hands caret and focus to the editor mounted again with the same editor session', async () => {
    localStorage.setItem(editorMode.key, 'source')
    const editorSession = new EditorSession()
    const editorWith = (layout: string, requestFocus = false) => <MarkdownEditor requestFocus={requestFocus} key={layout} label="本文" onChange={() => undefined} editorSession={editorSession} value="abcdefghij" />
    const view = render(editorWith('split'))
    const first = screen.getByRole('textbox', { name: '本文' }) as HTMLTextAreaElement
    first.focus()
    first.setSelectionRange(3, 5)

    view.rerender(editorWith('unified'))
    const second = screen.getByRole('textbox', { name: '本文' }) as HTMLTextAreaElement
    expect(second).not.toBe(first)
    expect(second).toHaveFocus()
    expect([second.selectionStart, second.selectionEnd]).toEqual([3, 5])

    // Unfocused at unmount: the caret comes back, requestFocus does not take the focus to the end.
    act(() => { second.blur() })
    view.rerender(editorWith('split', true))
    const third = screen.getByRole('textbox', { name: '本文' }) as HTMLTextAreaElement
    expect(third).not.toHaveFocus()
    expect(third.selectionStart).toBe(3)

    localStorage.setItem(editorMode.key, 'rich')
    view.unmount()
    const richView = render(editorWith('split'))
    act(() => { richEditor('本文').chain().setTextSelection(4).focus().run() })
    await waitFor(() => expect(richEditor('本文').view.hasFocus()).toBe(true))
    richView.rerender(editorWith('unified'))
    await waitFor(() => expect(richEditor('本文').state.selection.head).toBe(4))
    await waitFor(() => expect(richEditor('本文').view.hasFocus()).toBe(true))
  })

  it('closes mention candidates when the focus leaves the input', () => {
    localStorage.setItem(editorMode.key, 'source')
    const onMentionQueryChange = vi.fn()
    render(<MarkdownEditor label="本文" onChange={() => undefined} onMentionQueryChange={onMentionQueryChange} value="hi @al" />)
    const textarea = screen.getByRole('textbox', { name: '本文' }) as HTMLTextAreaElement
    textarea.focus()
    textarea.setSelectionRange(6, 6)
    fireEvent.keyUp(textarea, { key: 'l' })
    expect(onMentionQueryChange).toHaveBeenLastCalledWith('al')

    fireEvent.blur(textarea)
    expect(onMentionQueryChange).toHaveBeenLastCalledWith(null)
  })

  it('offers mention candidates again when the rich editor is focused again with the caret in place', async () => {
    localStorage.setItem(editorMode.key, 'rich')
    const onMentionQueryChange = vi.fn()
    render(<MarkdownEditor label="本文" onChange={() => undefined} onMentionQueryChange={onMentionQueryChange} value="hi @al" />)
    act(() => { richEditor('本文').commands.focus('end') })
    await waitFor(() => expect(onMentionQueryChange).toHaveBeenLastCalledWith('al'))

    const textbox = screen.getByRole('textbox', { name: '本文' })
    fireEvent.blur(textbox)
    await waitFor(() => expect(onMentionQueryChange).toHaveBeenLastCalledWith(null))

    fireEvent.focus(textbox)
    await waitFor(() => expect(onMentionQueryChange).toHaveBeenLastCalledWith('al'))
  })

  it('marks mentions of known and unknown users in rich mode, but not in code', async () => {
    localStorage.setItem(editorMode.key, 'rich')
    const statuses = new Map([['ota', 'resolved'], ['nobody', 'unresolved']] as const)
    const view = render(<MarkdownEditor label="本文" mentionStatuses={statuses} onChange={() => undefined} value="@Ota と @nobody、`@ota` と @sato" />)
    const textbox = screen.getByRole('textbox', { name: '本文' })

    await waitFor(() => expect(textbox.querySelector('.mention-resolved')).toHaveTextContent('@Ota'))
    expect(textbox.querySelector('.mention-unresolved')).toHaveTextContent('@nobody')
    // Code and a mention still being looked up have no mark.
    expect(textbox.querySelectorAll('[data-mention-status]')).toHaveLength(2)

    view.rerender(<MarkdownEditor label="本文" mentionStatuses={new Map([...statuses, ['sato', 'resolved']])} onChange={() => undefined} value="@Ota と @nobody、`@ota` と @sato" />)
    await waitFor(() => expect(textbox.querySelectorAll('.mention-resolved')).toHaveLength(2))
  })

  it('underlines mentions of known and unknown users over the Markdown input', () => {
    localStorage.setItem(editorMode.key, 'source')
    const statuses = new Map([['ota', 'resolved'], ['nobody', 'unresolved']] as const)
    const view = render(<MarkdownEditor label="本文" mentionStatuses={statuses} onChange={() => undefined} value={'確認\n@ota と @nobody と @sato'} />)

    expect(view.container.querySelector('.mention-resolved')).toHaveTextContent('@ota')
    expect(view.container.querySelector('.mention-unresolved')).toHaveTextContent('@nobody')
    // The copy holds the same text, so its marks sit over the mentions in the input.
    expect(view.container.querySelector('.mention-resolved')?.parentElement?.textContent).toBe('確認\n@ota と @nobody と @sato')

    view.rerender(<MarkdownEditor label="本文" mentionStatuses={statuses} onChange={() => undefined} value="@sato" />)
    expect(view.container.querySelector('[data-mention-status]')).toBeNull()
  })

  it('hands a pasted image to the caller in rich mode', () => {
    localStorage.setItem(editorMode.key, 'rich')
    const file = new File(['image'], 'clipboard.png', { type: 'image/png' })
    const onPasteImage = vi.fn()
    render(<MarkdownEditor label="本文" onChange={() => undefined} onPasteImage={onPasteImage} value="" />)

    fireEvent.paste(screen.getByRole('textbox', { name: '本文' }), {
      clipboardData: { getData: () => '', items: [{ getAsFile: () => file, kind: 'file', type: 'image/png' }] },
    })
    expect(onPasteImage).toHaveBeenCalledWith(file)
  })

  it.each(['source', 'rich'] as const)('puts a picked emoji at the caret in %s mode', async (mode) => {
    localStorage.setItem(editorMode.key, mode)
    function Stateful() {
      const [value, setValue] = useState('確認')
      return <MarkdownEditor label="本文" onChange={setValue} value={value} />
    }
    render(<Stateful />)
    if (mode === 'source') {
      const source = screen.getByRole('textbox', { name: '本文' }) as HTMLTextAreaElement
      source.setSelectionRange(2, 2)
    } else {
      act(() => { richEditor('本文').commands.focus('end') })
    }

    fireEvent.click(screen.getByRole('button', { name: '絵文字を挿入' }))
    const picker = screen.getByRole('dialog', { name: '本文に付ける絵文字' })
    const search = within(picker).getByRole('combobox', { name: '絵文字を検索' })
    fireEvent.change(search, { target: { value: 'thumbsup' } })
    await within(picker).findByRole('grid', { name: '検索結果' })
    fireEvent.keyDown(search, { key: 'Enter' })

    await waitFor(() => expect(screen.queryByRole('dialog', { name: '本文に付ける絵文字' })).not.toBeInTheDocument())
    if (mode === 'source') expect(screen.getByRole('textbox', { name: '本文' })).toHaveValue('確認👍')
    else expect(richEditor('本文').getText()).toBe('確認👍')
  })

  it('asks for a link address next to the text and gives the focus back to the editor', async () => {
    localStorage.setItem(editorMode.key, 'rich')
    function Stateful() {
      const [value, setValue] = useState('資料を見る')
      return <MarkdownEditor label="本文" onChange={setValue} value={value} />
    }
    render(<Stateful />)
    act(() => { richEditor('本文').commands.setTextSelection({ from: 1, to: 3 }) })
    fireEvent.click(screen.getByRole('button', { name: 'リンクを挿入' }))
    const dialog = await screen.findByRole('dialog', { name: 'リンクを追加' })
    const address = within(dialog).getByRole('textbox', { name: 'リンク先のURL' })
    await waitFor(() => expect(address).toHaveFocus())
    expect(within(dialog).getByRole('button', { name: 'リンクを追加' })).toBeDisabled()

    fireEvent.change(address, { target: { value: 'javascript:alert(1)' } })
    fireEvent.submit(address.closest('form')!)
    expect(within(dialog).getByText('このURLはリンクにできません')).toBeInTheDocument()

    fireEvent.change(address, { target: { value: ' https://x.jp/a ' } })
    fireEvent.submit(address.closest('form')!)
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(richEditor('本文').getMarkdown()).toBe('[資料](https://x.jp/a)を見る')
    await waitFor(() => expect(screen.getByRole('textbox', { name: '本文' })).toHaveFocus())

    // On a link, the same button takes the link off without asking.
    fireEvent.click(screen.getByRole('button', { name: 'リンクを挿入' }))
    expect(richEditor('本文').getMarkdown()).toBe('資料を見る')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it.each(['rich', 'source'] as const)('offers mentions right after Japanese text, not in an address (%s)', (mode) => {
    localStorage.setItem(editorMode.key, mode)
    const onMentionQueryChange = vi.fn()
    render(<MarkdownEditor label="本文" onChange={() => undefined} onMentionQueryChange={onMentionQueryChange} value="お願いします@tana と a@tana" />)
    const caret = (at: number) => {
      if (mode === 'rich') act(() => { richEditor('本文').commands.setTextSelection(at + 1) })
      else {
        const source = screen.getByRole('textbox', { name: '本文' }) as HTMLTextAreaElement
        source.setSelectionRange(at, at)
        fireEvent.select(source)
      }
    }
    caret(11)
    expect(onMentionQueryChange).toHaveBeenLastCalledWith('tana')
    caret(20)
    expect(onMentionQueryChange).toHaveBeenLastCalledWith(null)
  })

  it('moves between the format buttons with the arrow keys, from one tab stop', async () => {
    render(<MarkdownEditor label="本文" onChange={() => undefined} value="" />)
    const buttons = within(screen.getByRole('toolbar', { name: 'Markdownの書式' })).getAllByRole('button')
    expect(buttons.filter((button) => button.tabIndex === 0)).toHaveLength(1)
    act(() => { buttons[0].focus() })
    fireEvent.keyDown(buttons[0], { key: 'ArrowRight' })
    await waitFor(() => expect(buttons[1]).toHaveFocus())
  })
})
