import { useLayoutEffect, useRef, type RefObject } from 'react'

import { useScreenActive } from '../stack/context'
import { currentHash, takeFocus } from './navigation'
import { parseLocation } from './location'

// A cold detail can finish loading after the stack's preparation timeout.
export function useDetailHeading(projectId: string, iid: string) {
  const heading = useRef<HTMLHeadingElement>(null)
  const active = useScreenActive()
  useLayoutEffect(() => {
    if (!active || !heading.current) return
    const hash = currentHash()
    const { mr } = parseLocation(hash)
    if (mr?.projectId === projectId && mr.iid === iid && takeFocus(hash, 'heading')) {
      heading.current.focus({ preventScroll: true })
    }
  }, [active, projectId, iid])
  return heading
}

export function useSearchTarget(input: RefObject<HTMLInputElement | null>) {
  useLayoutEffect(() => {
    const el = input.current
    if (!el) return
    el.setAttribute('data-search-target', '')
    return () => { el.removeAttribute('data-search-target') }
  }, [input])
}

export function focusSearchField(root: HTMLElement | null) {
  const input = root?.querySelector<HTMLInputElement>('[data-state="active"] [data-search-target]:not([inert] *)')
  input?.focus()
}
