import { useLayoutEffect, useState, type ReactNode } from 'react'

import { createShownPlaceStore, ShownPlaceContext, useIsShownPlace, useShownPlaceGo, type ShownPlace } from './shownPlace'

/** Gives the navigation the place it marks (see ShownPlaceStore); `place` is the one the location shows. */
export function ShownPlaceProvider({ children, place }: { children: ReactNode; place: ShownPlace }) {
  const [store] = useState(() => createShownPlaceStore(place))
  // Before paint, so the commit that shows the new location also shows its mark.
  useLayoutEffect(() => { store.follow(place) }, [place, store])
  return <ShownPlaceContext value={store}>{children}</ShownPlaceContext>
}

/** An entry of the navigation for `place`: whether it is marked, and how a click goes there. */
export function ShownPlaceEntry({ children, navigate, place }: { children: (selected: boolean, go: () => void) => ReactNode; navigate: () => void; place: ShownPlace }) {
  const selected = useIsShownPlace(place)
  const go = useShownPlaceGo()
  return children(selected, () => go(place, navigate))
}
