import { contentTopOf, onReaderMove } from './scrolling'

export type ScrollAnchor = { id: string; edge: 'top' | 'right'; offset: number }
type Edge = ScrollAnchor['edge']
type Reveal = { align?: 'start' | 'center' | 'center-if-needed' | 'nearest' | 'end'; focus?: boolean | ((item: HTMLElement) => HTMLElement); margin?: boolean; offset?: number; edge?: Edge }
type Mount = (id: string) => void
const controllers = new WeakMap<HTMLElement, ScrollController>()

export function scrollController(host: HTMLElement) {
  let controller = controllers.get(host)
  if (!controller) {
    controller = new ScrollController(host)
    controllers.set(host, controller)
  }
  return controller
}

/** Ref callbacks run before a parent Scroll's ref is set on the initial mount. */
export function registerScrollItem(element: HTMLElement | null, id: string) {
  const host = element?.parentElement?.closest<HTMLElement>('[data-scroll-area]')
  if (host && element) return scrollController(host).register(id, element)
}

/** Runs an update that changes what is above `element`, and leaves the element where it is on screen. */
export function keepInPlace(element: Element, update: () => void) {
  const host = element.closest<HTMLElement>('[data-scroll-area]')
  const { top } = element.getBoundingClientRect()
  update()
  if (host && element.isConnected) host.scrollTop += element.getBoundingClientRect().top - top
}

export class ScrollController {
  private host: HTMLElement
  private items = new Map<string, HTMLElement>()
  private blocks = new Map<HTMLElement, HTMLElement>()
  private windows = new Map<string, Mount>()
  private pending?: { id: string; options: Reveal }
  private listeners = new Set<() => void>()
  private queued = false
  private preferredId?: string
  private held?: ScrollAnchor
  private heldPosition = 0
  private stopReading?: () => void
  private stopHolding?: () => void

  constructor(host: HTMLElement) {
    this.host = host
  }

  element(id: string) {
    return this.items.get(id) ?? null
  }

  entries() {
    return this.items.entries()
  }

  // A window replaces many rows together, sometimes without resizing the scroll area.
  private changed() {
    if (!this.listeners.size || this.queued) return
    this.queued = true
    queueMicrotask(() => {
      this.queued = false
      for (const listener of this.listeners) listener()
    })
  }

  register(id: string, element: HTMLElement, block?: HTMLElement) {
    if (block) this.blocks.set(element, block)
    this.items.set(id, element)
    this.changed()
    if (this.pending?.id === id) this.align(element, this.pending.options)
    else if (this.held?.id === id) this.restore(this.held)
    return () => {
      if (this.items.get(id) === element) this.items.delete(id)
      if (block) this.blocks.delete(element)
      this.changed()
    }
  }

  registerWindow(ids: readonly string[], mount: Mount) {
    for (const id of ids) this.windows.set(id, mount)
    this.changed()
    if (this.pending && ids.includes(this.pending.id)) mount(this.pending.id)
    return () => {
      for (const id of ids) if (this.windows.get(id) === mount) this.windows.delete(id)
      this.changed()
    }
  }

  private align(element: HTMLElement, options: Reveal) {
    this.pending = undefined
    if (!this.held) this.release()
    const host = this.host
    const rect = element.getBoundingClientRect()
    const box = host.getBoundingClientRect()
    const right = options.edge === 'right'
    const start = right ? box.left : contentTopOf(host)
    const end = right ? box.right : box.bottom
    const a = right ? rect.left : rect.top
    const b = right ? rect.right : rect.bottom
    let delta = right ? b - end + (options.offset ?? 0) : a - start - (options.offset ?? 0)
    if (options.align === 'end') delta = b - end
    if (options.align === 'center-if-needed' && a >= start && b <= end) delta = 0
    else if (options.align === 'center' || options.align === 'center-if-needed') delta = (a + b - start - end) / 2
    if (options.align === 'nearest') {
      const inset = start + (options.offset ?? 0)
      delta = a < inset ? a - inset : b > end ? b - end : 0
    }
    if (options.margin && !right) {
      const style = getComputedStyle(element)
      delta += options.align === 'end' ? parseFloat(style.scrollMarginBottom) || 0 : -(parseFloat(style.scrollMarginTop) || 0)
    }
    if (right) host.scrollLeft += delta
    else if (options.offset !== undefined) this.scrollNearestBy(element, delta)
    else host.scrollTop += delta
    if (this.held) this.heldPosition = right ? host.scrollLeft : host.scrollTop
    if (options.focus) {
      const target = typeof options.focus === 'function' ? options.focus(element) : element
      target.focus({ preventScroll: true })
    }
  }

  reveal(id: string, options: Reveal = {}) {
    this.release()
    this.move(id, options)
  }

  private move(id: string, options: Reveal) {
    this.preferredId = id
    const element = this.items.get(id)
    if (element) return this.align(element, options)
    this.pending = { id, options }
    this.stopReading ??= onReaderMove(this.host, () => this.release())
    this.windows.get(id)?.(id)
  }

  private *visible(edge: Edge, accepts?: (id: string) => boolean, nested = false) {
    const box = this.host.getBoundingClientRect()
    const top = contentTopOf(this.host)
    // Skip entire offscreen blocks without forcing layout for every mounted code row.
    let lastBlock: HTMLElement | undefined
    let skip = false
    for (const [id, element] of this.items) {
      if (accepts && !accepts(id)) continue
      const block = this.blocks.get(element)
      if (block !== lastBlock) {
        lastBlock = block
        const bounds = block?.getBoundingClientRect()
        skip = edge === 'top' && !!bounds?.height && (bounds.bottom <= top || bounds.top >= box.bottom)
      }
      if (skip) continue
      const rect = element.getBoundingClientRect()
      if (edge === 'top' ? rect.bottom <= top || rect.top >= box.bottom
        : rect.right <= box.left || rect.left >= box.right) continue
      if (nested) {
        const clip = element.closest('[data-table-scroll]')?.getBoundingClientRect()
        if (clip && (rect.bottom <= clip.top + 2 || rect.top >= clip.bottom - 2)) continue
        if (rect.bottom <= top + 2 || rect.top >= box.bottom - 2) continue
      }
      const offset = edge === 'top' ? rect.top - top : box.right - rect.right
      yield { id, offset, rect }
    }
  }

  visibleRange(accepts: (id: string) => boolean) {
    let first = '', last = '', top = Infinity, bottom = -Infinity
    for (const { id, rect } of this.visible('top', accepts)) {
      if (rect.top < top) { first = id; top = rect.top }
      if (rect.bottom > bottom) { last = id; bottom = rect.bottom }
    }
    return first ? { first, last } : null
  }

  edgeItem(edge: Edge = 'top', accepts?: (id: string) => boolean, nested = false): ScrollAnchor | null {
    let best: ScrollAnchor | null = null
    for (const { id, offset } of this.visible(edge, accepts, nested)) {
      // Blocks are registered in document order. A list item starting in the viewport
      // is a more precise anchor than the list enclosing it.
      if (nested && offset >= -2) return { id, edge, offset }
      if (!best || (!nested && (offset < best.offset || (offset === best.offset && id === this.preferredId)))) best = { id, edge, offset }
    }
    return best
  }

  save(edge: Edge = 'top', accepts?: (id: string) => boolean) {
    return this.edgeItem(edge, accepts)
  }

  restore(anchor: ScrollAnchor | null) {
    if (anchor) this.move(anchor.id, anchor)
  }

  get holding() {
    return this.held !== undefined
  }

  hold(anchor: ScrollAnchor) {
    this.release()
    this.held = anchor
    this.stopReading = onReaderMove(this.host, () => this.release())
    const current = () => anchor.edge === 'right' ? this.host.scrollLeft : this.host.scrollTop
    this.heldPosition = current()
    // Scrollbar, accessibility and scripted navigation can move the host without a wheel or key event.
    this.stopHolding = this.subscribe(() => {
      if (this.held !== anchor) return
      if (current() !== this.heldPosition) this.release()
      else if (!this.pending) this.restore(anchor)
    })
    this.restore(anchor)
  }

  release(anchor?: ScrollAnchor) {
    if (anchor && anchor !== this.held) return
    if (anchor) this.restore(anchor)
    this.stopReading?.()
    this.stopReading = undefined
    this.stopHolding?.()
    this.stopHolding = undefined
    this.held = undefined
    this.pending = undefined
  }

  subscribe(listener: () => void) {
    this.listeners.add(listener)
    const observer = new ResizeObserver(listener)
    observer.observe(this.host)
    for (const child of this.host.children) observer.observe(child)
    this.host.addEventListener('scroll', listener)
    return () => {
      this.listeners.delete(listener)
      observer.disconnect()
      this.host.removeEventListener('scroll', listener)
    }
  }

  /** Whether the element is in view, and at least `least` px of it where it is that high. */
  isVisible(element: HTMLElement, least = 0) {
    const rect = element.getBoundingClientRect()
    const shown = Math.min(rect.bottom, this.host.getBoundingClientRect().bottom) - Math.max(rect.top, contentTopOf(this.host))
    return shown > 0 && shown >= Math.min(rect.height, least)
  }

  anchorAt(id: string, item: HTMLElement): ScrollAnchor {
    return { id, edge: 'top', offset: item.getBoundingClientRect().top - contentTopOf(this.host) }
  }

  keepFraction(read: () => { height: number; offset: number }) {
    const before = read()
    if (before.offset <= 0 || before.height <= 0) return
    // The rich editor mounts its document in an effect.
    requestAnimationFrame(() => {
      const after = read()
      this.host.scrollTop += after.height * (before.offset / before.height) - after.offset
    })
  }

  private scrollNearestBy(node: HTMLElement, delta: number) {
    // A row in a table that scrolls by itself comes up under the table's header first; the page then moves by what is left.
    const table = node.closest<HTMLElement>('[data-table-scroll]')
    if (table) {
      const before = node.getBoundingClientRect().top
      table.scrollTop += before - table.getBoundingClientRect().top - (table.querySelector('thead')?.getBoundingClientRect().height ?? 0)
      delta += node.getBoundingClientRect().top - before
    }
    if (!delta) return
    this.host.scrollTop += delta
  }

  // A jump to the end can reach placeholders before their actual height is known.
  keepEnd() {
    const host = this.host
    const top = host.scrollTop
    if (top <= 0 || host.scrollHeight - host.clientHeight - top > 1) return
    return () => {
      if (host.scrollTop === top && !this.held && !this.pending) host.scrollTop = host.scrollHeight - host.clientHeight
    }
  }

  snapshot() {
    const { scrollTop, scrollLeft } = this.host
    return () => {
      this.host.scrollTop = scrollTop
      this.host.scrollLeft = scrollLeft
    }
  }

  track(position: { current: number | null }) {
    if (position.current !== null) this.host.scrollTop = position.current
    return () => { position.current = this.host.scrollTop }
  }
}
