import { startTransition, useEffect, useMemo, useRef, useState } from 'react'

/**
 * useSyncExternalStore for data that arrives by itself (GitLab answers, loaded pages):
 * every render reads the latest snapshot, but a change of the store renders in a
 * transition, in slices a click or a keystroke interrupts, instead of holding up the
 * frame. useSyncExternalStore always renders a change at once. Not for state that
 * must follow the reader's own input, such as text being typed. The store must not
 * notify while a component renders (the query cache does; see useQueryCacheSubscription).
 */
export function useStoreInTransition<T>(subscribe: (onChange: () => void) => () => void, getSnapshot: () => T): T {
  // Not compiled by React Compiler: it would keep the snapshot while getSnapshot keeps its identity, but each render
  // must read the store again, as it changes outside React.
  'use no memo'
  const snapshot = getSnapshot()
  // Only a trigger: setting the snapshot it already holds renders nothing.
  const [, setSeen] = useState(snapshot)
  const read = useRef(getSnapshot)
  const shown = useRef(snapshot)
  useEffect(() => { read.current = getSnapshot; shown.current = snapshot })
  useEffect(() => {
    const follow = () => {
      const next = read.current()
      if (!Object.is(next, shown.current)) startTransition(() => setSeen(next))
    }
    // A change between rendering and subscribing would otherwise be missed.
    follow()
    return subscribe(follow)
  }, [subscribe])
  return snapshot
}

/**
 * What `read` makes of a store, read again when the store's `getVersion` changes or `read` does (a
 * caller compiled by React Compiler gives a new `read` when what it reads with changes). Not compiled:
 * the store's contents are not in `read`'s inputs, so the version must stay a dependency.
 */
export function useStoreValue<T>(subscribe: (onChange: () => void) => () => void, getVersion: () => string | number, read: () => T): T {
  'use no memo'
  const version = useStoreInTransition(subscribe, getVersion)
  return useMemo(() => {
    void version
    return read()
  }, [read, version])
}
