import { Extension } from '@tiptap/core'
import { Mark, type ResolvedPos } from '@tiptap/pm/model'
import { type EditorState, Plugin, PluginKey, TextSelection, type Transaction } from '@tiptap/pm/state'

/** The formats a new line takes over. Inline code and links end with their line. */
const CARRIED: ReadonlySet<string> = new Set(['bold', 'italic', 'strike'])

/** The formats chosen for text typed at `pos`, the end of a line. */
interface LineEnd { marks: readonly Mark[]; pos: number }
interface LineEnds {
  ends: readonly LineEnd[]
  /** The ends from before each undone change, for redoing it. */
  undone: readonly (readonly LineEnd[])[]
}

const lineEndFormatsKey = new PluginKey<LineEnds>('lineEndFormats')

const isLineEnd = ($pos: ResolvedPos) =>
  $pos.parent.isTextblock && !$pos.parent.type.spec.code && (!$pos.nodeAfter || $pos.nodeAfter.type.name === 'hardBreak')

const isBlankLine = ($pos: ResolvedPos) => isLineEnd($pos) && (!$pos.nodeBefore || $pos.nodeBefore.type.name === 'hardBreak')

const caretOf = (state: EditorState) => state.selection instanceof TextSelection ? state.selection.$cursor : null

/** The formats the next typed character gets. */
const nextMarks = (state: EditorState, $caret: ResolvedPos) => state.storedMarks ?? $caret.marks()

/** What prosemirror-history says of a transaction that undoes or redoes. */
const historyMeta = (tr: Transaction) => tr.getMeta('history$') as { redo: boolean } | undefined

function followLineEnds(tr: Transaction, previous: LineEnds, state: EditorState): LineEnds {
  let { ends, undone } = previous
  if (tr.docChanged) {
    const history = historyMeta(tr)
    if (history?.redo && undone.length) {
      ends = undone.at(-1)!
      undone = undone.slice(0, -1)
    } else {
      undone = history ? [...undone, ends] : []
      ends = ends.flatMap((end) => {
        const { deletedAcross, deletedBefore, pos } = tr.mapping.mapResult(end.pos, -1)
        // Changing a block's type replaces its start, which also counts as deleted before an empty line's caret.
        // Anywhere but at a block's start, the line was joined to the one before, whose own formats count.
        return deletedAcross || (deletedBefore && tr.doc.resolve(pos).parentOffset > 0) ? [] : [{ ...end, pos }]
      })
    }
    ends = ends.filter(({ pos }) => pos <= tr.doc.content.size && isLineEnd(tr.doc.resolve(pos)))
  }
  const $caret = caretOf(state)
  if (!$caret || !state.storedMarks || !isLineEnd($caret)) return ends === previous.ends && undone === previous.undone ? previous : { ends, undone }
  const marks = state.storedMarks
  const others = ends.filter(({ pos }) => pos !== $caret.pos)
  return { ends: Mark.sameSet(marks, $caret.marks()) ? others : [...others, { marks, pos: $caret.pos }], undone }
}

/**
 * The formats for an empty line that a change left the caret on, from the line the caret was on: the same line, whose
 * text the change took away, as the `- ` that makes a list item, or an empty one, as Enter in a nested list puts a new
 * item in its place. Text set from outside, such as a comment box cleared after posting, starts plain.
 */
function formatsFromLineBefore(transactions: readonly Transaction[], before: EditorState, $caret: ResolvedPos): readonly Mark[] | null {
  const $before = caretOf(before)
  if (!$before || !isBlankLine($caret) || transactions.some(historyMeta)) return null
  const carried = nextMarks(before, $before).filter((mark) => CARRIED.has(mark.type.name))
  // TipTap's setContent always sets this, to true or false.
  if (transactions.some((tr) => tr.getMeta('preventUpdate') !== undefined)) return null
  if (isBlankLine($before)) return carried
  let start = $before.start()
  for (const tr of transactions) {
    const mapped = tr.mapping.mapResult(start, -1)
    if (mapped.deletedAcross) return null
    start = mapped.pos
  }
  return start === $caret.pos ? carried : null
}

/**
 * Keeps the formats chosen at the end of a line. ProseMirror forgets them once the caret moves or the document
 * changes, so an empty line below bold text would start bold or plain depending on how the caret came to it.
 * On an empty line, Backspace first drops the formats and leaves the line; the next one goes back as usual.
 */
export const LineEndFormats = Extension.create({
  name: 'lineEndFormats',
  // Ahead of the Backspace of lists and of the base keymap.
  priority: 102,
  addKeyboardShortcuts() {
    const dropFormats = () => {
      const { state, view } = this.editor
      const $caret = caretOf(state)
      if (!$caret || !isBlankLine($caret) || !nextMarks(state, $caret).length) return false
      view.dispatch(state.tr.setStoredMarks([]))
      return true
    }
    return { Backspace: dropFormats, 'Shift-Backspace': dropFormats }
  },
  addProseMirrorPlugins() {
    return [new Plugin<LineEnds>({
      key: lineEndFormatsKey,
      state: {
        init: () => ({ ends: [], undone: [] }),
        apply: (tr, previous, _before, state) => followLineEnds(tr, previous, state),
      },
      appendTransaction: (transactions, before, state) => {
        const $caret = caretOf(state)
        if (!$caret || state.storedMarks) return null
        const kept = lineEndFormatsKey.getState(state)?.ends.find(({ pos }) => pos === $caret.pos)?.marks
          ?? (transactions.some((tr) => tr.docChanged) ? formatsFromLineBefore(transactions, before, $caret) : null)
        return kept && !Mark.sameSet(kept, $caret.marks()) ? state.tr.setStoredMarks(kept) : null
      },
    })]
  },
})
