import { cssVars } from '../ui/cssVars'
import styles from './WindowedList.module.css'
import { startTransition, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useScrollElement } from '../ui/useScrollElement'
import { scrollController } from '../ui/scrollController'

type PieceKey = string | number

interface WindowItem {
  /** Stable across insertion and filtering. Also names the placeholder while the piece is empty. */
  slotId?: string
  start: number
  lines: number
  rows: ReadonlyMap<number, readonly string[]>
}

export function WindowedList({ className, items, heights, keep, threaded, children }: {
  className?: string
  items: readonly WindowItem[]
  heights: readonly number[]
  keep: readonly number[]
  threaded?: readonly boolean[]
  children: (index: number) => ReactNode
}) {
  const rowsRef = useRef<HTMLDivElement>(null)
  const scroll = useScrollElement()
  const [near, setNear] = usePiecesNearView(rowsRef, items)
  const measured = usePieceHeights(rowsRef)
  const index = useMemo(() => {
    const result = new Map<string, number>()
    items.forEach((piece, i) => {
      for (const ids of piece.rows.values()) for (const id of ids) result.set(id, i)
    })
    return result
  }, [items])

  useLayoutEffect(() => {
    const host = scroll?.current ?? rowsRef.current?.closest<HTMLElement>('[data-scroll-area]')
    if (!host) return
    // A line asked for renders with the piece on each side, so the rows around it are there before the view reaches them.
    return scrollController(host).registerWindow([...index.keys()], (id) => {
      const target = index.get(id)
      if (target === undefined) return
      const beside = [target - 1, target, target + 1].filter((piece) => piece >= 0 && piece < items.length).map(i => items[i].slotId ?? i)
      setNear(current => beside.every((piece) => current.has(piece)) ? current : new Set([...current, ...beside]))
    })
  }, [index, items, scroll, setNear])

  // The same scroll area as the window above, so a line asked for there is found here once its piece renders.
  const registerPieces = useMemo(() => items.map(item => (piece: HTMLDivElement | null) => {
    const host = piece && scrollHostOf(scroll, piece)
    if (!piece || !host) return
    const controller = scrollController(host)
    if (item.slotId) return controller.register(item.slotId, piece)
    const cleanup: Array<() => void> = []
    for (const row of piece.querySelectorAll<HTMLElement>('[data-window-row]')) {
      const ids = item.rows.get(Number(row.dataset.windowRow))
      if (ids) for (const id of ids) cleanup.push(controller.register(id, row, piece))
    }
    return () => { for (const remove of cleanup) remove() }
  }), [items, scroll])

  return <div className={className} ref={rowsRef}>
    {items.map((item, i) => {
      const key = item.slotId ?? i
      const rendered = keep.includes(i) || threaded?.[i] || near.has(key)
      return <div key={key} data-slot-id={item.slotId} ref={rendered || item.slotId ? registerPieces[i] : null} data-threads={threaded?.[i] ? 'true' : undefined} {...pieceProps(key, i, item.start, item.lines, heights[i], rendered, measured)}>
        {rendered ? children(i) : null}
      </div>
    })}
  </div>
}

/** The scroll area of the list: the one given by `Scroll`, or the nearest marked one around `element`. */
function scrollHostOf(scroll: React.RefObject<HTMLElement | null> | null | undefined, element: HTMLElement) {
  return scroll?.current ?? element.closest<HTMLElement>('[data-scroll-area]')
}

const FIRST_CHUNKS = 3

/**
 * Room above and below the view, in pixels, in which pieces render, and beyond which a rendered piece
 * empties again. About one and two and a half pieces: a wheel or the keys never reach an empty piece.
 */
const NEAR_MARGIN = 1000
const FAR_MARGIN = 2500

/** How long the view stays still before the pieces beyond FAR_MARGIN are emptied, in milliseconds. */
const SETTLE_MS = 400

/** Pieces emptied at a time; the next ones wait for the browser to be idle, so no one task removes many rows. */
const EMPTY_BATCH = 2

function usePiecesNearView(rowsRef: React.RefObject<HTMLDivElement | null>, items: readonly WindowItem[]) {
  const scroll = useScrollElement()
  const [near, setNear] = useState<ReadonlySet<PieceKey>>(() => new Set(Array.from({ length: FIRST_CHUNKS }, (_, i) => items[i]?.slotId ?? i)))
  const slots = items[0]?.slotId ? items : items.length
  const restoreEnd = useRef<(() => void) | undefined>(undefined)
  useLayoutEffect(() => {
    restoreEnd.current?.()
    restoreEnd.current = undefined
  }, [near])
  useLayoutEffect(() => {
    const rows = rowsRef.current
    if (!rows) return
    const root = scroll?.current ?? rows.closest<HTMLElement>('[data-scroll-area]')
    // Pieces beyond FAR_MARGIN, emptied once the view has stayed still for a moment: emptying them while it moves
    // would take time from the frames that bring the pieces coming into view.
    const away = new Set<PieceKey>()
    const elements = new Map([...rows.querySelectorAll<HTMLElement>(':scope > [data-piece]')].map((piece) => [pieceKey(piece), piece]))
    let timer: ReturnType<typeof setTimeout> | undefined
    let idle: number | undefined
    const stopEmptying = () => {
      clearTimeout(timer)
      if (idle !== undefined) (globalThis.cancelIdleCallback ?? clearTimeout)(idle)
      idle = undefined
    }
    const emptyAway = () => {
      idle = undefined
      // Only pieces with rows. A piece the far observer sees come back within FAR_MARGIN is no longer in `away`.
      // A piece that holds the focus or part of a text selection stays, so neither is lost; it is tried again after the next scroll.
      const selection = globalThis.getSelection?.()
      const held = (piece: HTMLElement) => piece.contains(document.activeElement) || Boolean(selection && !selection.isCollapsed && selection.containsNode(piece, true))
      const batch = [...away].filter((index) => {
        const piece = elements.get(index)
        return piece !== undefined && piece.dataset.empty === undefined && !held(piece)
      }).slice(0, EMPTY_BATCH)
      if (!batch.length) return
      for (const index of batch) away.delete(index)
      startTransition(() => setNear((current) => {
        const base = current
        return batch.some((index) => base.has(index)) ? new Set([...base].filter((index) => !batch.includes(index))) : current
      }))
      idle = (globalThis.requestIdleCallback ?? ((callback: () => void) => setTimeout(callback, 1)))(emptyAway) as number
    }
    const settle = () => {
      stopEmptying()
      timer = setTimeout(emptyAway, SETTLE_MS)
    }
    const pieceOf = (entry: IntersectionObserverEntry) => pieceKey(entry.target as HTMLElement)
    const nearObserver = new IntersectionObserver((entries) => {
      const coming = entries.filter((entry) => entry.isIntersecting).map(pieceOf).filter(key => !Number.isNaN(key))
      if (root && typeof slots !== 'number' && coming.some(key => elements.get(key)?.dataset.empty !== undefined)) {
        restoreEnd.current = scrollController(root).keepEnd()
      }
      // In a transition, so making the rows' elements is split between frames instead of holding up the scroll;
      // NEAR_MARGIN gives it time to finish before the piece comes into view.
      if (coming.length) startTransition(() => setNear((current) => {
        const base = current
        return coming.every((index) => base.has(index)) ? current : new Set([...base, ...coming])
      }))
    }, { root, rootMargin: `${NEAR_MARGIN}px 0px` })
    const farObserver = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        const index = pieceOf(entry)
        if (Number.isNaN(index)) continue
        if (entry.isIntersecting) away.delete(index)
        else away.add(index)
      }
      settle()
    }, { root, rootMargin: `${FAR_MARGIN}px 0px` })
    // Every scroll starts the wait again, so pieces are emptied only once the view has stayed still, not while it moves
    // slowly between two pieces crossing FAR_MARGIN.
    // Without a scroll area the observers follow the viewport, so the page's own scrolling counts.
    const scroller: HTMLElement | Document = root ?? document
    const onScroll = () => { if (away.size) settle() }
    scroller.addEventListener('scroll', onScroll, { capture: true, passive: true })
    // Every piece keeps its element whether it renders its rows or holds its room, so each is observed once.
    for (const piece of elements.values()) {
      nearObserver.observe(piece)
      farObserver.observe(piece)
    }
    return () => {
      stopEmptying()
      scroller.removeEventListener('scroll', onScroll, { capture: true })
      nearObserver.disconnect()
      farObserver.disconnect()
    }
  }, [slots, rowsRef, scroll])
  return [near, setNear] as const
}

/** A piece's height as last laid out with its rows, and the estimate it had then; by stable slot ID or piece index. */
function pieceKey(piece: HTMLElement) {
  return piece?.dataset?.slotId ?? Number(piece?.dataset?.piece)
}

type PieceHeights = ReadonlyMap<PieceKey, { estimate: number; height: number }>

/**
 * The heights of the pieces rendered so far, so a piece that empties again keeps the room its rows
 * took (threads, wrapped lines) rather than its estimate, and the rows below do not move.
 */
function usePieceHeights(rowsRef: React.RefObject<HTMLDivElement | null>): PieceHeights {
  const [heights, setHeights] = useState<PieceHeights>(() => new Map())
  const observer = useRef<ResizeObserver | null>(null)
  useLayoutEffect(() => {
    const resize = new ResizeObserver((entries) => {
      const changes: Array<[PieceKey, { estimate: number; height: number }]> = []
      for (const entry of entries) {
        const element = entry.target as HTMLElement | undefined
        if (!element?.dataset || element.dataset.empty !== undefined) continue
        const index = pieceKey(element)
        const height = entry.contentRect.height
        if (!Number.isNaN(index) && height > 0) changes.push([index, { estimate: Number(element.dataset.estimate), height }])
      }
      if (changes.length) setHeights((current) => {
        if (changes.every(([index, value]) => current.get(index)?.height === value.height && current.get(index)?.estimate === value.estimate)) return current
        const next = new Map(current)
        for (const [index, value] of changes) next.set(index, value)
        return next
      })
    })
    observer.current = resize
    return () => {
      resize.disconnect()
      observer.current = null
    }
  }, [])
  // Pieces that start rendering their rows are observed as they come; observing one again does nothing.
  useLayoutEffect(() => {
    const rows = rowsRef.current
    if (!rows || !observer.current) return
    for (const piece of rows.querySelectorAll<HTMLElement>(':scope > [data-piece]:not([data-empty])')) observer.current.observe(piece)
  })
  return heights
}

/**
 * The element of a piece, the same whether it renders its rows or not, so the observers above follow it.
 * Empty, it holds its height when last rendered, while its estimate is unchanged. Its first line and
 * number of lines let the overview ruler place a line in it without rows to read.
 */
function pieceProps(key: PieceKey, index: number, start: number, lines: number, estimate: number, rendered: boolean, measured: PieceHeights) {
  const last = measured.get(key)
  return {
    className: styles.piece,
    'data-window-piece': '',
    'data-empty': rendered ? undefined : '',
    'data-estimate': estimate,
    'data-piece': index,
    'data-piece-lines': lines,
    'data-piece-start': start,
    // Rendered, it holds its estimated room while it skips its layout off screen, and its own height once laid out.
    style: cssVars({ '--piece-height': `${!rendered && last?.estimate === estimate ? last.height : estimate}px` }),
  }
}

