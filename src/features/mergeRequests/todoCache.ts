import type { QueryClient } from '@tanstack/react-query'
import { useMemo } from 'react'

import { type NotifyOptions } from '../../components/Feedback'
import { translate } from '../../i18n/i18n'
import type { GitLabSnapshot, GitLabTodo, TodosQuery } from '../../types/gitlab'
import type { MrRef } from '../shared/personalWorkspace'
import { runGitLabMutation } from '../shared/useGitLabMutation'
import { useStoreInTransition } from '../shared/useStoreInTransition'
import { useQueryCacheSubscription } from '../shared/useQueryCacheSubscription'
import { ACTIVITY_DAYS, todoNoteId } from './activityFeed'

interface LoadedTodos {
  snapshot: GitLabSnapshot<GitLabTodo[]> | null
}

/**
 * GitLab's To-Dos about one event (a mention, a failed pipeline, a request to review...) are the notifications.
 * Being assigned is a standing state that the MR list's tabs already show. A request to review is one too once it is
 * old: its To-Do stays until the MR closes, so it is a notification only for as long as the other events are.
 */
export function isNotificationTodo(todo: GitLabTodo): boolean {
  if (todo.actionName === 'review_requested') return Date.parse(todo.createdAt) > Date.now() - ACTIVITY_DAYS * 24 * 60 * 60_000
  return todo.actionName !== 'assigned'
}

/** What tells whether an event of an MR is read on this device, of the personal workspace. */
export interface ReadState {
  isActivityRead: (ref: MrRef, createdAt: string, commentId: string | null) => boolean
}

/**
 * Whether a pending notification is still to be read. One about a comment is read with the comment. Any other is read
 * once its MR is shown; its To-Do then stays pending in GitLab until the notification itself is opened or marked read.
 */
export function isTodoUnread(todo: GitLabTodo, { isActivityRead }: ReadState): boolean {
  return !isActivityRead(todo, todo.createdAt, todoNoteId(todo))
}

/** The pages of read notifications, which keep what was read. */
function isDoneTodosKey(key: readonly unknown[]): boolean {
  return (key[2] as Partial<TodosQuery>).done === true
}

/**
 * The pending notifications of one merge request among the To-Do pages already
 * loaded (the notification panel and its count). It never asks GitLab.
 */
export function useLoadedMergeRequestNotifications(sessionId: string | null, projectId: string, iid: string): GitLabTodo[] {
  const key = ['gitlab', sessionId, { kind: 'todos' }]
  const { subscribe, getQueries } = useQueryCacheSubscription(key)
  const getSnapshot = () => {
    if (!sessionId) return '[]'
    const found = new Map<string, GitLabTodo>()
    for (const query of getQueries()) {
      if (isDoneTodosKey(query.queryKey)) continue
      for (const todo of (query.state.data as LoadedTodos | undefined)?.snapshot?.data ?? []) {
        if (todo.projectId === projectId && todo.iid === iid && isNotificationTodo(todo)) found.set(todo.id, todo)
      }
    }
    return JSON.stringify([...found.values()])
  }
  const serialized = useStoreInTransition(subscribe, getSnapshot)
  return useMemo(() => JSON.parse(serialized) as GitLabTodo[], [serialized])
}

/**
 * Moves To-Dos from every loaded page of unread notifications to the read ones, if those are loaded, so a card that
 * is read stays where it is. They go first, as the last To-Do of a page tells how far back the page reaches.
 */
function moveToDone(queryClient: QueryClient, sessionId: string, todoIds: string[]): void {
  const done = new Set(todoIds)
  const pages = queryClient.getQueriesData<LoadedTodos>({ predicate: (query) => !isDoneTodosKey(query.queryKey), queryKey: ['gitlab', sessionId, { kind: 'todos' }] })
  const moved = new Map(pages.flatMap(([, page]) => page?.snapshot?.data ?? []).filter((todo) => done.has(todo.id)).map((todo) => [todo.id, todo]))
  if (moved.size) queryClient.setQueryData<LoadedTodos>(['gitlab', sessionId, { done: true, kind: 'todos', page: 1 }], (current) => current?.snapshot
    ? { ...current, snapshot: { ...current.snapshot, data: [...moved.values(), ...current.snapshot.data.filter((todo) => !moved.has(todo.id))] } }
    : current)
  queryClient.setQueriesData<LoadedTodos>({ predicate: (query) => !isDoneTodosKey(query.queryKey), queryKey: ['gitlab', sessionId, { kind: 'todos' }] }, (current) => current?.snapshot
    ? { ...current, snapshot: { ...current.snapshot, data: current.snapshot.data.filter((todo) => !done.has(todo.id)) } }
    : current)
}

/**
 * Moves To-Dos marked done to the read ones on every loaded page, then lets
 * every To-Do page reload once.
 * The notification monitor tells only of To-Dos newer than those it has seen,
 * so a done To-Do never comes back as new.
 */
export function forgetDoneTodos(queryClient: QueryClient, sessionId: string, todoIds: string[]): void {
  if (!todoIds.length) return
  moveToDone(queryClient, sessionId, todoIds)
  void queryClient.invalidateQueries({ queryKey: ['gitlab', sessionId, { kind: 'todos' }] })
}

/**
 * Marks notifications read one after another. They leave the loaded pages of unread ones at once, so the bell does not wait for
 * GitLab; the pages are then read again, which brings back any that could not be marked. `notify` reports a failure.
 */
export async function readTodos(queryClient: QueryClient, notify: (options: NotifyOptions) => void, sessionId: string, todos: GitLabTodo[]): Promise<void> {
  if (!todos.length) return
  moveToDone(queryClient, sessionId, todos.map((todo) => todo.id))
  const done: string[] = []
  for (const todo of todos) if (await markNotificationRead(notify, sessionId, todo)) done.push(todo.id)
  // Moved again, as the pages may have been read meanwhile.
  moveToDone(queryClient, sessionId, done)
  void queryClient.invalidateQueries({ queryKey: ['gitlab', sessionId, { kind: 'todos' }] })
}

/**
 * Marks one notification read, which marks its GitLab To-Do done. The write is recorded against
 * the To-Do's MR, so an unknown outcome stops further writes to that MR until it is checked there.
 * The caller moves what was read off the loaded pages of unread ones. With `notify` null the caller reports a
 * failure too.
 */
export async function markNotificationRead(notify: ((options: NotifyOptions) => void) | null, sessionId: string, todo: GitLabTodo): Promise<boolean> {
  const result = await runGitLabMutation(sessionId, JSON.stringify({ iid: todo.iid, projectId: todo.projectId }), { iid: todo.iid, kind: 'markTodoDone', projectId: todo.projectId, todoId: todo.id })
  if (result.status === 'unknown') {
    notify?.({ message: translate('mrList.notifications.markUnknown'), severity: 'warning' })
  } else if (!result.ok && result.error) {
    notify?.({ message: translate('mrList.notifications.markFailed', { error: result.error.message }), severity: 'error' })
  }
  return result.ok
}
