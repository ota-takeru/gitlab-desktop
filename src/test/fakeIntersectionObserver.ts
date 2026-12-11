/*
 * An IntersectionObserver for jsdom, which lays nothing out, so that what the app does as the reader scrolls can run in
 * a test: rendering the diff's pieces near the view, revealing threads, marking the thread in view in the outline.
 *
 * It makes up a layout that stays the same from run to run: in a root, each element is UNIT_PX high for itself and for
 * each element inside it, and starts below the elements before it in document order. The view is VIEW_PX high and
 * starts at the root's top; scroll() moves it, within the root's height. An element in a screen KeepAlive keeps hidden,
 * or under `hidden`, is never in view. A root of null is the document's body.
 *
 * Observers hear of a target soon after observe(), as a browser's do, and of the targets that went in or out of view
 * after each scroll(). They do not hear of layout changes otherwise: elements that grow or shrink move the others only
 * at the next scroll.
 */

const UNIT_PX = 2
const VIEW_PX = 700

interface Watch {
  callback: IntersectionObserverCallback
  observer: IntersectionObserver
  root: Element
  /** How far the area seen extends above and below the view, in px; negative shrinks it. */
  above: number
  below: number
  /** Each target, with whether it was in view when the observer last heard of it; undefined before the first time. */
  targets: Map<Element, boolean | undefined>
}

export interface FakeIntersectionObserver {
  /** Moves the view of each root that watches an element inside `within` by `px`, and tells the observers. */
  scroll(within: Element, px: number): void
  /** Puts back what was there before. */
  restore(): void
}

function marginsOf(rootMargin: string): { above: number; below: number } {
  const px = (value: string | undefined) => {
    if (!value) return 0
    const number = Number.parseFloat(value)
    return value.endsWith('%') ? number * VIEW_PX / 100 : number
  }
  const [top, , bottom] = rootMargin.trim().split(/\s+/)
  return { above: px(top), below: px(bottom ?? top) }
}

/** Where each element of a root starts, in UNIT_PX from its top, and the root's height in px. */
function layoutOf(root: Element): { order: Map<Element, number>; height: number } {
  const order = new Map<Element, number>()
  let index = 0
  for (const element of root.querySelectorAll('*')) order.set(element, index++)
  return { order, height: index * UNIT_PX }
}

export function installFakeIntersectionObserver(): FakeIntersectionObserver {
  const previous = globalThis.IntersectionObserver
  const watches = new Set<Watch>()
  const offsets = new Map<Element, number>()

  /** Tells each watch of the targets that went in or out of view, or that it has not heard of yet. */
  function report(only: Iterable<Watch>) {
    for (const watch of only) {
      if (!watches.has(watch)) continue
      const { order, height } = layoutOf(watch.root)
      const offset = Math.min(offsets.get(watch.root) ?? 0, Math.max(0, height - VIEW_PX))
      const from = offset - watch.above
      const to = offset + VIEW_PX + watch.below
      const entries: IntersectionObserverEntry[] = []
      for (const [target, was] of watch.targets) {
        const at = order.get(target)
        let now = false
        if (at !== undefined && !target.closest('[data-screen-active="false"], [hidden]')) {
          const top = at * UNIT_PX
          const bottom = top + (target.querySelectorAll('*').length + 1) * UNIT_PX
          now = bottom > from && top < to
        }
        if (was === now) continue
        watch.targets.set(target, now)
        entries.push({ target, isIntersecting: now, intersectionRatio: now ? 1 : 0, time: 0, boundingClientRect: new DOMRect(), intersectionRect: new DOMRect(), rootBounds: null })
      }
      if (entries.length) watch.callback(entries, watch.observer)
    }
  }

  class Observer implements IntersectionObserver {
    readonly root: Element | Document | null
    readonly rootMargin: string
    readonly thresholds = [0]
    private readonly watch: Watch
    private pending = false

    constructor(callback: IntersectionObserverCallback, options: IntersectionObserverInit = {}) {
      this.root = options.root ?? null
      this.rootMargin = options.rootMargin ?? '0px'
      const root = options.root instanceof Element ? options.root : document.body
      this.watch = { callback, observer: this, root, ...marginsOf(this.rootMargin), targets: new Map() }
      watches.add(this.watch)
    }

    observe(target: Element) {
      if (!this.watch.targets.has(target)) this.watch.targets.set(target, undefined)
      if (this.pending) return
      this.pending = true
      setTimeout(() => {
        this.pending = false
        report([this.watch])
      })
    }

    unobserve(target: Element) { this.watch.targets.delete(target) }
    disconnect() { watches.delete(this.watch) }
    takeRecords(): IntersectionObserverEntry[] { return [] }
  }

  globalThis.IntersectionObserver = Observer
  return {
    scroll(within, px) {
      const roots = new Set<Element>()
      for (const watch of watches) if ([...watch.targets.keys()].some((target) => within.contains(target))) roots.add(watch.root)
      for (const root of roots) {
        const { height } = layoutOf(root)
        offsets.set(root, Math.min(Math.max(0, (offsets.get(root) ?? 0) + px), Math.max(0, height - VIEW_PX)))
        root.dispatchEvent(new Event('scroll'))
      }
      report(watches)
    },
    restore() {
      globalThis.IntersectionObserver = previous
    },
  }
}
