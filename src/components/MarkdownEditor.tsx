import { scrollController } from '../ui/scrollController'
import { keepCaret, takeCaret, type EditorSession, type KeptCaret } from './editorSelection'
import { isComposing } from '../lib/eventTargets'
import { editorMode, type MarkdownEditorMode } from '../app/preferences/editor'
import { EditorTextArea } from '../ui/TextArea'
import { ToggleGroup, ToggleGroupItem } from '../ui/ToggleGroup'
import type { Editor, EditorOptions } from '@tiptap/core'
import type { Node as ProseMirrorNode } from '@tiptap/pm/model'
import { TextSelection } from '@tiptap/pm/state'
import type { EditorView } from '@tiptap/pm/view'
import { EditorContent, useEditor } from '@tiptap/react'
import { useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type FocusEvent as ReactFocusEvent, type ReactNode, type Ref } from 'react'

import type { MarkdownFormat } from '../lib/markdownFormat'
import { shownOffsetOfSource, sourceOffsetOfShown } from '../lib/markdownPosition'
import { MentionHighlight, setMentionStatuses } from '../lib/mentionHighlight'
import { findMentionRanges, type MentionRange, type MentionStatuses } from '../lib/mentionRanges'
import { hasSourceOnlySyntax, pastesAsMarkdown } from '../lib/pastedMarkdown'
import { activeRichFormats, addRichLink, applyRichFormat, canEditAsRichText, createRichMarkdownExtensions, getEditorMarkdown, pasteMarkdown, richTextBefore, shownText } from '../lib/richMarkdown'
import { Surface } from '../ui/Surface'
import { useT } from '../i18n/useT'
import type { VirtualElement } from '../ui/overlayPlace'
import { useScrollElement } from '../ui/useScrollElement'
import { insertTextareaText, useMarkdownFormatting } from './useMarkdownFormatting'
import { emojiForName } from '../lib/awardEmoji'
import { LinkPopover } from './LinkPopover'
import { MarkdownToolbar } from './MarkdownToolbar'
import { markdownBody } from './markdownTypography'
import { StatusText } from '../ui/Text'
import { Row } from '../ui/Row'
import styles from './MarkdownEditor.module.css'
import './proseMirror.css'

export type { MarkdownEditorMode }

export interface MarkdownEditorKeyEvent {
  altKey: boolean
  ctrlKey: boolean
  key: string
  metaKey: boolean
  shiftKey: boolean
  preventDefault: () => void
}

export interface MarkdownEditorHandle {
  focus: () => void
  /** Inserts Markdown such as an attachment link on its own line at the caret. */
  insertBlock: (markdown: string) => void
  /** Replaces the `@query` last reported through onMentionQueryChange. */
  insertMention: (text: string) => void
  /** Where that `@query` starts on screen, for placing its candidates; null without one. */
  mentionAnchorRect: () => DOMRect | null
}

interface MarkdownEditorProps {
  /** The highlighted option of a suggestion list the input controls, such as mention candidates. */
  activeDescendantId?: string | null
  /** The id of that suggestion list while it is shown. */
  controlsId?: string | null
  requestFocus?: boolean
  disabled?: boolean
  label: string
  /** Shows each `@username` with a status as a link to a user, or as one GitLab does not know. */
  mentionRanges?: MentionRange[]
  mentionStatuses?: MentionStatuses
  placeholder?: string
  ref?: Ref<MarkdownEditorHandle>
  /** Selection and mode live with the buffer across editor detachments. */
  editorSession?: EditorSession
  /** Extra toolbar controls, such as attaching a file. */
  toolbarEnd?: ReactNode
  value: string
  onChange: (value: string) => void
  /** Runs before the editor's own key handling; return true when the key was used. */
  onKeyDown?: (event: MarkdownEditorKeyEvent) => boolean
  /** Reports the `@query` at the caret (empty right after `@`), or null. */
  onMentionQueryChange?: (query: string | null) => void
  onPasteImage?: (file: File) => void
}

/**
 * Markdown input that formats in place (rich) or shows the Markdown source.
 * Bodies the rich editor cannot keep intact, such as raw HTML, open as source.
 */
export function MarkdownEditor({ ref, toolbarEnd, ...inputProps }: MarkdownEditorProps) {
  const scrollRef = useScrollElement()
  const { disabled = false, label, value } = inputProps
  const [preferredMode, setPreferredMode] = useState<MarkdownEditorMode>(() => inputProps.editorSession?.mode ?? editorMode.get())
  const [richBlocked, setRichBlocked] = useState(() => preferredMode === 'rich' && !canEditAsRichText(value))
  const mode: MarkdownEditorMode = preferredMode === 'rich' && !richBlocked ? 'rich' : 'source'
  const richRef = useRef<Editor | null>(null)
  // The formats on in the rich editor, joined, so that a caret moving within the same formats renders nothing again.
  const [activeFormats, setActiveFormats] = useState('')
  // Where a link's address is asked for; `url` is the selected text when that is one.
  const [newLink, setNewLink] = useState<{ anchor: VirtualElement; url: string } | null>(null)
  const richElementRef = useRef<HTMLElement | null>(null)
  const t = useT()
  const sourceRef = useRef<SourceInputHandle | null>(null)
  const rootRef = useRef<HTMLDivElement | null>(null)
  const toolbarRef = useRef<HTMLDivElement | null>(null)
  // Focusing on mount puts the caret at the end and scrolls there, so only the editor first opened takes focus.
  // After a mode switch the other input takes the same selection, in its own offsets: source offsets in the
  // Markdown input, offsets in the shown text in the rich editor.
  const [switchedCaret, setSwitchedCaret] = useState<SwitchedSelection | null>(null)

  const changeMode = (next: MarkdownEditorMode) => {
    if (next === 'rich' && !canEditAsRichText(value)) {
      setRichBlocked(true)
      return
    }
    if (rootRef.current && toolbarRef.current) keepReadingPosition(scrollRef?.current, rootRef.current, toolbarRef.current)
    let selection: SwitchedSelection | null = null
    if (mode === 'rich' && richRef.current) {
      const { doc, selection: current } = richRef.current.state
      const shown = richTextBefore(doc, doc.content.size)
      selection = { anchor: sourceOffsetOfShown(value, shown, richTextBefore(doc, current.anchor).length), head: sourceOffsetOfShown(value, shown, richTextBefore(doc, current.head).length) }
    } else if (mode === 'source') {
      const current = sourceRef.current?.selection()
      const shown = shownText(value)
      if (current) selection = { anchor: shownOffsetOfSource(value, shown, current.anchor), head: shownOffsetOfSource(value, shown, current.head) }
    }
    inputProps.onMentionQueryChange?.(null)
    setRichBlocked(false)
    setSwitchedCaret(selection ?? { anchor: Number.MAX_SAFE_INTEGER, head: Number.MAX_SAFE_INTEGER })
    setPreferredMode(next)
    inputProps.editorSession?.selectMode(next)
    editorMode.set(next)
  }

  // Pasted Markdown the rich editor would lose a part of goes into the Markdown input, as a body with such syntax does.
  const pasteAsSource = (text: string) => {
    if (!richRef.current) return
    const { doc, selection } = richRef.current.state
    const shown = richTextBefore(doc, doc.content.size)
    const [start, end] = [selection.from, selection.to].map((at) => sourceOffsetOfShown(value, shown, richTextBefore(doc, at).length))
    inputProps.onMentionQueryChange?.(null)
    setSwitchedCaret({ anchor: start + text.length, head: start + text.length })
    setRichBlocked(true)
    inputProps.onChange(`${value.slice(0, start)}${text}${value.slice(end)}`)
  }

  const applyFormat = (format: MarkdownFormat) => {
    const rich = mode === 'rich' ? richRef.current : null
    const apply = () => {
      if (rich && format === 'link' && !rich.isActive('link')) {
        const { from, to } = rich.state.selection
        const selected = rich.state.doc.textBetween(from, to, ' ').trim()
        richElementRef.current = rich.view.dom
        setNewLink({ anchor: { contextElement: rich.view.dom, getBoundingClientRect: () => rectAt(rich, from) ?? rich.view.dom.getBoundingClientRect() }, url: /^https?:\/\/\S+$/iu.test(selected) ? selected : '' })
      } else if (rich) applyRichFormat(rich, format)
      else sourceRef.current?.applyFormat(format)
    }
    // A format applied while the IME is converting ends the conversion and leaves its text twice.
    const target = rich ? rich.view.dom : sourceRef.current?.element()
    const composing = rich ? rich.view.composing : sourceRef.current?.composing()
    if (!target || !composing) {
      apply()
      return
    }
    // ProseMirror reads the confirmed text a moment after the conversion ends.
    target.addEventListener('compositionend', () => { setTimeout(apply, COMPOSITION_SETTLE_MS) }, { once: true })
  }

  // The emoji goes in as text at the caret, as GitLab's own picker puts it in a comment.
  const insertEmoji = (name: string) => {
    const emoji = emojiForName(name)
    const rich = mode === 'rich' ? richRef.current : null
    if (rich) rich.chain().focus().insertContent(emoji).run()
    else sourceRef.current?.insertText(emoji)
  }

  return (
    <Surface outline="panel" lineTone="input" className={styles.editor} ref={rootRef}>
      {/* The editor grows with its text, so its toolbar stays in view below the MR header. */}
      <Surface renderAs={Row} divider="bottom" positioned className={styles.toolbar} ref={toolbarRef}>
        <MarkdownToolbar
          active={mode === 'rich' ? activeFormats : undefined}
          disabled={disabled}
          emojiLabel={label}
          onEmoji={insertEmoji}
          onFormat={applyFormat}
        />
        {toolbarEnd}
        <ToggleGroup required
          className={styles.pushEnd}
          size="sm"
          disabled={disabled}
          label={t('common.markdownEditor.mode')}
          onValueChange={changeMode}
          value={mode}
        >
          <ToggleGroupItem title={t('common.markdownEditor.richTitle')} value="rich">{t('common.markdownEditor.rich')}</ToggleGroupItem>
          <ToggleGroupItem title={t('common.markdownEditor.sourceTitle')} value="source">Markdown</ToggleGroupItem>
        </ToggleGroup>
      </Surface>
      {mode === 'rich'
        ? <RichInput {...inputProps} requestFocus={inputProps.requestFocus && switchedCaret === null} editorRef={richRef} onActiveFormats={setActiveFormats} handleRef={ref} initialCaret={switchedCaret} onPasteAsSource={pasteAsSource} onUnsupported={() => setRichBlocked(true)} />
        : <SourceInput {...inputProps} requestFocus={inputProps.requestFocus && switchedCaret === null} handleRef={ref} initialCaret={switchedCaret} inputHandleRef={sourceRef} />}
      {richBlocked && preferredMode === 'rich' ? (
        <Surface renderAs={StatusText} divider="top" className={styles.blocked} size="sm">
          {t('common.markdownEditor.richBlocked', { label })}
        </Surface>
      ) : null}
      <LinkPopover
        anchor={newLink?.anchor ?? null}
        initialUrl={newLink?.url ?? ''}
        onClose={() => setNewLink(null)}
        onSubmit={(url) => {
          const rich = richRef.current
          if (rich && !addRichLink(rich, url)) return false
          setNewLink(null)
          return true
        }}
        returnFocus={richElementRef}
      />
    </Surface>
  )
}

interface InputProps extends Omit<MarkdownEditorProps, 'ref' | 'toolbarEnd'> {
  handleRef?: Ref<MarkdownEditorHandle>
  /** The selection to focus on mount after a mode switch; null to follow requestFocus. */
  initialCaret: SwitchedSelection | null
}

/** A selection carried across a mode switch, in the offsets of the input it goes to. */
interface SwitchedSelection { anchor: number; head: number }

const COMPOSITION_SETTLE_MS = 50
function RichInput({ activeDescendantId, requestFocus, controlsId, disabled = false, editorRef, handleRef, initialCaret, label, mentionStatuses, onChange, onKeyDown, onMentionQueryChange, onPasteAsSource, onPasteImage, onActiveFormats, onUnsupported, placeholder, editorSession, value }: InputProps & { editorRef: { current: Editor | null }; onActiveFormats: (formats: string) => void; onPasteAsSource: (text: string) => void; onUnsupported: () => void }) {
  const session = useRef<{
    body: string
    created: boolean
    attached: boolean
    selection: SwitchedSelection | null
    restored: KeptCaret | null
  }>({ body: value, created: false, attached: false, selection: null, restored: null })
  const [mountCaret] = useState(initialCaret)
  const mentionRef = useRef<{ from: number; to: number } | null>(null)
  const callbacksRef = useRef({ onChange, onKeyDown, onMentionQueryChange, onPasteAsSource, onPasteImage })

  useLayoutEffect(() => {
    callbacksRef.current = { onChange, onKeyDown, onMentionQueryChange, onPasteAsSource, onPasteImage }
  }, [onChange, onKeyDown, onMentionQueryChange, onPasteAsSource, onPasteImage])

  const reportMention = (editor: Editor) => {
    const report = callbacksRef.current.onMentionQueryChange
    if (!report) return
    const { $from, empty, from } = editor.state.selection
    const parent = $from.parent
    const mention = empty && parent.isTextblock
      ? findMention(parent.textBetween(0, $from.parentOffset, undefined, '￼'), parent.textBetween($from.parentOffset, parent.content.size, undefined, '￼'))
      : null
    mentionRef.current = mention ? { from: from - mention.before, to: from + mention.after } : null
    report(mention?.query ?? null)
  }

  // useEditor applies options that changed since the last render to the editor, which redraws it and ends an IME
  // conversion in progress, so they stay the same while typing re-renders: the text is followed by the effect below.
  const [initialContent] = useState(value)
  const extensions = [...createRichMarkdownExtensions(placeholder), MentionHighlight]
  const editorProps = useMemo<EditorOptions['editorProps']>(() => ({
    attributes: { 'aria-label': label, 'aria-multiline': 'true', class: `${markdownBody('body2')} ${styles.prose}`, role: 'textbox' },
    // ProseMirror counts clicks itself within 500ms and 10px, so a double-click right after placing the caret counts
    // as a triple-click and selects the whole paragraph, every line of it. The browser selects by the system's count:
    // a word on a double-click, the clicked line on a triple-click.
    handleDOMEvents: { mousedown: (_view, event) => event.detail >= 2 },
    handleKeyDown: (view, event) => {
      if (isComposing(event)) return false
      if (callbacksRef.current.onKeyDown?.(event)) return true
      if (moveUpPastLeadingBreak(view, event)) return true
      // Same strikethrough shortcut as the Markdown input.
      if ((event.ctrlKey || event.metaKey) && event.shiftKey && !event.altKey && event.key.toLowerCase() === 'x' && editorRef.current) {
        applyRichFormat(editorRef.current, 'strikethrough')
        return true
      }
      return false
    },
    handlePaste: (_view, event) => {
      const data = event.clipboardData
      const image = data ? imageFromClipboard(data) : null
      const onPaste = callbacksRef.current.onPasteImage
      if (image && onPaste) {
        onPaste(image)
        return true
      }
      // Plain text is read as the Markdown it is saved as, so `# 見出し` shows as the heading GitLab renders.
      // A code block takes text as written.
      const text = data?.getData('text/plain').replace(/\r\n?/gu, '\n')
      const current = editorRef.current
      if (!data || !text || !current || current.isActive('codeBlock') || !pastesAsMarkdown(data)) return false
      if (!current.isActive('code') && hasSourceOnlySyntax(text) && !canEditAsRichText(text)) callbacksRef.current.onPasteAsSource(text)
      else pasteMarkdown(current, text)
      return true
    },
  }), [editorRef, label])

  // Null until the first commit, and between TipTap destroying the editor of a screen kept hidden for a while and creating
  // it again when the screen shows.
  const editor: Editor | null = useEditor({
    // Created after the commit, not in the render. Made in the render, TipTap destroys the editor 1 ms later unless the
    // component has mounted by then; a render that yields, as the Discussion tab's does, takes longer, so the editor
    // went, React threw the whole render away (548 ms in a render audit of 2026-12-11), rendered it again at once in a
    // frame it could not yield, and the editor was made a second time.
    immediatelyRender: false,
    // Focused in onCreate instead: autofocus would also move the caret to the end and scroll there each time the editor is created again.
    autofocus: false,
    content: initialContent,
    contentType: 'markdown',
    editable: !disabled,
    editorProps,
    extensions,
    // Its base CSS comes from proseMirror.css, so the editor writes no <style> of its own (CSP).
    injectCSS: false,
    onBlur: ({ event }) => { if (leftForElsewhere(event, controlsId)) callbacksRef.current.onMentionQueryChange?.(null) },
    onCreate: ({ editor: current }) => {
      const saved = session.current.selection
      const kept = session.current.created ? null : session.current.restored
      // Created again from the text it had first; take the text written since, which Ctrl+Z does not take back.
      if (session.current.created && session.current.body !== initialContent) current.chain().setMeta('addToHistory', false).setContent(session.current.body, { contentType: 'markdown', emitUpdate: false }).run()
      if (session.current.created || kept) {
        if (saved) {
          const { doc } = current.state
          current.view.dispatch(current.state.tr.setSelection(TextSelection.between(doc.resolve(Math.min(saved.anchor, doc.content.size)), doc.resolve(Math.min(saved.head, doc.content.size)))))
          // Unfocused now, so a restored caret in an `@query` offers no candidates.
          callbacksRef.current.onMentionQueryChange?.(null)
        }
        if (kept?.focused) current.commands.focus(null, { scrollIntoView: false })
      } else if (mountCaret !== null) {
        const { doc } = current.state
        current.view.dispatch(current.state.tr.setSelection(TextSelection.between(doc.resolve(richPosAtShown(doc, mountCaret.anchor)), doc.resolve(richPosAtShown(doc, mountCaret.head)))))
        current.commands.focus(null, { scrollIntoView: false })
      }
      else if (requestFocus) current.commands.focus('end')
      session.current.created = true
      onActiveFormats(activeRichFormats(current).join(' '))
    },
    // Focused again with the caret where it was, the selection does not change, so the `@query` is offered here.
    onFocus: ({ editor: current }) => reportMention(current),
    onSelectionUpdate: ({ editor: current }) => reportMention(current),
    onTransaction: ({ editor: current }) => {
      session.current.selection = { anchor: current.state.selection.anchor, head: current.state.selection.head }
      onActiveFormats(activeRichFormats(current).join(' '))
    },
    onUpdate: ({ editor: current }) => {
      const markdown = getEditorMarkdown(current)
      session.current.body = markdown
      callbacksRef.current.onChange(markdown)
      reportMention(current)
    },
    shouldRerenderOnTransaction: false,
  })

  useLayoutEffect(() => {
    editorRef.current = editor
    return () => { editorRef.current = null }
  }, [editor, editorRef])

  useEffect(() => {
    editor?.setEditable(!disabled, false)
  }, [disabled, editor])

  useEffect(() => {
    if (!editor || editor.isDestroyed) return
    const apply = () => { editor.view.dispatch(setMentionStatuses(editor.state.tr, mentionStatuses)) }
    if (editor.isInitialized) {
      apply()
      return
    }
    // A transaction before onCreate restores the caret would keep the new editor's caret as the one to restore.
    editor.on('create', apply)
    return () => { editor.off('create', apply) }
  }, [editor, mentionStatuses])

  const wrapperRef = useRef<HTMLDivElement | null>(null)
  useEffect(() => {
    // ProseMirror only manages the attributes it set itself, so these stay until changed here.
    const dom = wrapperRef.current?.querySelector('.ProseMirror')
    if (!dom) return
    setOptionalAttribute(dom, 'aria-activedescendant', activeDescendantId)
    setOptionalAttribute(dom, 'aria-controls', controlsId)
  }, [activeDescendantId, controlsId, editor])

  useLayoutEffect(() => {
    // Only mounting takes a kept caret, not ScreenStack showing the screen again; onCreate applies it.
    if (!session.current.attached) {
      session.current.attached = true
      session.current.restored = takeCaret(editorSession, 'rich')
      if (session.current.restored) session.current.selection = { anchor: session.current.restored.anchor, head: session.current.restored.head }
    }
    const wrapper = wrapperRef.current
    const attached = session.current
    return () => {
      const selection = attached.selection
      if (editorSession && selection) keepCaret(editorSession, { ...selection, focused: Boolean(wrapper?.contains(document.activeElement)), mode: 'rich' })
    }
  }, [editorSession])

  useEffect(() => {
    // Follow changes made outside the editor: clearing after submit, restored or appended text.
    if (!editor || value === session.current.body) return
    session.current.body = value
    if (!canEditAsRichText(value)) {
      onUnsupported()
      return
    }
    editor.commands.setContent(value, { contentType: 'markdown', emitUpdate: false })
  }, [editor, onUnsupported, value])

  useImperativeHandle(handleRef, () => ({
    // Effects can run again after the editor is destroyed (StrictMode, remounts); there is nothing to focus then.
    focus: () => { if (editor && !editor.isDestroyed) editor.commands.focus('end') },
    insertBlock: (markdown) => { editor?.chain().focus().insertContent(markdown, { contentType: 'markdown' }).run() },
    insertMention: (text) => {
      const range = mentionRef.current
      if (!range || !editor) return
      const tail = editor.state.doc.textBetween(range.to, Math.min(range.to + 1, editor.state.selection.$from.end()), undefined, '￼')
      const separator = tail && /^[\s.,!?)]/.test(tail) ? '' : ' '
      editor.chain().focus().insertContentAt(range, { text: `${text}${separator}`, type: 'text' }).run()
    },
    mentionAnchorRect: () => {
      const range = mentionRef.current
      return range && editor ? rectAt(editor, range.from) : null
    },
  }), [editor])

  // Until the editor exists, an empty box of its size keeps the composer's height.
  return <div className={styles.rich} ref={wrapperRef}>{editor ? <EditorContent editor={editor} /> : <div aria-hidden className="ProseMirror" />}</div>
}

/** The caret's box at `pos` on screen; null when the editor is gone or, as in tests, not laid out. */
function rectAt(editor: Editor, pos: number): DOMRect | null {
  if (editor.isDestroyed) return null
  try {
    const coords = editor.view.coordsAtPos(pos)
    return new DOMRect(coords.left, coords.top, 0, coords.bottom - coords.top)
  } catch {
    return null
  }
}

interface SourceInputHandle {
  applyFormat: ReturnType<typeof useMarkdownFormatting>['applyFormat']
  /** Whether the IME is converting text in the input. */
  composing: () => boolean
  element: () => HTMLTextAreaElement | null
  /** Replaces the selection with the text and puts the caret after it. */
  insertText: (text: string) => void
  selection: () => SwitchedSelection | null
}

function SourceInput({ activeDescendantId, requestFocus, controlsId, disabled = false, handleRef, initialCaret, inputHandleRef, label, mentionRanges, mentionStatuses, onChange, onKeyDown, onMentionQueryChange, onPasteImage, placeholder, editorSession, value }: InputProps & { inputHandleRef: { current: SourceInputHandle | null } }) {
  const inputRef = useRef<HTMLTextAreaElement | null>(null)
  const valueRef = useRef(value)
  const mentionRef = useRef<{ start: number; end: number } | null>(null)
  const pendingCursorRef = useRef<number | null>(null)
  const composingRef = useRef(false)
  const updateValue = (next: string) => {
    valueRef.current = next
    onChange(next)
  }
  /** Inserts in a way Ctrl+Z undoes, and puts the caret at `caret` of the resulting text. */
  const replaceText = (start: number, end: number, text: string, caret: number) => {
    const textarea = inputRef.current
    if (textarea && insertTextareaText(textarea, start, end, text)) {
      textarea.setSelectionRange(caret, caret)
      return
    }
    const currentValue = valueRef.current
    pendingCursorRef.current = caret
    updateValue(`${currentValue.slice(0, start)}${text}${currentValue.slice(end)}`)
    textarea?.focus()
  }
  const { applyFormat, handleFormatShortcut } = useMarkdownFormatting(inputRef, value, updateValue)
  const [mount] = useState({ requestFocus, caret: initialCaret })
  const mountedRef = useRef(false)

  useLayoutEffect(() => {
    // Effects run again when ScreenStack shows the screen, as does InputBase's requestFocus; only mounting takes the focus.
    const textarea = inputRef.current
    if (mountedRef.current || !textarea) return
    mountedRef.current = true
    const kept = takeCaret(editorSession, 'source')
    if (kept) {
      textarea.setSelectionRange(kept.anchor, kept.head)
      if (kept.focused) textarea.focus({ preventScroll: true })
    } else if (mount.caret !== null) {
      const { anchor, head } = mount.caret
      textarea.setSelectionRange(Math.min(anchor, head), Math.max(anchor, head), head < anchor ? 'backward' : 'forward')
      textarea.focus({ preventScroll: true })
    } else if (mount.requestFocus) textarea.focus()
  }, [mount, editorSession])

  useLayoutEffect(() => {
    const textarea = inputRef.current
    return () => { if (editorSession && textarea) keepCaret(editorSession, { anchor: textarea.selectionStart, focused: document.activeElement === textarea, head: textarea.selectionEnd, mode: 'source' }) }
  }, [editorSession])

  useLayoutEffect(() => {
    valueRef.current = value
    inputHandleRef.current = {
      applyFormat,
      composing: () => composingRef.current,
      element: () => inputRef.current,
      insertText: (text) => {
        const textarea = inputRef.current
        const start = textarea?.selectionStart ?? valueRef.current.length
        const end = textarea?.selectionEnd ?? start
        textarea?.focus()
        replaceText(start, end, text, start + text.length)
      },
      selection: () => {
        const textarea = inputRef.current
        if (!textarea) return null
        const backward = textarea.selectionDirection === 'backward'
        return { anchor: backward ? textarea.selectionEnd : textarea.selectionStart, head: backward ? textarea.selectionStart : textarea.selectionEnd }
      },
    }
    if (pendingCursorRef.current === null || !inputRef.current) return
    const cursor = pendingCursorRef.current
    inputRef.current.setSelectionRange(cursor, cursor)
    pendingCursorRef.current = null
  })

  const reportMention = () => {
    const textarea = inputRef.current
    if (!onMentionQueryChange || !textarea) return
    const caret = textarea.selectionStart
    const mention = caret === textarea.selectionEnd ? findMention(textarea.value.slice(0, caret), textarea.value.slice(caret)) : null
    mentionRef.current = mention ? { end: caret + mention.after, start: caret - mention.before } : null
    onMentionQueryChange(mention?.query ?? null)
  }

  useImperativeHandle(handleRef, () => ({
    focus: () => { inputRef.current?.focus() },
    insertBlock: (markdown) => {
      const textarea = inputRef.current
      const currentValue = valueRef.current
      const start = textarea?.selectionStart ?? currentValue.length
      const prefix = currentValue.slice(0, start)
      const suffix = currentValue.slice(start)
      const leadingNewline = prefix && !prefix.endsWith('\n') ? '\n' : ''
      const trailingNewline = suffix && !suffix.startsWith('\n') ? '\n' : ''
      replaceText(start, start, `${leadingNewline}${markdown}${trailingNewline}`, start + leadingNewline.length + markdown.length)
    },
    insertMention: (text) => {
      const range = mentionRef.current
      if (!range) return
      const tail = valueRef.current.slice(range.end)
      const insertion = `${text}${tail && /^[\s.,!?)]/.test(tail) ? '' : ' '}`
      mentionRef.current = null
      replaceText(range.start, range.end, insertion, range.start + insertion.length)
    },
    mentionAnchorRect: () => {
      const range = mentionRef.current
      return range && inputRef.current ? textareaCaretRect(inputRef.current, range.start) : null
    },
  }))

  return (
    <div className={styles.source}>
      <EditorTextArea
        disabled={disabled}
        // EditorTextArea calls this without an event when disabled while focused.
        onBlur={(event?: ReactFocusEvent) => { if (!event || leftForElsewhere(event.nativeEvent, controlsId)) onMentionQueryChange?.(null) }}
        aria-activedescendant={activeDescendantId ?? undefined}
        aria-controls={controlsId ?? undefined}
        aria-label={label}
        onCompositionEnd={() => { composingRef.current = false }}
        onCompositionStart={() => { composingRef.current = true }}
        ref={inputRef}
        minRows={2}
        onValueChange={(value) => {
          updateValue(value)
          reportMention()
        }}
        onClick={reportMention}
        onKeyDown={(event) => {
          // Keys such as Enter confirm the IME's text then, as in the rich editor.
          if (isComposing(event)) return
          if (onKeyDown?.(event)) return
          handleFormatShortcut(event)
        }}
        onKeyUp={reportMention}
        onPaste={(event) => {
          const image = imageFromClipboard(event.clipboardData)
          if (!image || !onPasteImage) return
          event.preventDefault()
          onPasteImage(image)
        }}
        placeholder={placeholder}
        value={value}
      />
      <MentionBackdrop mentionRanges={mentionRanges} statuses={mentionStatuses} textareaRef={inputRef} value={value} />
    </div>
  )
}

/** Underlines the mentions of a textarea, which cannot style its own text, in a copy of the text laid over it. */
function MentionBackdrop({ mentionRanges, statuses, textareaRef, value }: { mentionRanges?: MentionRange[]; statuses: MentionStatuses | undefined; textareaRef: { current: HTMLTextAreaElement | null }; value: string }) {
  const backdropRef = useRef<HTMLDivElement | null>(null)
  // Not memoized by the compiler: without this the text is parsed again on every render.
  const ranges = useMemo(() => statuses?.size ? (mentionRanges ?? findMentionRanges(value)).filter((range) => statuses.has(range.username.toLowerCase())) : [], [mentionRanges, statuses, value])
  const shown = ranges.length > 0

  useLayoutEffect(() => {
    const textarea = textareaRef.current
    const backdrop = backdropRef.current
    const parent = backdrop?.parentElement
    if (!shown || !textarea || !backdrop || !parent) return
    const place = () => {
      const style = globalThis.getComputedStyle(textarea)
      for (const name of MIRRORED_TEXTAREA_STYLES) backdrop.style.setProperty(name, style.getPropertyValue(name))
      const box = textarea.getBoundingClientRect()
      const frame = parent.getBoundingClientRect()
      Object.assign(backdrop.style, { height: `${box.height}px`, left: `${box.left - frame.left}px`, top: `${box.top - frame.top}px` })
      backdrop.scrollTop = textarea.scrollTop
    }
    place()
    textarea.addEventListener('scroll', place)
    // The textarea grows with its text and narrows with the window after this render.
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(place)
    observer?.observe(textarea)
    return () => {
      textarea.removeEventListener('scroll', place)
      observer?.disconnect()
    }
  }, [shown, textareaRef, value])

  if (!shown) return null
  const parts: ReactNode[] = []
  let last = 0
  for (const range of ranges) {
    const status = statuses?.get(range.username.toLowerCase())
    parts.push(value.slice(last, range.start), <span className={`mention-${status}`} data-mention-status={status} key={range.start}>{value.slice(range.start, range.end)}</span>)
    last = range.end
  }
  parts.push(value.slice(last))
  return <div aria-hidden className={`${styles.mentions} ${styles.backdrop}`} ref={backdropRef}>{parts}</div>
}

/** Focus left the input, not for its suggestion list (or the box scrolling it) nor only for another window. */
function leftForElsewhere(event: FocusEvent, controlsId: string | null | undefined): boolean {
  if (!document.hasFocus()) return false
  const list = controlsId ? document.getElementById(controlsId) : null
  const next = event.relatedTarget
  return !(list && next instanceof Node && (list.contains(next) || next.contains(list)))
}

/**
 * Up from the line after a line break (Shift+Enter) that starts a paragraph goes to the empty line above it.
 * ProseMirror puts a hidden separator in front of that break, and its own Up handling moves the caret
 * to before the break ahead of the browser, then puts it back 50ms later as no selection change followed.
 */
function moveUpPastLeadingBreak(view: EditorView, event: KeyboardEvent): boolean {
  if (event.key !== 'ArrowUp' || event.altKey || event.ctrlKey || event.metaKey) return false
  const { selection } = view.state
  const { $head } = selection
  if ($head.parentOffset !== 1 || $head.nodeBefore?.type.name !== 'hardBreak') return false
  const start = $head.start()
  view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, event.shiftKey ? selection.anchor : start, start)).scrollIntoView())
  return true
}

/** The position after `count` code units of the text the rich editor shows. */
function richPosAtShown(doc: ProseMirrorNode, count: number): number {
  let remaining = count
  let found: number | null = null
  doc.descendants((node, pos) => {
    if (found !== null) return false
    if (!node.isText) return true
    if (remaining <= node.nodeSize) found = pos + remaining
    else remaining -= node.nodeSize
    return false
  })
  return found ?? doc.content.size
}


function setOptionalAttribute(element: Element, name: string, value: string | null | undefined) {
  if (value) element.setAttribute(name, value)
  else element.removeAttribute(name)
}

/** Office apps put a rendered image next to copied text; that text is pasted, not the image. */
function imageFromClipboard(data: DataTransfer): File | null {
  if (data.getData('text/plain')) return null
  // Some WebViews list a copied file only in `files`.
  return Array.from(data.items ?? []).find((item) => item.kind === 'file' && item.type.startsWith('image/'))?.getAsFile()
    ?? Array.from(data.files ?? []).find((file) => file.type.startsWith('image/'))
    ?? null
}

/** The `@query` around the caret; `before`/`after` count its characters on each side of the caret. */
function findMention(beforeCaret: string, afterCaret: string): { after: number; before: number; query: string } | null {
  // As in GitLab, one starts anywhere but after a letter, digit or `_` (an address), so also right after Japanese text.
  // A full-width ＠ from an IME starts one too; the query may be part of a display name in any script.
  const match = /(?<![A-Za-z0-9_])[@\uFF20]([^\s@\uFF20()[\]{}<>,;:!?'"`\uFFFC]*)$/u.exec(beforeCaret)
  if (!match) return null
  const trailing = /^[^\s@\uFF20()[\]{}<>,;:!?'"`\uFFFC]*/u.exec(afterCaret)?.[0] ?? ''
  return { after: trailing.length, before: match[1].length + 1, query: `${match[1]}${trailing}` }
}

/** The textarea's caret position on screen, measured by laying out its text in a hidden copy. */
function textareaCaretRect(textarea: HTMLTextAreaElement, index: number): DOMRect {
  const style = globalThis.getComputedStyle(textarea)
  const mirror = document.createElement('div')
  for (const name of MIRRORED_TEXTAREA_STYLES) mirror.style.setProperty(name, style.getPropertyValue(name))
  Object.assign(mirror.style, { left: '0', overflowWrap: 'break-word', position: 'absolute', top: '0', visibility: 'hidden', whiteSpace: 'pre-wrap' })
  mirror.textContent = textarea.value.slice(0, index)
  const marker = document.createElement('span')
  marker.textContent = '\u200b'
  mirror.append(marker)
  document.body.append(mirror)
  const box = textarea.getBoundingClientRect()
  const rect = new DOMRect(box.left + marker.offsetLeft - textarea.scrollLeft, box.top + marker.offsetTop - textarea.scrollTop, 0, marker.offsetHeight)
  mirror.remove()
  return rect
}

const MIRRORED_TEXTAREA_STYLES = ['box-sizing', 'width', 'padding-top', 'padding-right', 'padding-bottom', 'padding-left', 'border-top-width', 'border-right-width', 'border-bottom-width', 'border-left-width', 'border-style', 'font-family', 'font-size', 'font-style', 'font-weight', 'letter-spacing', 'line-height', 'tab-size', 'text-transform', 'word-spacing']

/**
 * The two modes lay the same text out at different heights. When the toolbar is stuck over the text,
 * keep the same share of the text at its lower edge once the other mode has rendered.
 */
function keepReadingPosition(host: HTMLElement | null | undefined, root: HTMLElement, toolbar: HTMLElement) {
  const read = () => {
    const box = root.getBoundingClientRect()
    const textTop = box.top + toolbar.offsetHeight
    return { height: box.bottom - textTop, offset: toolbar.getBoundingClientRect().bottom - textTop }
  }
  if (host) scrollController(host).keepFraction(read)
}
