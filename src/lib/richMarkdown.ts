import { Editor, Extension, type Extensions, InputRule, type JSONContent, Mark, markInputRule } from '@tiptap/core'
import HardBreak from '@tiptap/extension-hard-break'
import Image from '@tiptap/extension-image'
import { TaskItem, TaskList } from '@tiptap/extension-list'
import Paragraph from '@tiptap/extension-paragraph'
import { TableKit } from '@tiptap/extension-table'
import { Placeholder } from '@tiptap/extensions'
import { Markdown } from '@tiptap/markdown'
import { DOMParser, Fragment, type Node as ProseMirrorNode, type Schema, Slice } from '@tiptap/pm/model'
import { Plugin, PluginKey, Selection, TextSelection, type Transaction } from '@tiptap/pm/state'
import { ReplaceAroundStep } from '@tiptap/pm/transform'
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view'
import StarterKit from '@tiptap/starter-kit'
import { type marked, Marked } from 'marked'
import markedCjkFriendly from 'marked-cjk-friendly'

import { translate } from '../i18n/i18n'
import { textClass } from '../ui/textClass'
import { asWritten, plainCharacters } from './editorMarkdownText'
import { isEquivalentMarkdown } from './markdownEquivalence'
import { hasGitLabOnlySyntax, markdownBlocks } from './markdownGitLab'
import { LineEndFormats } from './lineEndFormats'
import type { MarkdownFormat } from './markdownFormat'
import { renderedFileKind } from './renderedFiles'

/**
 * A line break is written as two spaces and a newline. Where that would leave a line of only spaces, a blank line that
 * GitLab reads as a new paragraph, the paragraph marks it to be written with a backslash instead.
 */
const GitLabHardBreak = HardBreak.extend({
  renderMarkdown: (node) => node.attrs?.backslash ? '\\\n' : '  \n',
})

/** A single newline, with the spaces around it, at the end or the start of a text. */
const NEWLINE_BEFORE = /[ \t]*\n[ \t]*$/u
const NEWLINE_AFTER = /^[ \t]*\n[ \t]*/u

/**
 * Written as GitLab will show the editor's lines: a single newline next to a line break shows as a line break of its
 * own, so it is written as one; line breaks at the end of a paragraph are left out, as GitLab shows none there; and a
 * line break that ends a line of only white space (after another line break, or at the start of the paragraph) is
 * written with a backslash. In a table cell every line
 * break becomes `<br>`, so none is written with a backslash there.
 */
const GitLabParagraph = Paragraph.extend({
  renderMarkdown(node, helpers, context) {
    const lineBreak = (): JSONContent => ({ type: 'hardBreak' })
    const nodes = node.content ?? []
    const content: JSONContent[] = []
    nodes.forEach((child, index) => {
      if (child.type !== 'text' || !child.text) return content.push(child)
      let text = child.text
      let trailing = false
      if (nodes[index - 1]?.type === 'hardBreak' && NEWLINE_AFTER.test(text)) {
        text = text.replace(NEWLINE_AFTER, '')
        content.push(lineBreak())
      }
      if (nodes[index + 1]?.type === 'hardBreak' && NEWLINE_BEFORE.test(text)) {
        text = text.replace(NEWLINE_BEFORE, '')
        trailing = true
      }
      if (text) content.push({ ...child, text })
      if (trailing) content.push(lineBreak())
    })
    while (content.at(-1)?.type === 'hardBreak') content.pop()
    // The parent reads 'table', not 'tableCell': @tiptap/extension-table renders a cell's content
    // from the table node. markdownParity/editorNewlines.test.tsx covers this if a later version changes it.
    const inTable = context.parentType === 'table'
    // Whether the line the next line break ends has only white space so far.
    let blankLine = true
    const marked = content.map((child) => {
      if (child.type === 'hardBreak') {
        const backslash = blankLine && !inTable
        blankLine = true
        return backslash ? { ...child, attrs: { ...child.attrs, backslash: true } } : child
      }
      const text = child.type === 'text' ? child.text ?? '' : 'x'
      const line = text.slice(text.lastIndexOf('\n') + 1)
      blankLine = (text.includes('\n') || blankLine) && !/\S/u.test(line)
      return child
    })
    return this.parent?.({ ...node, content: marked }, helpers, context) ?? ''
  },
})

/** Images are shown as labels, like the comment view; GitLab uploads are not loaded. */
const LabelledImage = Image.extend({
  renderHTML({ node }) {
    const alt = typeof node.attrs.alt === 'string' && node.attrs.alt ? node.attrs.alt : translate('common.richMarkdown.noAlt')
    return ['span', { class: textClass('meta', { tone: 'muted' }), 'data-markdown-image': '', title: String(node.attrs.src ?? '') }, translate(renderedFileKind(String(node.attrs.src ?? '').replace(/[?#].*$/u, '')) === 'video' ? 'common.richMarkdown.video' : 'common.richMarkdown.image', { alt })]
  },
})

/**
 * GitLab folds the white space around a newline inside a paragraph into one space (a soft line break), and drops it at
 * the start of a line. The editor keeps that text as written, so the Markdown and the caret positions do not change,
 * and only shows it folded. A newline after two spaces, or next to a hard break, stays a line break, as GitLab shows it.
 * Spaces typed in a row in the middle of a line still show, so that typing them does not seem to do nothing, and so do
 * four or more at the start of a paragraph, which make it a code block once posted.
 */
/** The folded white space, by the blocks' positions; exported for tests. */
export const softLineBreaksKey = new PluginKey<DecorationSet>('softLineBreaks')

const SoftLineBreaks = Extension.create({
  name: 'softLineBreaks',
  // Ahead of the hard break's own Shift+Enter.
  priority: 101,
  addKeyboardShortcuts() {
    return {
      // A line break next to a single newline replaces it, with the spaces around it: kept both, they would be written
      // as a blank line, which GitLab shows as a new paragraph.
      'Shift-Enter': () => {
        const { $from, empty } = this.editor.state.selection
        // A GitLab heading is one line: a line break there would end it once posted.
        if ($from.parent.type.name === 'heading') return true
        if (!empty || $from.parent.type.spec.code) return false
        const before = /[ \t]*\n[ \t]*$/u.exec($from.parent.textBetween(0, $from.parentOffset, undefined, OTHER_LEAF))
        const after = /^[ \t]*\n[ \t]*/u.exec($from.parent.textBetween($from.parentOffset, $from.parent.content.size, undefined, OTHER_LEAF))
        if (!before && !after) return false
        const range = after ? { from: $from.pos, to: $from.pos + after[0].length } : { from: $from.pos - before![0].length, to: $from.pos }
        return this.editor.commands.insertContentAt(range, { type: 'hardBreak' })
      },
    }
  },
  addProseMirrorPlugins() {
    return [new Plugin({
      key: softLineBreaksKey,
      state: {
        init: (_config, state) => {
          const decorations: Decoration[] = []
          state.doc.descendants((node, pos) => {
            if (!node.isTextblock) return true
            decorations.push(...foldedSpaces(node, pos))
            return false
          })
          return DecorationSet.create(state.doc, decorations)
        },
        // Only the blocks a change touched are worked out again, so typing in a long body stays quick.
        apply: (tr, previous) => {
          if (!tr.docChanged) return previous
          let decorations = previous.map(tr.mapping, tr.doc)
          const done = new Set<number>()
          tr.mapping.maps.forEach((map, index) => map.forEach((_oldStart, _oldEnd, newStart, newEnd) => {
            const after = tr.mapping.slice(index + 1)
            const from = after.map(newStart, -1)
            const to = Math.min(after.map(newEnd, 1), tr.doc.content.size)
            tr.doc.nodesBetween(from, to, (node, pos) => {
              if (!node.isTextblock) return true
              if (!done.has(pos)) {
                done.add(pos)
                decorations = decorations.remove(decorations.find(pos, pos + node.nodeSize)).add(tr.doc, foldedSpaces(node, pos))
              }
              return false
            })
          }))
          return decorations
        },
      },
      props: {
        decorations(state) { return this.getState(state) },
        handleDOMEvents: { beforeinput: editFoldedSpace },
      },
    }), new Plugin({ props: { domParser: typedTextParser(this.editor.schema) } })]
  },
})

/**
 * Typing or deleting a space where white space is folded is done here rather than by the browser: there the page
 * folds white space, and the browser would write non-breaking spaces and drop the newline to keep what it shows.
 */
function editFoldedSpace(view: EditorView, event: InputEvent): boolean {
  const { state } = view
  const { empty, from, to } = state.selection
  // In folded space or next to it, where the browser may put the caret inside the folded part.
  const folded = (pos: number) => softLineBreaksKey.getState(state)!.find(pos, pos).length > 0
  if (!folded(from) && !folded(to)) return false
  let tr: Transaction
  if (event.inputType === 'insertText' && event.data) {
    const text = event.data
    const typed = () => state.tr.insertText(text, from, to)
    event.preventDefault()
    // Typed text goes to the input rules first (`*x*` becoming italic), as text the browser inserts does.
    if (!view.someProp('handleTextInput', (handle) => handle(view, from, to, text, typed))) view.dispatch(typed().scrollIntoView())
    return true
  } else if (!empty && (event.inputType === 'deleteContentBackward' || event.inputType === 'deleteContentForward')) tr = state.tr.deleteSelection()
  else if (event.inputType === 'deleteContentBackward' && /[ \t\n]/u.test(state.doc.textBetween(Math.max(0, from - 1), from))) tr = state.tr.delete(from - 1, from)
  else if (event.inputType === 'deleteContentForward' && /[ \t\n]/u.test(state.doc.textBetween(from, Math.min(state.doc.content.size, from + 1)))) tr = state.tr.delete(from, from + 1)
  else return false
  event.preventDefault()
  view.dispatch(tr.scrollIntoView())
  return true
}

/**
 * Reads typed text back from the page with its newlines as they are. ProseMirror reads the part of a paragraph that
 * typing changed with the parser's default, which makes every newline in it a hard break: typing next to a soft line
 * break would turn it into a line break in the posted comment. The editor shows text as it is in the document, so the
 * page holds the document's own newlines. Pasting reads with `parseSlice`, which this leaves alone.
 */
function typedTextParser(schema: Schema): DOMParser {
  const parser = DOMParser.fromSchema(schema)
  const typed = Object.create(parser) as DOMParser
  typed.parse = (dom, options = {}) => parser.parse(dom, options.preserveWhitespace === true ? { ...options, preserveWhitespace: 'full' } : options)
  return typed
}

/** White space that collapses, as in rendered HTML. */
const FOLDED_SPACE = { 'data-soft-line-break': '', style: 'white-space: normal' }
/** Stand-ins for a hard break and for any other leaf (an image) in a block's text. */
const HARD_BREAK = String.fromCharCode(0xfffc)
const OTHER_LEAF = String.fromCharCode(0xfffd)

/** The folded white space of the textblock `node` at `pos`. */
function foldedSpaces(node: ProseMirrorNode, pos: number): Decoration[] {
  if (node.type.spec.code) return []
  const decorations: Decoration[] = []
  // The block's text by position.
  let text = ''
  node.forEach((child) => { text += child.isText ? child.text ?? '' : (child.type.name === 'hardBreak' ? HARD_BREAK : OTHER_LEAF).repeat(child.nodeSize) })
  const fold = (from: number, to: number) => { if (to > from) decorations.push(Decoration.inline(pos + 1 + from, pos + 1 + to, FOLDED_SPACE)) }
  for (const match of text.matchAll(/[ \t]*\n[ \t]*/gu)) {
    const start = match.index
    const end = start + match[0].length
    const newline = start + match[0].indexOf('\n')
    // Two spaces, not tabs, make a hard line break.
    const hard = text.slice(newline - 2, newline) === '  ' || text[start - 1] === HARD_BREAK || text[newline + 1] === HARD_BREAK
    // A line break stays; the spaces that start the next line do not show.
    fold(hard ? newline + 1 : start, end)
  }
  // Up to three spaces at the start of the block, and any after a hard break, which a match above has not folded.
  const leading = /^ {1,3}(?![ \t\n])/u.exec(text)
  if (leading) fold(0, leading[0].length)
  for (const match of text.matchAll(new RegExp(`${HARD_BREAK}([ \t]+)(?![ \t]*\n)`, 'gu'))) {
    const end = match.index + match[0].length
    fold(end - match[1].length, end)
  }
  return decorations
}

/** Reads `**結論。**理由` as bold, as GitLab does (18.6 and later); src/lib/markdownParser.ts reads the same for what is shown. */
const gitLabMarked = new Marked(markedCjkFriendly()) as unknown as typeof marked

/** Chinese, Japanese and Korean text puts no space before a format, so `これは**重要**` becomes bold as `a **b**` does. */
const AFTER_CJK = '(?<=[\\p{sc=Han}\\p{sc=Hiragana}\\p{sc=Katakana}\\p{sc=Hangul}\\u3000-\\u303f\\u30fb\\u30fc\\uff01-\\uff65])'
const INPUT_AFTER_CJK: Partial<Record<string, RegExp>> = {
  bold: new RegExp(`${AFTER_CJK}(\\*\\*(?!\\s)([^*]*[^*\\s])\\*\\*)$`, 'u'),
  italic: new RegExp(`${AFTER_CJK}(\\*(?!\\s)([^*]*[^*\\s])\\*)$`, 'u'),
  strike: new RegExp(`${AFTER_CJK}(~~(?!\\s)([^~]*[^~\\s])~~)$`, 'u'),
}

const GitLabKit = StarterKit.extend({
  addExtensions() {
    return (this.parent?.() ?? []).map((extension) => {
      if (!(extension instanceof Mark)) return extension
      // Code names one thing, so it ends with its line.
      if (extension.name === 'code') return extension.extend({ keepOnSplit: false })
      // Text typed after a link is not part of it; TipTap would add it to the link while `autolink` is on.
      if (extension.name === 'link') return extension.extend({ inclusive: false })
      const find = INPUT_AFTER_CJK[extension.name]
      return find ? extension.extend({ addInputRules() { return [...(this.parent?.() ?? []), markInputRule({ find, type: this.type })] } }) : extension
    })
  },
})

/** URLs GitLab links as they are. TipTap would also link `README.md`, as `md` is a top-level domain. */
const isLinkedByGitLab = (text: string) => /^(?:https?:\/\/|www\.)|^[^\s@/:]+@[^\s@]+$/iu.test(text)

/** `- [ ] ` as it is typed: the brackets make the new list item a task, or a checked one with an x. */
const TypedTask = Extension.create({
  name: 'typedTask',
  addInputRules() {
    return [new InputRule({
      find: /^\[([ xX])\]\s$/u,
      handler: ({ match, range, state }) => {
        const { tr } = state
        const $from = tr.doc.resolve(range.from)
        const depth = $from.depth - 2
        if (depth < 0 || $from.node(depth).type.name !== 'bulletList' || $from.index(depth + 1) > 0) return null
        const list = $from.node(depth)
        const first = $from.index(depth) === 0
        const last = $from.index(depth) === list.childCount - 1
        const { taskItem, taskList } = state.schema.nodes
        tr.delete(range.from, range.to)
        const start = $from.before(depth + 1)
        const end = start + tr.doc.nodeAt(start)!.nodeSize
        const task = taskList.create(null, taskItem.create({ checked: match[1] !== ' ' }))
        const around = new Slice(Fragment.from([...(first ? [] : [list.copy()]), task, ...(last ? [] : [list.copy()])]), first ? 0 : 1, last ? 0 : 1)
        // Only what is around the item's content changes, so the caret stays in it, also when Backspace undoes this.
        tr.step(new ReplaceAroundStep(first ? start - 1 : start, last ? end + 1 : end, start + 1, end - 1, around, first ? 2 : 3))
      },
    })]
  },
})

/**
 * A table pasted without a header row takes its first row as one, as a Markdown table always has one. TipTap would write
 * an empty header row above it. Cells pasted into a table stay as they are.
 */
const PastedTableHeader = Extension.create({
  name: 'pastedTableHeader',
  addProseMirrorPlugins() {
    const { table, tableHeader, tableRow } = this.editor.schema.nodes
    const withHeader = (content: Fragment): Fragment => {
      const nodes: ProseMirrorNode[] = []
      content.forEach((node) => {
        const row = node.type === table ? node.firstChild : null
        if (row?.type !== tableRow) { nodes.push(node.isTextblock ? node : node.copy(withHeader(node.content))); return }
        const cells: ProseMirrorNode[] = []
        row.forEach((cell) => { cells.push(tableHeader.create(cell.attrs, cell.content)) })
        const hasHeader = cells.some((_cell, index) => row.child(index).type === tableHeader)
        nodes.push(hasHeader ? node : node.copy(node.content.replaceChild(0, row.copy(Fragment.from(cells)))))
      })
      return Fragment.from(nodes)
    }
    return [new Plugin({
      props: {
        transformPasted: (slice, view) => {
          const { $from } = view.state.selection
          for (let depth = $from.depth; depth > 0; depth -= 1) if ($from.node(depth).type === table) return slice
          return new Slice(withHeader(slice.content), slice.openStart, slice.openEnd)
        },
      },
    })]
  },
})

/** Markdown nodes that GitLab renders; anything else makes the body unsuitable for rich editing. */
export function createRichMarkdownExtensions(placeholder?: string): Extensions {
  return [
    GitLabKit.configure({
      // Clicking must not navigate the desktop window; underline has no GitLab Markdown syntax.
      link: { autolink: true, openOnClick: false, shouldAutoLink: isLinkedByGitLab },
      underline: false,
      hardBreak: false,
      paragraph: false,
    }),
    GitLabHardBreak,
    GitLabParagraph,
    Markdown.configure({ marked: gitLabMarked }),
    LineEndFormats,
    SoftLineBreaks,
    TableKit,
    PastedTableHeader,
    TaskList,
    TaskItem.configure({ nested: true }),
    TypedTask,
    LabelledImage.configure({ inline: true }),
    ...(placeholder ? [Placeholder.configure({ placeholder })] : []),
  ]
}

/** Markdown produced by the editor, without the blank lines it leaves around blocks. */
export function getEditorMarkdown(editor: Editor): string {
  return plainCharacters(editor.markdown!.serialize(asWritten(editor.getJSON()))).replace(/^\n+/u, '').trimEnd()
}

// An editor on a detached element, which TipTap still mounts: injectCSS: false keeps its <style> out of the page (CSP).
let converter: Editor | null = null

/**
 * True when the rich editor can show `body` without changing how GitLab
 * renders it. Raw HTML, for example, is dropped by the editor.
 */
export function canEditAsRichText(body: string): boolean {
  if (!body.trim()) return true
  // GitLab-only syntax, such as an inline diff, would show as plain text.
  if (hasGitLabOnlySyntax(body)) return false
  converter ??= new Editor({ extensions: createRichMarkdownExtensions(), injectCSS: false })
  converter.commands.setContent(body, { contentType: 'markdown', emitUpdate: false })
  // The editor's parser reads some lists and blank lines differently from GitLab, and writes them back as they were.
  return isEquivalentMarkdown(body, getEditorMarkdown(converter)) && editorBlocks(converter.state.doc) === markdownBlocks(body)
}

/**
 * The editor's blocks, written as `markdownBlocks` writes them. Left out are the empty paragraph the editor keeps
 * after a last block that is not a paragraph, so the caret can go below it, and the one its list items must start
 * with, where an item is empty or starts with another block.
 */
function editorBlocks(node: ProseMirrorNode): string {
  const blocks: string[] = []
  node.forEach((child, _offset, index) => {
    const empty = child.type.name === 'paragraph' && !child.content.size
    if (empty && node.type.name === 'doc' && index === node.childCount - 1 && index > 0) return
    if (empty && (node.type.name === 'listItem' || node.type.name === 'taskItem') && index === 0) return
    // The editor's parser sometimes puts an item's text or image straight in the item; it shows as a paragraph.
    if (child.isInline) {
      if (index === 0 || !node.child(index - 1).isInline) blocks.push('p')
      return
    }
    const inner = () => editorBlocks(child)
    switch (child.type.name) {
      case 'paragraph': blocks.push('p'); break
      case 'heading': blocks.push(`h${String(child.attrs.level)}`); break
      case 'codeBlock': blocks.push('pre'); break
      case 'horizontalRule': blocks.push('hr'); break
      case 'table': blocks.push('table'); break
      case 'blockquote': blocks.push(`blockquote(${inner()})`); break
      case 'orderedList': blocks.push(`ol${String(child.attrs.start ?? 1)}(${inner()})`); break
      case 'bulletList': case 'taskList': blocks.push(`ul(${inner()})`); break
      case 'listItem': case 'taskItem': blocks.push(`li(${inner()})`); break
      default: blocks.push(child.type.name)
    }
  })
  return blocks.join(' ')
}

/**
 * Lines written with single newlines, as Markdown from the source input or GitLab is, share one paragraph.
 * Gives the selected lines paragraphs of their own, so a block format changes only them; with `eachLine`,
 * one per line, as the Markdown input puts a heading or list marker on each line.
 */
function isolateSelectedLines(editor: Editor, eachLine: boolean) {
  const { empty, from, to } = editor.state.selection
  const splits: number[] = []
  editor.state.doc.nodesBetween(from, to, (node, pos) => {
    if (!node.isTextblock) return true
    if (node.type.spec.code) return false
    const breaks = lineBreaks(node, pos)
    // A selection ending just after a line's newline leaves the next line out.
    const end = !empty && breaks.includes(to - 1) ? to - 1 : to
    const before = breaks.filter((at) => at < from).at(-1)
    const after = breaks.find((at) => at >= end)
    if (before !== undefined) splits.push(before)
    if (eachLine) splits.push(...breaks.filter((at) => at >= from && at < end))
    if (after !== undefined) splits.push(after)
    return false
  })
  if (splits.length) {
    const tr = editor.state.tr
    // From the end, so earlier positions stay where they were.
    for (const at of [...new Set(splits)].sort((a, b) => b - a)) tr.delete(at, at + 1).split(at)
    // A caret at the end of a line sits on its newline; it stays on that line, as does the end of a selection.
    const head = tr.mapping.map(from, empty ? -1 : 1)
    tr.setSelection(TextSelection.create(tr.doc, head, empty ? head : tr.mapping.map(to, -1)))
    editor.view.dispatch(tr)
  }
  excludeNextBlock(editor)
}

/** Positions of the newline characters and hard breaks in a textblock at `pos`; ProseMirror counts text in UTF-16 units. */
function lineBreaks(node: ProseMirrorNode, pos: number): number[] {
  const breaks: number[] = []
  node.forEach((child, offset) => {
    const at = pos + 1 + offset
    if (child.type.name === 'hardBreak') breaks.push(at)
    else if (child.isText) {
      const text = child.text ?? ''
      for (let index = text.indexOf('\n'); index >= 0; index = text.indexOf('\n', index + 1)) breaks.push(at + index)
    }
  })
  return breaks
}

/** A selection ending at the very start of a block, as after selecting a whole line, ends with the block before. */
function excludeNextBlock(editor: Editor) {
  const { $from, $to, empty } = editor.state.selection
  if (empty || $to.parentOffset > 0 || !$to.parent.isTextblock || $to.pos <= $from.pos + 1) return
  const end = Selection.findFrom(editor.state.doc.resolve($to.before()), -1, true)
  if (!end || end.to <= $from.pos) return
  editor.view.dispatch(editor.state.tr.setSelection(TextSelection.create(editor.state.doc, $from.pos, end.to)))
}

const LISTS = { bulletList: 'listItem', orderedList: 'listItem', taskList: 'taskItem' } as const

/**
 * TipTap changes the type of the whole list around the caret; as the Markdown input does, only the selected
 * items of a top-level list change. They leave the list first, and the format makes them a list of their own.
 */
function liftFromOtherList(editor: Editor, target: keyof typeof LISTS) {
  const { $from } = editor.state.selection
  const lists: { depth: number; name: keyof typeof LISTS }[] = []
  for (let depth = $from.depth; depth > 0; depth -= 1) {
    const name = $from.node(depth).type.name
    if (name in LISTS) lists.push({ depth, name: name as keyof typeof LISTS })
  }
  if (lists.length !== 1 || lists[0].name === target) return
  editor.chain().focus().liftListItem(LISTS[lists[0].name]).run()
}

/** Selected hard breaks become newlines, the only line breaks a code block keeps. */
function hardBreaksToNewlines(editor: Editor) {
  const { from, to } = editor.state.selection
  const breaks: number[] = []
  editor.state.doc.nodesBetween(from, to, (node, pos) => { if (node.type.name === 'hardBreak') breaks.push(pos) })
  if (!breaks.length) return
  const tr = editor.state.tr
  for (const at of breaks.reverse()) tr.replaceWith(at, at + 1, editor.state.schema.text('\n'))
  editor.view.dispatch(tr)
}

/** Several selected paragraphs become one code block with a line for each, as they show; false when they cannot. */
function joinAsCodeBlock(editor: Editor): boolean {
  const { doc, schema, selection: { $from, $to }, tr } = editor.state
  const range = $from.sameParent($to) ? null : $from.blockRange($to)
  if (!range?.parent.canReplaceWith(range.startIndex, range.endIndex, schema.nodes.codeBlock)) return false
  // A list or a table in the selection keeps its own blocks.
  for (let index = range.startIndex; index < range.endIndex; index += 1) if (!range.parent.child(index).isTextblock) return false
  const text = doc.textBetween(range.start, range.end, '\n', (leaf) => leaf.type.name === 'image' ? `![${String(leaf.attrs.alt ?? '')}](${String(leaf.attrs.src)})` : '')
  tr.replaceRangeWith(range.start, range.end, schema.nodes.codeBlock.create(null, text ? schema.text(text) : null))
  tr.setSelection(TextSelection.create(tr.doc, range.start + 1, range.start + 1 + text.length))
  editor.view.dispatch(tr.scrollIntoView())
  editor.commands.focus()
  return true
}

/** The text the rich editor shows from the start of `doc` to `to`, without block separators. */
export function richTextBefore(doc: ProseMirrorNode, to: number): string {
  return doc.textBetween(0, to, '', () => '')
}

/** The text the rich editor would show for `markdown`. */
export function shownText(markdown: string): string {
  converter ??= new Editor({ extensions: createRichMarkdownExtensions(), injectCSS: false })
  converter.commands.setContent(markdown, { contentType: 'markdown', emitUpdate: false })
  return richTextBefore(converter.state.doc, converter.state.doc.content.size)
}

/**
 * Pastes plain text as the Markdown it is saved as. Text goes on in the line it is pasted into, with that line's
 * formats, and only the paragraphs, lists and other blocks between its first and last line stand on their own.
 */
export function pasteMarkdown(editor: Editor, text: string) {
  const { state, view } = editor
  const { $from, $to, empty } = state.selection
  const line = text.replace(/\r?\n$/u, '')
  const marks = state.storedMarks ?? (empty ? $from.marks() : $from.marksAcross($to)) ?? []
  const insert = (slice: Slice) => { view.dispatch(state.tr.replaceSelection(slice).scrollIntoView().setMeta('paste', true)) }
  const single = !/[\r\n]/u.test(line)
  if (single && (!line.trim() || marks.some((mark) => mark.type.spec.code))) {
    insert(new Slice(Fragment.from(state.schema.text(line, marks)), 0, 0))
    return
  }
  const withinLine = single && $from.parent.isTextblock && $from.parent.content.size > 0
  // The parser drops the spaces around a line, and reads four before it as a code block.
  const parsed = state.schema.nodeFromJSON(editor.markdown!.parse(withinLine ? line.trim() : line)).content
  const first = parsed.firstChild
  const opensWithText = first?.type.name === 'paragraph'
  if (!first || (!opensWithText && parsed.lastChild?.type.name !== 'paragraph')) {
    editor.chain().focus().insertContent(text, { contentType: 'markdown' }).run()
    return
  }
  if (parsed.childCount === 1) {
    const nodes: ProseMirrorNode[] = []
    first.forEach((node) => { nodes.push(node.mark(node.marks.reduce((set, mark) => mark.addToSet(set), marks))) })
    if (withinLine) {
      const before = /^\s*/u.exec(line)![0]
      const after = /\s*$/u.exec(line)![0]
      if (before) nodes.unshift(state.schema.text(before, marks))
      if (after) nodes.push(state.schema.text(after, marks))
    }
    insert(new Slice(Fragment.from(nodes), 0, 0))
    return
  }
  insert(new Slice(parsed, opensWithText ? 1 : 0, parsed.lastChild?.type.name === 'paragraph' ? 1 : 0))
}

const LIST_FORMATS: Partial<Record<string, MarkdownFormat>> = { bulletList: 'bulletList', orderedList: 'numberedList', taskList: 'taskList' }

/** The toolbar formats of the selection, or of the text typed next at the caret, that pressing the button again removes. */
export function activeRichFormats(editor: Editor): MarkdownFormat[] {
  const formats: MarkdownFormat[] = []
  if (editor.isActive('heading', { level: 3 })) formats.push('heading')
  if (editor.isActive('bold')) formats.push('bold')
  if (editor.isActive('italic')) formats.push('italic')
  if (editor.isActive('strike')) formats.push('strikethrough')
  if (editor.isActive('blockquote')) formats.push('quote')
  if (editor.isActive('code') || editor.isActive('codeBlock')) formats.push('code')
  if (editor.isActive('link')) formats.push('link')
  const { $from } = editor.state.selection
  for (let depth = $from.depth; depth > 0; depth -= 1) {
    // The innermost list is the one the buttons change.
    const list = LIST_FORMATS[$from.node(depth).type.name]
    if (list) { formats.push(list); break }
  }
  return formats
}

/** Links the selected text to `href`, or adds the address itself at the caret. False for an address that cannot be a link. */
export function addRichLink(editor: Editor, href: string): boolean {
  if (!editor.can().setLink({ href })) return false
  const chain = editor.chain().focus()
  if (!editor.state.selection.empty) return chain.setLink({ href }).run()
  return chain.insertContent({ marks: [{ attrs: { href }, type: 'link' }], text: href, type: 'text' }).run()
}

/** Applies a toolbar format to the rich editor selection. A new link takes its address from `addRichLink`. */
export function applyRichFormat(editor: Editor, format: MarkdownFormat) {
  if (['heading', 'quote', 'bulletList', 'numberedList', 'taskList'].includes(format)) isolateSelectedLines(editor, format !== 'quote')
  if (format === 'bulletList' || format === 'taskList') liftFromOtherList(editor, format)
  if (format === 'numberedList') liftFromOtherList(editor, 'orderedList')
  const chain = editor.chain().focus()
  switch (format) {
    case 'heading': chain.toggleHeading({ level: 3 }).run(); return
    case 'bold': chain.toggleBold().run(); return
    case 'italic': chain.toggleItalic().run(); return
    case 'strikethrough': chain.toggleStrike().run(); return
    case 'quote': chain.toggleBlockquote().run(); return
    case 'bulletList': chain.toggleBulletList().run(); return
    case 'numberedList': chain.toggleOrderedList().run(); return
    case 'taskList': chain.toggleTaskList().run(); return
    case 'table': chain.insertTable({ cols: 2, rows: 3, withHeaderRow: true }).run(); return
    case 'code': {
      const { $from, $to, empty, from, to } = editor.state.selection
      const multiline = !empty && lineBreaks($from.parent, $from.before()).some((at) => at >= from && at < to)
      const block = editor.isActive('codeBlock') || !$from.sameParent($to) || multiline || (empty && $from.parent.content.size === 0)
      if (block) {
        // The selected lines become one code block, without the lines around them.
        if (!editor.isActive('codeBlock')) {
          isolateSelectedLines(editor, false)
          hardBreaksToNewlines(editor)
          if (joinAsCodeBlock(editor)) return
        }
        editor.chain().focus().toggleCodeBlock().run()
      } else chain.toggleCode().run()
      return
    }
    case 'link': if (editor.isActive('link')) chain.extendMarkRange('link').unsetLink().run()
  }
}
