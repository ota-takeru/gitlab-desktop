import { contentTopOf, onReaderMove } from './scrolling'

export type ScrollAnchor = { id: string; edge: 'top' | 'right'; offset: number }
type Edge = ScrollAnchor['edge']
type Reveal = { align?: 'start' | 'center' | 'nearest'; focus?: boolean; offset?: number; edge?: Edge }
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

export class ScrollController {
  private host: HTMLElement
  private items = new Map<string, HTMLElement>()
  private blocks = new Map<HTMLElement, HTMLElement>()
  private windows = new Map<string, Mount>()
  private pending?: { id: string; options: Reveal }
  private preferredId?: string
  private held?: ScrollAnchor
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

  register(id: string, element: HTMLElement, block?: HTMLElement) {
    if (block) this.blocks.set(element, block)
    this.items.set(id, element)
    if (this.pending?.id === id) this.align(element, this.pending.options)
    else if (this.held?.id === id) this.restore(this.held)
    return () => {
      if (this.items.get(id) === element) this.items.delete(id)
      if (block) this.blocks.delete(element)
    }
  }

  registerWindow(ids: readonly string[], mount: Mount) {
    for (const id of ids) this.windows.set(id, mount)
    if (this.pending && ids.includes(this.pending.id)) mount(this.pending.id)
    return () => {
      for (const id of ids) if (this.windows.get(id) === mount) this.windows.delete(id)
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
    if (options.align === 'center') delta = (a + b - start - end) / 2
    if (options.align === 'nearest') delta = a < start ? a - start : b > end ? b - end : 0
    if (right) host.scrollLeft += delta
    else host.scrollTop += delta
    if (options.focus) element.focus({ preventScroll: true })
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

  edgeItem(edge: Edge = 'top', accepts?: (id: string) => boolean): ScrollAnchor | null {
    const box = this.host.getBoundingClientRect()
    const top = contentTopOf(this.host)
    let best: ScrollAnchor | null = null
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
      const offset = edge === 'top' ? rect.top - top : box.right - rect.right
      if (!best || offset < best.offset || (offset === best.offset && id === this.preferredId)) best = { id, edge, offset }
    }
    return best
  }

  save(edge: Edge = 'top', accepts?: (id: string) => boolean) {
    return this.edgeItem(edge, accepts)
  }

  restore(anchor: ScrollAnchor | null) {
    if (anchor) this.move(anchor.id, anchor)
  }

  hold(anchor: ScrollAnchor) {
    this.release()
    this.held = anchor
    this.stopReading = onReaderMove(this.host, () => this.release())
    this.stopHolding = this.subscribe(() => {
      if (this.held && !this.pending) this.restore(this.held)
    })
    this.restore(anchor)
  }

  release() {
    this.stopReading?.()
    this.stopReading = undefined
    this.stopHolding?.()
    this.stopHolding = undefined
    this.held = undefined
    this.pending = undefined
  }

  subscribe(listener: () => void) {
    const observer = new ResizeObserver(listener)
    observer.observe(this.host)
    for (const child of this.host.children) observer.observe(child)
    this.host.addEventListener('scroll', listener)
    return () => {
      observer.disconnect()
      this.host.removeEventListener('scroll', listener)
    }
  }

  anchorAt(id: string, item: HTMLElement): ScrollAnchor {
    return { id, edge: 'top', offset: item.getBoundingClientRect().top - contentTopOf(this.host) }
  }

  restoreElement(item: HTMLElement, anchor: ScrollAnchor) {
    const delta = this.anchorAt(anchor.id, item).offset - anchor.offset
    if (Math.abs(delta) >= 1) this.host.scrollTop += delta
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

  scrollNearestBy(node: HTMLElement, delta: number) {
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
