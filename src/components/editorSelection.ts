import type { MarkdownEditorMode } from '../app/preferences/editor'

export interface KeptCaret { anchor: number; focused: boolean; head: number; mode: MarkdownEditorMode }
export class EditorSession {
  selection?: KeptCaret
  mode?: MarkdownEditorMode

  selectMode(mode: MarkdownEditorMode) {
    this.mode = mode
  }
}

// A relayout can reattach immediately. Restore the selection on a later visit too,
// but only transfer focus as part of the original layout change.
export function keepCaret(session: EditorSession, selection: KeptCaret) {
  session.selection = selection
  queueMicrotask(() => {
    if (session.selection === selection) session.selection = { ...selection, focused: false }
  })
}

export function takeCaret(session: EditorSession | undefined, mode: MarkdownEditorMode) {
  const selection = session?.selection
  if (session) session.selection = undefined
  return selection?.mode === mode ? selection : null
}
