import type { Query, QueryClient } from '@tanstack/react-query'
import { getLocalChanges, type LocalRepository, type LocalScope } from '../../lib/localRepository'

interface LocalTarget { sessionId: string; projectId: string; headSha: string; sourceBranch?: string }
const PREFETCH_WINDOW = 2_000
const attempts = new WeakMap<Query, number>()

export function localChangesQuery(target: LocalTarget, path: string | undefined, fromSha?: string, scope: LocalScope = 'all') {
  const { sessionId, projectId, headSha, sourceBranch } = target
  return {
    queryKey: ['localChanges', sessionId, projectId, headSha, sourceBranch, fromSha, scope, path],
    queryFn: () => getLocalChanges(sessionId, projectId, headSha, sourceBranch, fromSha, scope),
  }
}

/** Warm only a linked clone's ordinary comparison. Unopened results expire quickly. */
export function prefetchLocalChanges(client: QueryClient, target: LocalTarget) {
  const linked = client.getQueryData<LocalRepository | null>(['localRepository', target.sessionId, target.projectId])
  if (!linked) return
  const query = localChangesQuery(target, linked.path)
  const state = client.getQueryState(query.queryKey)
  // A previously opened view owns its refresh policy.
  if (state?.data !== undefined || state?.fetchStatus === 'fetching') return
  const now = Date.now()
  const cache = client.getQueryCache()
  const existing = cache.find({ queryKey: query.queryKey, exact: true })
  const started = existing && attempts.get(existing)
  if (started !== undefined && now - started < PREFETCH_WINDOW) return
  void client.prefetchQuery({ ...query, gcTime: 10_000 })
  const fetching = cache.find({ queryKey: query.queryKey, exact: true })
  if (fetching) attempts.set(fetching, now)
}

/** Skip the mount refresh only for a prefetch the user just requested. */
export function localPrefetchAttempt(client: QueryClient, target: LocalTarget, path: string | undefined, fromSha: string | undefined, scope: LocalScope) {
  if (!path || fromSha || scope !== 'all') return null
  const query = localChangesQuery(target, path)
  const cached = client.getQueryCache().find({ queryKey: query.queryKey, exact: true })
  const started = cached && attempts.get(cached)
  if (!cached || started === undefined) return null
  const state = cached.state
  if (state.fetchStatus !== 'fetching' && (state.status !== 'success' || state.dataUpdatedAt < started || Date.now() - state.dataUpdatedAt > PREFETCH_WINDOW)) return null
  return cached
}

export function consumeLocalPrefetch(query: Query) {
  attempts.delete(query)
}
