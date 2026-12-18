import { createPreference } from './store'

export type MarkdownEditorMode = 'rich' | 'source'
export const editorMode = createPreference<MarkdownEditorMode>('markdown-editor-mode', value => value === 'source' ? 'source' : 'rich', 'rich', { scope: 'device', legacy: 'gitlab-desktop.markdownEditorMode' })
