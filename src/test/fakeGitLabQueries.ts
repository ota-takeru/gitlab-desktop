import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useReducer } from 'react'

import type { GitLabRead } from '../features/shared/useGitLabQuery'
import type { GitLabQuery } from '../types/gitlab'

interface FakeState {
  data?: unknown
  error?: unknown
  loading?: boolean
  refreshing?: boolean
  refresh?: () => void
  snapshot?: { data: unknown; nextPage?: number | null; totalPages?: number | null } | null
  stale?: boolean
}

/** More reads than any test makes at once; each slot is one call of the replaced hook. */
const SLOTS = 16

/**
 * useGitLabQueries for a test that replaces useGitLabQuery with `useFakeQuery`: each read is
 * the replaced hook's answer. What is answered is kept in the query cache, as the real hook
 * keeps it, since the hooks reading pages (the diff pages, the discussion window) look there for
 * the pages read so far.
 */
export function fakeGitLabQueries(useFakeQuery: (sessionId: string | null, query: GitLabQuery | null, options?: { refreshIntervalMs?: number | false }) => FakeState) {
  return function useGitLabQueries<R>(sessionId: string | null, reads: readonly GitLabRead<GitLabQuery>[], combine: (states: never[]) => R): R {
    const client = useQueryClient()
    const [, renderAgain] = useReducer((count: number) => count + 1, 0)
    if (reads.length > SLOTS) throw new Error(`fakeGitLabQueries answers at most ${SLOTS} reads at once`)
    // The same number of calls on every render, as hooks must be called.
    const answers = Array.from({ length: SLOTS }, (_, index) => useFakeQuery(sessionId, reads[index]?.query ?? null, reads[index])) // eslint-disable-line react-hooks/rules-of-hooks
    const states = reads.map((_, index) => {
      const answer = answers[index]
      return {
        checkingSavedData: false,
        data: answer.data ?? null,
        error: answer.error ?? null,
        loading: Boolean(answer.loading),
        refresh: async () => { answer.refresh?.() },
        refreshing: Boolean(answer.refreshing),
        snapshot: answer.snapshot ?? null,
        stale: Boolean(answer.stale),
      }
    })
    useEffect(() => {
      let changed = false
      reads.forEach((read, index) => {
        const { error, snapshot } = states[index]
        const key = ['gitlab', sessionId ?? '', read.query]
        const held = client.getQueryData<{ error: unknown; snapshot: unknown }>(key)
        if (JSON.stringify(held ?? null) === JSON.stringify(snapshot || error ? { error, snapshot } : null)) return
        if (snapshot || error) client.setQueryData(key, { error, snapshot })
        else client.removeQueries({ exact: true, queryKey: key })
        changed = true
      })
      if (changed) renderAgain()
    })
    return combine(states as never[])
  }
}
