import { invoke } from '@tauri-apps/api/core'

import { isTauri } from './runtime'

export interface LocalDraft {
  body: string
  updatedAt: number
}

export async function getLocalDraft(sessionId: string, key: string): Promise<LocalDraft | null> {
  if (!isTauri()) return null
  return invoke<LocalDraft | null>('get_local_draft', { sessionId, key })
}

/** An unsent comment with the key that names where it was written. */
export interface KeyedLocalDraft extends LocalDraft {
  key: string
}

/** Every unsent comment kept for one MR, on any version of it. */
export async function listLocalDrafts(sessionId: string, projectId: string, iid: string): Promise<KeyedLocalDraft[]> {
  if (!isTauri()) return []
  return invoke<KeyedLocalDraft[]>('list_local_drafts', { sessionId, projectId, iid })
}

export async function setLocalDraft(sessionId: string, key: string, body: string): Promise<void> {
  if (!isTauri()) return
  await invoke<void>('set_local_draft', { sessionId, key, body })
}

export async function clearLocalDrafts(sessionId: string): Promise<void> {
  if (!isTauri()) return
  await invoke<void>('clear_local_drafts', { sessionId })
}
