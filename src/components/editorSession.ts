import { EditorSession } from './editorSelection'
import { useSyncExternalStore, type SetStateAction } from 'react'
import type { GitLabSession } from '../types/gitlab'
import { useWriteSafety } from './useAction'

type Edit = { body: string; expected: string; editorSession?: EditorSession }
type Target = { mr: { instanceUrl: string; userId: string; projectId: string; iid: string }; kind: 'description' | 'mergeMessage' | 'squashMessage' | 'title' }
// What holds the window while an edit is open; windowSafety.ts names these to the user.
const safetyKeys: Record<Target['kind'], string> = { description: 'description-edit', mergeMessage: 'merge-message', squashMessage: 'squash-message', title: 'title-edit' }
const edits = new Map<string, { edit: Edit; release: () => void }>()
const listeners = new Set<() => void>()
function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

/** Keep the uploaded link only while the original description edit still exists. */
export function appendToDescription(session: EditorSession | undefined, markdown: string) {
  if (!session) return
  for (const item of edits.values()) {
    if (item.edit.editorSession !== session) continue
    const { body } = item.edit
    item.edit = { ...item.edit, body: body ? body + '\n' + markdown : markdown }
    listeners.forEach(notify => notify())
    return
  }
}

export function clearEditorSessions() {
  for (const item of edits.values()) item.release()
  edits.clear()
  listeners.forEach(notify => notify())
}

// Description, title and merge message are private, in-memory edits. They survive detaching an editor.
function useEdit(session: GitLabSession | null, projectId: string, iid: string, kind: Target['kind']) {
  const target: Target = { mr: { instanceUrl: session?.instanceUrl ?? '', userId: session?.user.id ?? '', projectId, iid }, kind }
  const key = JSON.stringify(target)
  const setUnsafe = useWriteSafety(`${safetyKeys[kind]}:${session?.id ?? 'none'}:${projectId}:${iid}`)
  const current = useSyncExternalStore(subscribe, () => edits.get(key)?.edit ?? null)
  const update = (next: SetStateAction<Edit | null>) => {
    const edit = typeof next === 'function' ? next(edits.get(key)?.edit ?? null) : next
    const previous = edits.get(key)
    if (edit) {
      const editorSession = previous?.edit.editorSession ?? new EditorSession()
      const release = previous?.release ?? (() => setUnsafe(false))
      edits.set(key, { edit: { ...edit, editorSession }, release })
      if (!previous) setUnsafe(true)
    } else {
      previous?.release()
      edits.delete(key)
    }
    listeners.forEach(notify => notify())
  }
  return [current, update] as const
}

export function useDescriptionEdit(session: GitLabSession | null, projectId: string, iid: string) {
  return useEdit(session, projectId, iid, 'description')
}

/** The title without its Draft prefix, which the Draft tag and its own button stand for. */
export function useTitleEdit(session: GitLabSession | null, projectId: string, iid: string) {
  return useEdit(session, projectId, iid, 'title')
}

export function useMergeMessage(session: GitLabSession | null, projectId: string, iid: string, kind: 'mergeMessage' | 'squashMessage' = 'mergeMessage') {
  const [edit, update] = useEdit(session, projectId, iid, kind)
  return { body: edit?.body ?? '', change: (body: string) => update(body ? { body, expected: '' } : null), discard: () => update(null) }
}
