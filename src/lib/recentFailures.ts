import { useSyncExternalStore } from 'react'

import type { GitLabCommandError } from '../types/gitlab'

/** A failed request or save, for finding out why it failed. */
export interface RecentFailure {
  id: number
  message: string
  /** The technical reason, such as an HTTP status or a refused certificate. */
  detail: string
  /** When it last happened. */
  at: string
  /** How many times in a row. */
  count: number
}

const KEPT = 20

let failures: readonly RecentFailure[] = []
let nextId = 1
const listeners = new Set<() => void>()

function publish(next: readonly RecentFailure[]): void {
  failures = next
  listeners.forEach((listener) => listener())
}

/** Keeps a failure that has a technical reason, newest first; the same one again only counts up. In memory only. */
export function noteFailure({ detail, message }: Pick<GitLabCommandError, 'detail' | 'message'>): void {
  if (!detail) return
  const at = new Date().toISOString()
  const [last, ...older] = failures
  if (last?.detail === detail && last.message === message) publish([{ ...last, at, count: last.count + 1 }, ...older])
  else publish([{ at, count: 1, detail, id: nextId++, message }, ...failures].slice(0, KEPT))
}

export function clearRecentFailures(): void {
  if (failures.length) publish([])
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

export function useRecentFailures(): readonly RecentFailure[] {
  return useSyncExternalStore(subscribe, () => failures)
}
