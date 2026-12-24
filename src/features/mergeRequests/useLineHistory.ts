import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { normalizeGitLabError, queryGitLab } from '../../lib/gitlab'
import type { BlameQuery, CommitDiffQuery, GitLabQuery, GitLabQueryData } from '../../types/gitlab'
import { historyStep, type HistoryCursor, type HistoryFetchers, type HistoryStep, type HistoryStop } from './lineHistory'

interface HistoryState {
  steps: HistoryStep[]
  loading: boolean
  stop: HistoryStop | null
  error: string | null
}

/** Steps read one after another without asking. */
export const AUTO_STEPS = 3

/** A commit's blame and diff never change, so the stored copy is used when there is one. */
export async function readOnce<Q extends GitLabQuery>(sessionId: string, query: Q, usable: (data: GitLabQueryData<Q>) => boolean = () => true): Promise<GitLabQueryData<Q>> {
  const cached = await queryGitLab({ mode: 'cache', query, sessionId }).catch(() => null)
  if (cached && usable(cached.data)) return cached.data
  const fresh = await queryGitLab({ mode: 'network', query, sessionId })
  if (!fresh) throw new Error('empty response')
  return fresh.data
}

/** The commits that changed the lines at `start`, newest first. The caller is keyed by `start`, which is read on mount. */
export function useLineHistory(sessionId: string, projectId: string, iid: string | undefined, start: HistoryCursor) {
  const [state, setState] = useState<HistoryState>({ error: null, loading: true, steps: [], stop: null })
  const run = useRef(0)
  const fetchers = useMemo<HistoryFetchers>(() => ({
    // Blame stored before the app kept parent commits has to be read again.
    blame: (sha, path, startLine, endLine) => readOnce<BlameQuery>(sessionId, { endLine, kind: 'blame', path, projectId, sha, startLine }, (blocks) => blocks.every((block) => block.parentIds !== undefined)),
    commitDiff: (sha, page) => readOnce<CommitDiffQuery>(sessionId, { ...(iid ? { iid } : {}), kind: 'commitDiff', page, projectId, sha }),
  }), [iid, projectId, sessionId])
  /** Reads up to `count` steps from `cursor`, showing each as it arrives; the caller has shown it as loading. */
  const read = useCallback((cursor: HistoryCursor, steps: HistoryStep[], count: number) => {
    const current = ++run.current
    const readStep = (at: HistoryCursor, before: HistoryStep[], left: number) => {
      historyStep(at, fetchers).then((result) => {
        if (current !== run.current) return
        if (!('commit' in result)) {
          setState({ error: null, loading: false, steps: before, stop: result.stop })
          return
        }
        const after = [...before, result]
        const next = left > 1 && !result.stop ? result.next : null
        setState({ error: null, loading: Boolean(next), steps: after, stop: result.stop ?? null })
        if (next) readStep(next, after, left - 1)
      }, (caught: unknown) => {
        if (current !== run.current) return
        setState({ error: normalizeGitLabError(caught).message, loading: false, steps: before, stop: null })
      })
    }
    readStep(cursor, steps, count)
  }, [fetchers])
  const first = useRef(start)
  useEffect(() => {
    read(first.current, [], AUTO_STEPS)
    return () => { run.current += 1 }
  }, [read])
  /** Where the next step is read from: after the last step, or the start. */
  const pending = state.steps.length ? state.steps.at(-1)!.next : start
  return {
    ...state,
    canLoadMore: Boolean(pending) && !state.loading && !state.stop && !state.error,
    /** Goes on from the last step, also after a failure. */
    loadMore: () => {
      if (!pending) return
      setState({ error: null, loading: true, steps: state.steps, stop: null })
      read(pending, state.steps, AUTO_STEPS)
    },
  }
}
