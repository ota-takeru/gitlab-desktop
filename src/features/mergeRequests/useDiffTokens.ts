import { useEffect, useMemo, useSyncExternalStore } from 'react'

import { createTokenStore, type DiffTokenStore, type TokenLine } from './diffTokenStore'

export { clearDiffTokenCache } from './diffTokenCache'

export function useDiffTokenStore(lines: TokenLine[], language: string | null, enabled: boolean, cacheKey: string | null = null) {
  const store = useMemo(() => createTokenStore(lines, language, enabled, cacheKey), [cacheKey, enabled, language, lines])
  useEffect(() => store.start(), [store])
  return store
}

/** An expanded gap or a history segment is drawn in full. */
export function useDiffTokens(lines: TokenLine[], language: string | null, enabled: boolean, cacheKey: string | null = null) {
  const store = useDiffTokenStore(lines, language, enabled, cacheKey)
  return useSyncExternalStore(store.subscribe, store.read)
}

/** A windowed row only updates when the tokens of its own line change. */
export function useLineTokens(store: DiffTokenStore, index: number) {
  return useSyncExternalStore(store.subscribe, () => store.read()[index])
}
