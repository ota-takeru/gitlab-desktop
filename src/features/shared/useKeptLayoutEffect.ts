import { useLayoutEffect, useRef, type DependencyList } from 'react'

/**
 * A layout effect told whether it runs again only because its kept screen shows again (KeepAlive), with nothing in
 * `deps` changed since its last run. React runs every effect of a hidden screen again as it shows; a screen kept
 * as it was has nothing to put back, and doing it anyway lays out the whole screen in the middle of the switch.
 * What the effect listens to is still set up again, as React took it down while the screen was hidden.
 */
export function useKeptLayoutEffect(effect: (shownAgain: boolean) => void | (() => void), deps: DependencyList): void {
  const last = useRef<DependencyList | null>(null)
  useLayoutEffect(() => {
    const previous = last.current
    last.current = deps
    return effect(previous !== null && previous.length === deps.length && deps.every((value, index) => Object.is(value, previous[index])))
    // The caller's deps are this effect's deps; `effect` is new each render and is read only when they change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps)
}
