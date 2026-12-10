/**
 * Reads whose answer GitLab sent but the local store could not save (a full disk,
 * the store's size limit). The screen still shows them; one notice tells the user.
 */
const listeners = new Set<() => void>()

export function reportSaveFailure(): void {
  for (const listener of listeners) listener()
}

export function onSaveFailure(listener: () => void): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}
