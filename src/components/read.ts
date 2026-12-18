
export type ReadFreshness = {
  fetchedAt: number | null
  stale: boolean
  refresh: { phase: 'idle' } | { phase: 'refreshing' } | { phase: 'failed'; error: Error }
}

export type Read<T> =
  | { phase: 'checking' | 'loading' }
  | { phase: 'failed'; error: Error }
  | { phase: 'ready'; data: T; freshness: ReadFreshness; previous: boolean }

export interface ReadState<T> {
  data: T | null
  error: Error | null
  snapshot?: { fetchedAt?: number } | null
  stale?: boolean
  checkingSavedData?: boolean
  refreshing?: boolean
  loading?: boolean
  previous?: boolean
}

export function readOf<T>(state: ReadState<T>): Read<T> {
  if (state.data == null) {
    if (state.error) return { phase: 'failed', error: state.error }
    return { phase: state.checkingSavedData ? 'checking' : 'loading' }
  }
  const refresh: ReadFreshness['refresh'] = state.refreshing ? { phase: 'refreshing' }
    : state.error ? { phase: 'failed', error: state.error } : { phase: 'idle' }
  return {
    phase: 'ready', data: state.data, previous: Boolean(state.previous),
    freshness: { fetchedAt: state.snapshot?.fetchedAt ?? null, stale: Boolean(state.stale), refresh },
  }
}

/** Some tab containers receive an empty array before the initial request settles. */
export function listRead<T>(data: T[], loading: boolean, error: Error | null): ReadState<T[]> {
  return { data: data.length || (!loading && !error) ? data : null, error, refreshing: loading && data.length > 0 }
}
