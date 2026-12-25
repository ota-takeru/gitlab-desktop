import type { MarkdownEditorMode } from '../app/preferences/editor'

export interface KeptCaret { anchor: number; focused: boolean; head: number; mode: MarkdownEditorMode }
export class EditorSession {
  selection?: KeptCaret
  mode?: MarkdownEditorMode
  /** The reader closed the editor. Opening it again is to go on writing, so it takes the focus then. */
  closed = false

  selectMode(mode: MarkdownEditorMode) {
    this.mode = mode
  }

  close() {
    this.closed = true
  }
}

// A relayout can reattach immediately. Restore the selection on a later visit too,
// but only transfer focus as part of the original layout change, or after the reader closed the editor.
export function keepCaret(session: EditorSession, selection: KeptCaret) {
  session.selection = selection
  queueMicrotask(() => {
    if (session.selection === selection) session.selection = { ...selection, focused: session.closed }
  })
}

export function takeCaret(session: EditorSession | undefined, mode: MarkdownEditorMode) {
  const selection = session?.selection
  if (session) {
    session.selection = undefined
    session.closed = false
  }
  return selection?.mode === mode ? selection : null
}
