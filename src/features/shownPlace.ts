import { createContext, startTransition, useContext, useSyncExternalStore } from 'react'

/** A place of the navigation: the MR list, the projects, the settings, or an MR's tab (`mr:` and its key). */
export type ShownPlace = string | null

/**
 * The place the navigation marks. The location the screens show changes in a transition, so a place marked from it
 * would light up only once the next screen has rendered; the clicked place is marked at once instead, until the
 * location has followed. A store rather than state, so a click renders again only the entries whose mark changes.
 */
export interface ShownPlaceStore {
  /** Marks `place` at once and goes there; the screens follow in a transition. */
  go: (place: ShownPlace, navigate: () => void) => void
  /** The place the location shows; it replaces a clicked one. */
  follow: (place: ShownPlace) => void
  get: () => ShownPlace
  subscribe: (listener: () => void) => () => void
}

export function createShownPlaceStore(initial: ShownPlace): ShownPlaceStore {
  let place = initial
  let clicked: { place: ShownPlace } | null = null
  const listeners = new Set<() => void>()
  const emit = () => { for (const listener of listeners) listener() }
  return {
    follow: (next) => {
      if (next === place && clicked === null) return
      place = next
      clicked = null
      emit()
    },
    get: () => clicked ? clicked.place : place,
    go: (next, navigate) => {
      clicked = { place: next }
      emit()
      startTransition(navigate)
    },
    subscribe: (listener) => {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
  }
}

export const ShownPlaceContext = createContext<ShownPlaceStore | null>(null)

const noSubscription = () => () => undefined

/** How a click marks a place and goes there; without a provider, it only goes there. */
export function useShownPlaceGo(): ShownPlaceStore['go'] {
  return useContext(ShownPlaceContext)?.go ?? goWithoutMark
}

function goWithoutMark(_place: ShownPlace, navigate: () => void) {
  startTransition(navigate)
}

/** Whether the navigation marks `place`; renders again only when that changes. */
export function useIsShownPlace(place: ShownPlace): boolean {
  const store = useContext(ShownPlaceContext)
  return useSyncExternalStore(store?.subscribe ?? noSubscription, () => store !== null && store.get() === place)
}

export const mrPlace = (key: string): ShownPlace => `mr:${key}`
