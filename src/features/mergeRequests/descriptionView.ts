import { useEffect, useEffectEvent, type RefObject } from 'react'

/**
 * Whether the description at the top of the discussion is on screen. It is kept outside React's state, so scrolling
 * past the description renders only the tab bar, which then offers to pull it down.
 */
export interface DescriptionView {
  get: () => boolean
  set: (inView: boolean) => void
  subscribe: (listener: () => void) => () => void
}

export function createDescriptionView(inView: boolean): DescriptionView {
  const listeners = new Set<() => void>()
  return {
    get: () => inView,
    set: (next) => {
      if (next === inView) return
      inView = next
      for (const listener of listeners) listener()
    },
    subscribe: (listener) => {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
  }
}

/** The last lines of the description, in pixels, that do not count: with only those left it is as good as gone. */
const TAIL = 48

/** Follows `element` in the scroll area `host` while `active`, and calls `onEnter` when it comes into view. */
export function useDescriptionView(view: DescriptionView, active: boolean, element: RefObject<HTMLElement | null>, host: RefObject<HTMLElement | null>, onEnter: () => void) {
  const enter = useEffectEvent(onEnter)
  useEffect(() => {
    const target = element.current
    if (!active || !target || typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver((entries) => {
      const entry = entries.at(-1)
      // Hidden with its tab it has no size, which says nothing about where the reader is.
      if (!entry || !entry.boundingClientRect.height) return
      view.set(entry.isIntersecting)
      if (entry.isIntersecting) enter()
    }, { root: host.current, rootMargin: `-${TAIL}px 0px 0px 0px` })
    observer.observe(target)
    return () => observer.disconnect()
  }, [active, element, host, view])
}
