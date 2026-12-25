import { EditorSession } from './editorSelection'
import { useEffect, useState, useSyncExternalStore } from 'react'

import { getLocalDraft, setLocalDraft } from '../lib/localDrafts'
import { isTauri } from '../lib/runtime'
import type { GitLabSession, Position } from '../types/gitlab'
import { useWriteSafety } from './useAction'
import { clearEditorSessions } from './editorSession'
import { translate } from '../i18n/i18n'

const MAX_COMPOSER_BUFFERS = 100
const MAX_COMPOSER_BODY_LENGTH = 64 * 1024
const MAX_COMPOSER_KEY_LENGTH = 4096
const COMPOSER_SAVE_DEBOUNCE_MS = 500

export type ComposerPersistenceStatus = 'memory' | 'hydrating' | 'saving' | 'saved' | 'error'

interface BufferEntry {
  editorSession: EditorSession
  bufferKey: string
  backendKey: string
  moving?: boolean
  body: string
  error: string | null
  generation: number
  hydratedSessionId: string | null
  hydrationSessionId: string | null
  listeners: Set<() => void>
  persistFailed: boolean
  queue: Promise<boolean>
  resetTimer: ReturnType<typeof globalThis.setTimeout> | undefined
  revision: number
  sessionId: string | null
  setUnsafe?: (unsafe: boolean) => void
  status: ComposerPersistenceStatus
  /** The text differs from what is known to be on disk. */
  unsaved: boolean
}

/** An MR that holds unsent text, named for the close confirmation. */
export interface ComposerTarget {
  projectId: string
  iid: string
  projectPath?: string
  title?: string
  /** Which inputs of the MR hold the text, e.g. 「返信」 or 「行コメント（src/a.ts:12）」. */
  inputs: string[]
}

const MAX_COMPOSER_TARGET_LABELS = 200

const composerBuffers = new Map<string, BufferEntry>()
/** Titles of opened MRs by account and MR, since buffer keys only hold their ids. */
const composerTargetLabels = new Map<string, { projectPath: string; title: string }>()
/** Inputs emptied since the store was last cleared, so a list read from the device before does not show their text. */
const emptiedInputs = new Set<string>()
const composerStoreListeners = new Set<() => void>()
let composerStoreGeneration = 0
let retainedComposerUnsafe = false

export function subscribeComposerStore(listener: () => void): () => void {
  composerStoreListeners.add(listener)
  return () => composerStoreListeners.delete(listener)
}

function getRetainedComposerUnsafeSnapshot(): boolean {
  return retainedComposerUnsafe
}

/**
 * Read the retained composer state independently of the React safety context.
 *
 * Composer entries intentionally outlive their mounted editor while navigating
 * between routes. Keeping this subscription at module scope lets the close and
 * update guards recover the state after an error-boundary/provider remount.
 */
export function useRetainedComposerUnsafe(): boolean {
  return useSyncExternalStore(
    subscribeComposerStore,
    getRetainedComposerUnsafeSnapshot,
    getRetainedComposerUnsafeSnapshot,
  )
}

export function createComposerBufferKey(
  session: GitLabSession | null,
  projectId: string,
  iid: string,
  replyId: string,
  position?: Position,
): string {
  return JSON.stringify({
    account: { instanceUrl: session?.instanceUrl ?? '', userId: session?.user.id ?? '' },
    iid,
    position: position ? {
      baseSha: position.baseSha,
      headSha: position.headSha,
      newLine: position.newLine ?? null,
      newPath: position.newPath,
      oldLine: position.oldLine ?? null,
      oldPath: position.oldPath,
      positionType: position.positionType,
      startSha: position.startSha,
    } : null,
    projectId,
    replyId,
  })
}

/** Return the stable native-storage target without the account partition. */
export function createComposerBackendKey(bufferKey: string): string {
  try {
    const parsed = JSON.parse(bufferKey) as unknown
    if (!isRecord(parsed) || !Object.prototype.hasOwnProperty.call(parsed, 'account')) return bufferKey
    return JSON.stringify(Object.fromEntries(Object.entries(parsed).filter(([key]) => key !== 'account')))
  } catch {
    // Tests and callers may use opaque non-JSON keys for memory-only buffers.
    return bufferKey
  }
}

/** The versions an MR's diff is between; a line comment belongs to the versions it was written on. */
export type DiffVersions = Pick<Position, 'baseSha' | 'headSha' | 'startSha'>

/** Unsent text on a line of a diff, under the key of its input. */
export interface LineCommentText {
  body: string
  key: string
  position: Position
}

/** The key of the input whose saved text the native side lists under `backendKey`. */
export function composerBufferKeyOf(session: GitLabSession, backendKey: string): string {
  const target = JSON.parse(backendKey) as Record<string, unknown>
  return JSON.stringify({ account: { instanceUrl: session.instanceUrl, userId: session.user.id }, ...target })
}

/** The line a new line comment's input is on, or null for any other input. */
export function lineCommentPosition(key: string): Position | null {
  return parseLineComment(key)?.position ?? null
}

function parseLineComment(key: string): { position: Position; target: Record<string, unknown> } | null {
  let target: unknown
  try {
    target = JSON.parse(key)
  } catch {
    return null
  }
  if (!isRecord(target) || target.replyId !== 'new' || !isRecord(target.position)) return null
  const { baseSha, headSha, newLine, newPath, oldLine, oldPath, positionType, startSha } = target.position
  if (typeof baseSha !== 'string' || typeof headSha !== 'string' || typeof startSha !== 'string' || typeof newPath !== 'string' || typeof oldPath !== 'string') return null
  return {
    position: {
      baseSha, headSha, newPath, oldPath, startSha,
      positionType: positionType === 'file' ? 'file' : 'text',
      ...(typeof newLine === 'number' ? { newLine } : {}),
      ...(typeof oldLine === 'number' ? { oldLine } : {}),
    },
    target,
  }
}

export function isOnVersions(position: Position, versions: DiffVersions): boolean {
  return position.baseSha === versions.baseSha && position.headSha === versions.headSha && position.startSha === versions.startSha
}

/**
 * What the inputs of this run hold for an MR's lines of other versions than `versions`, as JSON so that
 * useSyncExternalStore compares it by value: typing in any other input leaves it as it was.
 */
export function outdatedLineCommentsSnapshot(session: GitLabSession, projectId: string, iid: string, versions: DiffVersions): string {
  const outdated = (key: string) => {
    const line = parseLineComment(key)
    return Boolean(line && line.target.projectId === projectId && line.target.iid === iid && isRecord(line.target.account)
      && line.target.account.instanceUrl === session.instanceUrl && line.target.account.userId === session.user.id && !isOnVersions(line.position, versions))
  }
  const kept = [...composerBuffers.values()].filter((entry) => entry.body && outdated(entry.bufferKey)).map((entry) => [entry.bufferKey, entry.body])
  return JSON.stringify({ emptied: [...emptiedInputs].filter(outdated), kept })
}

/** What an input of this run holds: '' once it was emptied, null when only the device's copy can tell. */
export function composerBufferText(bufferKey: string): string | null {
  return composerBuffers.get(bufferKey)?.body || (emptiedInputs.has(bufferKey) ? '' : null)
}

/** Changes when all inputs are cleared, after which a list read from the device before is out of date. */
export function getComposerStoreGeneration(): number {
  return composerStoreGeneration
}

/** Remember how an opened MR is named, so the close confirmation can list it. */
export function rememberComposerTarget(session: GitLabSession | null, projectId: string, iid: string, label: { projectPath: string; title: string }): void {
  const key = composerTargetLabelKey(session?.instanceUrl ?? '', projectId, iid)
  composerTargetLabels.delete(key)
  composerTargetLabels.set(key, label)
  if (composerTargetLabels.size > MAX_COMPOSER_TARGET_LABELS) composerTargetLabels.delete(composerTargetLabels.keys().next().value!)
}

/** The MRs whose inputs or edits hold text not yet sent, in the order they were first written. */
export function listUnsafeComposerTargets(): ComposerTarget[] {
  const targets = new Map<string, ComposerTarget>()
  for (const [bufferKey, entry] of composerBuffers) {
    if (!entry.body) continue
    let parsed: unknown
    try {
      parsed = JSON.parse(bufferKey)
    } catch {
      continue
    }
    if (!isRecord(parsed) || typeof parsed.projectId !== 'string' || typeof parsed.iid !== 'string') continue
    const instanceUrl = isRecord(parsed.account) && typeof parsed.account.instanceUrl === 'string' ? parsed.account.instanceUrl : ''
    const key = composerTargetLabelKey(instanceUrl, parsed.projectId, parsed.iid)
    const target = targets.get(key) ?? { iid: parsed.iid, inputs: [], projectId: parsed.projectId, ...composerTargetLabels.get(key) }
    const input = composerInputName(parsed.replyId, parsed.position)
    if (!target.inputs.includes(input)) target.inputs.push(input)
    targets.set(key, target)
  }
  return [...targets.values()]
}

/** What an input of an MR is, from its buffer key: the screen's own name for it. */
function composerInputName(replyId: unknown, position: unknown): string {
  if (typeof replyId === 'string' && replyId.startsWith('edit:')) return translate('review.input.editComment')
  if (typeof replyId === 'string' && replyId.startsWith('draft-edit:')) return translate('review.input.editDraft')
  if (replyId !== 'new' && replyId !== '') return translate('review.input.reply')
  if (!isRecord(position)) return translate('review.input.newComment')
  const path = typeof position.newPath === 'string' && position.newPath ? position.newPath : typeof position.oldPath === 'string' ? position.oldPath : ''
  const line = typeof position.newLine === 'number' ? position.newLine : typeof position.oldLine === 'number' ? position.oldLine : null
  return path ? translate('review.input.lineCommentAt', { location: `${path}${line === null ? '' : `:${line}`}` }) : translate('review.input.lineComment')
}

/** The name remembered for an MR on any account, for screens that know only its IDs. */
export function composerTargetName(projectId: string, iid: string): { projectPath?: string; title?: string } {
  for (const [key, label] of composerTargetLabels) {
    const [, labelProject, labelIid] = JSON.parse(key) as [string, string, string]
    if (labelProject === projectId && labelIid === iid) return label
  }
  return {}
}

/**
 * Empties every input holding text and removes its saved copy, for 「保存せずに終了」.
 * Results of writes are kept elsewhere and never discarded here.
 */
export async function discardComposerBuffers(): Promise<boolean> {
  clearEditorSessions()
  for (const [bufferKey, entry] of composerBuffers) if (entry.body) setComposerBody(bufferKey, '')
  return flushComposerBuffers()
}

function composerTargetLabelKey(instanceUrl: string, projectId: string, iid: string): string {
  return JSON.stringify([instanceUrl, projectId, iid])
}

/** Empty one input, such as the kept edit of a draft that was deleted. */
export function clearComposerBuffer(bufferKey: string): boolean {
  return composerBuffers.has(bufferKey) ? setComposerBody(bufferKey, '') : true
}

/** Clear all private in-memory review text when the user explicitly logs out. */
export function clearComposerBufferStore(): void {
  clearEditorSessions()
  clearCommentBuffers()
}

/** Settings can discard local comments without discarding edits to the MR itself. */
export function clearCommentBuffers(): void {
  composerTargetLabels.clear()
  emptiedInputs.clear()
  composerStoreGeneration += 1
  const entries = [...composerBuffers.entries()]
  for (const [key, entry] of entries) {
    if (entry.resetTimer !== undefined) globalThis.clearTimeout(entry.resetTimer)
    entry.resetTimer = undefined
    entry.editorSession = new EditorSession()
    entry.generation = composerStoreGeneration
    entry.body = ''
    entry.error = null
    entry.hydratedSessionId = null
    entry.hydrationSessionId = null
    entry.persistFailed = false
    entry.revision += 1
    entry.sessionId = null
    entry.status = 'memory'
    entry.unsaved = false
    if (entry.listeners.size === 0) {
      syncSafety(entry)
      composerBuffers.delete(key)
    } else {
      // Keep subscribed entries in place so a mounted composer remains wired
      // to the store after its contents are cleared.
      notify(entry)
    }
  }
  notifyComposerStore()
}

/** A post only depends on its own text. Closing or discarding still waits for every save. */
export async function flushComposerBuffers(bufferKey?: string): Promise<boolean> {
  const target = bufferKey === undefined ? undefined : composerBuffers.get(bufferKey)
  if (bufferKey !== undefined && !target) return false
  const entries = target ? [target] : [...composerBuffers.values()]
  for (const entry of entries) flushEntryTimer(entry)

  const results = await Promise.all(entries.map((entry) => entry.queue))
  // Text typed while no session could save it is only in memory, though no save failed.
  return results.every(Boolean) && entries.every((entry) => !entry.persistFailed && !(isTauri() && entry.body && entry.unsaved))
}

export function useComposerBuffer(bufferKey: string, sessionId: string | null = null) {
  const [, forceUpdate] = useState(0)
  const setUnsafe = useWriteSafety(`composer:${bufferKey}`)
  const entry = getOrCreateEntry(bufferKey)

  useEffect(() => {
    // Activity reconnects the same editor's effects on reveal. Reuse its empty
    // read only when no other editor took the key and the account is unchanged.
    if (!composerBuffers.has(bufferKey) && entry.generation === composerStoreGeneration && entry.status === 'saved' && !entry.body && entry.sessionId === sessionId) {
      composerBuffers.set(bufferKey, entry)
    }
    const current = getOrCreateEntry(bufferKey)
    const listener = () => forceUpdate((value) => value + 1)
    current.listeners.add(listener)
    current.setUnsafe = setUnsafe
    updateSession(current, sessionId)
    syncSafety(current)
    listener()
    void hydrateEntry(current, sessionId)

    return () => {
      current.listeners.delete(listener)
      // The guard key outlives the editor, so a save or hydration that ends
      // after unmount must still be able to release it.
      // Keep the entry and its debounce timer alive across route/unmount
      // changes. The updater guard intentionally remains active for retained
      // text until an explicit clear or a successful deletion.
      releaseEmptyEntry(current)
    }
  }, [bufferKey, entry, forceUpdate, sessionId, setUnsafe])

  const change = (nextBody: string): boolean => setComposerBody(bufferKey, nextBody)

  /** Empties the input and returns what it held, so the caller can offer an undo. */
  const discard = (): string => {
    const previous = getOrCreateEntry(bufferKey).body
    change('')
    return previous
  }

  return {
    body: entry.body,
    editorSession: entry.editorSession,
    change,
    discard,
    error: entry.error,
    persistenceStatus: entry.status,
  }
}

/**
 * Append text to a retained buffer whose editor may have been unmounted, such
 * as an attachment link that finished uploading after the user moved away.
 * An input that was empty has left the store, so `sessionId` says where its text is saved.
 */
export function appendComposerBuffer(bufferKey: string, text: string, sessionId: string | null = null): boolean {
  const entry = getOrCreateEntry(bufferKey)
  entry.sessionId ??= sessionId
  const current = entry.body
  const separator = current && !current.endsWith('\n') ? '\n' : ''
  return setComposerBody(bufferKey, `${current}${separator}${text}`)
}

/**
 * Puts discarded text back. Text typed since the discard is kept, with the
 * restored text after it, so an undo never overwrites newer input.
 */
export function restoreComposerBuffer(bufferKey: string, text: string, sessionId: string | null = null): boolean {
  return text ? appendComposerBuffer(bufferKey, text, sessionId) : true
}

/** Removes the text that was posted. What was added to the input while it was being sent stays. */
export function removeSentText(bufferKey: string, sent: string): boolean {
  const body = composerBuffers.get(bufferKey)?.body.trim() ?? ''
  if (body === sent) return clearComposerBuffer(bufferKey)
  return body.startsWith(`${sent}\n`) ? setComposerBody(bufferKey, body.slice(sent.length).trimStart()) : true
}

/**
 * Moves the text of one input to another, such as a line comment whose last
 * line moved when more lines were chosen. Text already in the target is kept first.
 */
export async function moveComposerBuffer(fromKey: string, toKey: string): Promise<boolean> {
  const source = composerBuffers.get(fromKey)
  if (!source?.body || fromKey === toKey) return true
  const target = getOrCreateEntry(toKey)
  if (source.moving || target.moving || target.hydrationSessionId) return false
  const { sessionId, generation, revision } = source
  const unchanged = () => isActiveEntry(source, generation) && source.sessionId === sessionId && source.revision === revision
  source.moving = target.moving = true
  try {
    // A line not opened since restart can already have text on disk.
    updateSession(target, sessionId)
    if (canPersist(source) || canPersist(target)) {
      if (!canPersist(target)) return false
      await hydrateEntry(target, sessionId)
      if (!unchanged() || !isActiveEntry(target, generation) || target.hydratedSessionId !== sessionId || target.status === 'error' && !target.persistFailed) return false
    }
    const previous = target.body
    if (!restoreComposerBuffer(toKey, source.body)) return false
    if (canPersist(target)) {
      const movedRevision = target.revision
      const saved = await flushComposerBuffers(toKey)
      if (!isActiveEntry(target, generation) || target.revision !== movedRevision) return false
      if (!saved) {
        // Retrying the move must not append a second copy of the source.
        target.body = previous
        notify(target)
        return false
      }
      if (!unchanged()) return false
    }
    return setComposerBody(fromKey, '')
  } finally {
    source.moving = target.moving = false
    releaseEmptyEntry(source)
    releaseEmptyEntry(target)
  }
}

/**
 * Moves text whose input may not have been opened since the app started, so it can be only on the device.
 * Returns false, with the text where it was, unless the other input has it.
 */
export async function moveSavedComposerBuffer(fromKey: string, toKey: string, sessionId: string | null): Promise<boolean> {
  const source = getOrCreateEntry(fromKey)
  updateSession(source, sessionId)
  await hydrateEntry(source, sessionId)
  if (!composerBuffers.get(fromKey)?.body || !await moveComposerBuffer(fromKey, toKey)) return false
  // The old copy is removed now rather than after the save delay, as it counts toward the limit.
  await flushComposerBuffers(fromKey)
  return true
}

/** Empties an input that may not have been opened since the app started, and its copy on the device. */
export async function discardSavedComposerBuffer(bufferKey: string, sessionId: string | null): Promise<boolean> {
  const entry = getOrCreateEntry(bufferKey)
  updateSession(entry, sessionId)
  setComposerBody(bufferKey, '')
  return composerBuffers.has(bufferKey) ? flushComposerBuffers(bufferKey) : true
}

/**
 * Sets the initial text of an input that starts from existing content, unless it already holds text.
 * Returns false while the kept text is still being read (checked on the store, not a render's
 * snapshot), so the caller seeds again once hydration has finished instead of overwriting it.
 */
export function seedComposerBuffer(bufferKey: string, text: string): boolean {
  const entry = composerBuffers.get(bufferKey)
  if (entry?.body) return true
  if (entry?.status === 'hydrating') return false
  return setComposerBody(bufferKey, text)
}

function setComposerBody(bufferKey: string, nextBody: string): boolean {
  const currentEntry = getOrCreateEntry(bufferKey)
  if (new TextEncoder().encode(nextBody).byteLength > MAX_COMPOSER_BODY_LENGTH) {
    currentEntry.error = translate('review.input.tooLong')
    notify(currentEntry)
    return false
  }
  if (!nextBody && !currentEntry.body && currentEntry.status === 'memory') {
    currentEntry.error = null
    notify(currentEntry)
    return true
  }
  if (nextBody && !currentEntry.body && countNonEmptyBuffers() >= MAX_COMPOSER_BUFFERS) {
    currentEntry.error = translate('review.input.tooMany')
    notify(currentEntry)
    return false
  }

  currentEntry.body = nextBody
  currentEntry.error = null
  currentEntry.persistFailed = false
  currentEntry.revision += 1
  currentEntry.unsaved = true
  if (nextBody) emptiedInputs.delete(bufferKey)
  else emptiedInputs.add(bufferKey)
  if (canPersist(currentEntry)) {
    currentEntry.status = 'saving'
    scheduleEntrySave(currentEntry)
  } else {
    currentEntry.status = 'memory'
  }
  notify(currentEntry)
  return true
}

function getOrCreateEntry(bufferKey: string): BufferEntry {
  const existing = composerBuffers.get(bufferKey)
  if (existing) return existing

  const entry: BufferEntry = {
    bufferKey,
    backendKey: createComposerBackendKey(bufferKey),
    editorSession: new EditorSession(),
    body: '',
    error: null,
    generation: composerStoreGeneration,
    hydratedSessionId: null,
    hydrationSessionId: null,
    listeners: new Set(),
    persistFailed: false,
    queue: Promise.resolve(true),
    resetTimer: undefined,
    revision: 0,
    sessionId: null,
    status: 'memory',
    unsaved: false,
  }
  composerBuffers.set(bufferKey, entry)
  return entry
}

function updateSession(entry: BufferEntry, sessionId: string | null): void {
  if (entry.sessionId === sessionId) return
  const wasPersisting = entry.status === 'saving'
  const hasBody = Boolean(entry.body)
  entry.sessionId = sessionId
  entry.hydratedSessionId = null
  entry.hydrationSessionId = null
  if (sessionId && isTauri()) {
    entry.status = 'hydrating'
    // Re-authentication replaces the native session id. Requeue the current
    // text against that session so a pending write cannot remain attached to
    // the expired session.
    if (hasBody || wasPersisting) scheduleEntrySave(entry)
  } else {
    if (entry.resetTimer !== undefined) globalThis.clearTimeout(entry.resetTimer)
    entry.resetTimer = undefined
    entry.status = 'memory'
  }
  notify(entry)
}

async function hydrateEntry(entry: BufferEntry, sessionId: string | null): Promise<void> {
  if (!sessionId || !isTauri()) return
  if (entry.hydratedSessionId === sessionId || entry.hydrationSessionId === sessionId) return

  entry.hydrationSessionId = sessionId
  const generation = entry.generation
  const revision = entry.revision
  const wasEmpty = !entry.body
  if (wasEmpty) {
    entry.status = 'hydrating'
    entry.error = null
    notify(entry)
  }

  try {
    const read = getLocalDraft(sessionId, entry.backendKey)
    // A save of text typed meanwhile waits, or it would replace what is still to be read.
    const settled = () => read.then(() => true, () => true)
    entry.queue = entry.queue.then(settled, settled)
    const draft = await read
    if (!isActiveEntry(entry, generation) || entry.sessionId !== sessionId) return
    entry.hydrationSessionId = null
    entry.hydratedSessionId = sessionId

    // Never let a late read overwrite text entered while hydration was in
    // flight, nor that text replace what was kept: the kept text goes after it.
    if (entry.revision !== revision && wasEmpty && entry.body && draft?.body && draft.body !== entry.body) {
      appendComposerBuffer(entry.bufferKey, draft.body)
      return
    }
    if (entry.revision === revision && draft?.body) {
      if (new TextEncoder().encode(draft.body).byteLength > MAX_COMPOSER_BODY_LENGTH) {
        entry.status = 'error'
        entry.error = translate('review.input.saveFailed')
      } else if (!entry.body && countNonEmptyBuffers() < MAX_COMPOSER_BUFFERS) {
        entry.body = draft.body
        entry.status = 'saved'
      } else if (!entry.body) {
        entry.status = 'error'
        entry.error = translate('review.input.tooMany')
      } else {
        entry.status = 'saved'
      }
    } else if (entry.revision === revision && entry.status === 'hydrating') {
      entry.status = 'saved'
    }
    notify(entry)
  } catch {
    if (!isActiveEntry(entry, generation) || entry.sessionId !== sessionId) return
    entry.hydrationSessionId = null
    entry.status = 'error'
    entry.error = translate('review.input.saveFailed')
    notify(entry)
  }
}

function scheduleEntrySave(entry: BufferEntry): void {
  if (entry.resetTimer !== undefined) globalThis.clearTimeout(entry.resetTimer)
  if (!canPersist(entry)) {
    entry.resetTimer = undefined
    return
  }
  entry.resetTimer = globalThis.setTimeout(() => {
    entry.resetTimer = undefined
    const sessionId = entry.sessionId
    if (!sessionId) return
    enqueuePersist(entry, sessionId, entry.body, entry.revision)
  }, COMPOSER_SAVE_DEBOUNCE_MS)
}

function flushEntryTimer(entry: BufferEntry): void {
  if (entry.resetTimer === undefined) return
  globalThis.clearTimeout(entry.resetTimer)
  entry.resetTimer = undefined
  const sessionId = entry.sessionId
  if (!sessionId || !canPersist(entry)) return
  enqueuePersist(entry, sessionId, entry.body, entry.revision)
}

function enqueuePersist(entry: BufferEntry, sessionId: string, body: string, revision: number): void {
  const generation = entry.generation
  const operation = async (): Promise<boolean> => {
    if (!isActiveEntry(entry, generation) || entry.sessionId !== sessionId) return true
    try {
      await setLocalDraft(sessionId, entry.backendKey, body)
      if (isActiveEntry(entry, generation) && entry.sessionId === sessionId && entry.revision === revision) {
        entry.status = 'saved'
        entry.error = null
        entry.persistFailed = false
        entry.unsaved = false
        notify(entry)
      }
      return true
    } catch {
      // The copy on the device is still there.
      if (!body) emptiedInputs.delete(entry.bufferKey)
      if (isActiveEntry(entry, generation) && entry.sessionId === sessionId && entry.revision === revision) {
        entry.status = 'error'
        entry.error = translate('review.input.saveFailed')
        entry.persistFailed = true
        notify(entry)
      }
      return false
    }
  }
  entry.queue = entry.queue.then(operation, operation)
}

function canPersist(entry: BufferEntry): boolean {
  return Boolean(entry.sessionId && isTauri() && isValidBackendKey(entry.backendKey))
}

function isValidBackendKey(key: string): boolean {
  const size = new TextEncoder().encode(key).byteLength
  return size > 0 && size <= MAX_COMPOSER_KEY_LENGTH
}

function isActiveEntry(entry: BufferEntry, generation: number): boolean {
  return entry.generation === generation && composerBuffers.get(entry.bufferKey) === entry
}

/** An editor can unmount before its read or its last deletion finishes. */
function releaseEmptyEntry(entry: BufferEntry): void {
  if (!entry.listeners.size && !entry.moving && !entry.hydrationSessionId && entry.resetTimer === undefined && !isEntryUnsafe(entry) && isActiveEntry(entry, entry.generation)) {
    composerBuffers.delete(entry.bufferKey)
  }
}

function countNonEmptyBuffers(): number {
  let count = 0
  for (const entry of composerBuffers.values()) if (entry.body) count += 1
  return count
}

function notify(entry: BufferEntry): void {
  syncSafety(entry)
  for (const listener of [...entry.listeners]) listener()
  releaseEmptyEntry(entry)
  notifyComposerStore()
}

function syncSafety(entry: BufferEntry): void {
  entry.setUnsafe?.(isEntryUnsafe(entry))
}

function notifyComposerStore(): void {
  retainedComposerUnsafe = [...composerBuffers.values()].some(isEntryUnsafe)
  for (const listener of [...composerStoreListeners]) listener()
}

function isEntryUnsafe(entry: BufferEntry): boolean {
  return Boolean(entry.body) || entry.status === 'saving' || entry.status === 'hydrating' || entry.persistFailed
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value))
}
