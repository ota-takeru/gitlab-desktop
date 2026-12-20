import { act, fireEvent, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { Diff, Position } from '../../types/gitlab'
import { DiffViewer } from './DiffViewer'

// The pieces near the view come from two IntersectionObservers: one that starts a piece rendering, with the
// smaller margin, and one that stops it, with the larger. The test reports for them what a scroll would.
const observers: { callback: IntersectionObserverCallback; margin: string; targets: Set<Element> }[] = []

beforeEach(() => {
  observers.length = 0
  vi.stubGlobal('IntersectionObserver', class {
    targets = new Set<Element>()
    margin: string
    constructor(public callback: IntersectionObserverCallback, options?: IntersectionObserverInit) {
      this.margin = options?.rootMargin ?? ''
      observers.push(this)
    }
    observe(target: Element) { this.targets.add(target) }
    unobserve(target: Element) { this.targets.delete(target) }
    disconnect() { this.targets.clear() }
    takeRecords() { return [] }
  })
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

const piece = (container: HTMLElement, index: number) => container.querySelector<HTMLElement>(`[data-window-piece][data-piece="${index}"]`)!
const rowsIn = (element: HTMLElement) => element.querySelectorAll('[data-diff-row=unified][data-line-index]').length
/** Reports pieces to the observer with the smaller margin (`near`) or the larger one (`far`). */
function report(kind: 'near' | 'far', pieces: HTMLElement[], isIntersecting: boolean) {
  const margins = observers.map((observer) => parseInt(observer.margin, 10))
  const wanted = kind === 'near' ? Math.min(...margins) : Math.max(...margins)
  for (const observer of observers.filter((candidate) => parseInt(candidate.margin, 10) === wanted && pieces.some((element) => candidate.targets.has(element)))) {
    act(() => observer.callback(pieces.map((target) => ({ isIntersecting, target }) as unknown as IntersectionObserverEntry), observer as unknown as IntersectionObserver))
  }
}

function view(selectedPosition?: Position) {
  // 500 changed lines: 10 pieces of 50 rows.
  const body = Array.from({ length: 500 }, (_, index) => `+const value${index} = ${index}`).join('\n')
  const diffs: Diff[] = [{ collapsed: false, deletedFile: false, diff: `@@ -0,0 +1,500 @@\n${body}\n`, newFile: true, newPath: 'src/a.ts', oldPath: 'src/a.ts', renamedFile: false, tooLarge: false }]
  return <DiffViewer diffs={diffs} onComment={vi.fn()} onSelectFile={vi.fn()} onViewChange={vi.fn()} selectedFile="src/a.ts" selectedPosition={selectedPosition} view="diff" />
}

describe('diff rows away from the view', () => {
  it('are not in the page: each piece keeps its element, and only the first pieces render until the view is known', () => {
    const { container } = render(view())
    expect(container.querySelectorAll('[data-window-piece]')).toHaveLength(10)
    expect([0, 1, 2].map((index) => rowsIn(piece(container, index)))).toEqual([50, 50, 50])
    expect(rowsIn(piece(container, 3))).toBe(0)
    expect(piece(container, 3).dataset.empty).toBe('')
    // An empty piece holds the room its rows are estimated to take, so the page keeps its length.
    expect(piece(container, 3).style.getPropertyValue('--piece-height')).toBe('1000px')
  })

  it('render as they come near the view, and empty again once the view has stayed away from them for a moment', () => {
    vi.useFakeTimers()
    const { container } = render(view())
    report('near', [piece(container, 6)], true)
    expect(rowsIn(piece(container, 6))).toBe(50)

    // Beyond the larger margin a piece still renders while the view moves, and empties once it stays still.
    report('far', [piece(container, 0), piece(container, 1), piece(container, 2)], false)
    expect(rowsIn(piece(container, 0))).toBe(50)
    act(() => { vi.advanceTimersByTime(399) })
    expect(rowsIn(piece(container, 0))).toBe(50)
    act(() => { vi.advanceTimersByTime(1) })
    expect(rowsIn(piece(container, 0))).toBe(0)
    expect(rowsIn(piece(container, 1))).toBe(0)
    // Two pieces at a time: the next ones wait for the browser to be idle.
    expect(rowsIn(piece(container, 2))).toBe(50)
    act(() => { vi.advanceTimersByTime(1) })
    expect(rowsIn(piece(container, 2))).toBe(0)
    // A piece that came back within the larger margin before then stays.
    expect(rowsIn(piece(container, 6))).toBe(50)
  })

  it('wait for the view to stay still, and keep a piece that holds the focus', () => {
    vi.useFakeTimers()
    const { container } = render(view())
    const focused = piece(container, 1).querySelector<HTMLElement>('[data-diff-row=unified]')!
    focused.tabIndex = -1
    focused.focus()
    report('far', [piece(container, 0), piece(container, 1)], false)
    // A scroll before the wait is over starts it again.
    act(() => { vi.advanceTimersByTime(300) })
    // The diff scrolls in its own area, which the observers take as their root.
    fireEvent.scroll(piece(container, 0).closest('[data-scroll-area]')!)
    act(() => { vi.advanceTimersByTime(399) })
    expect(rowsIn(piece(container, 0))).toBe(50)
    act(() => { vi.advanceTimersByTime(1) })
    expect(rowsIn(piece(container, 0))).toBe(0)
    act(() => { vi.advanceTimersByTime(10) })
    expect(rowsIn(piece(container, 1))).toBe(50)
    expect(document.activeElement).toBe(focused)
  })

  it('include the line a comment link points to, with the pieces beside it, before the view reaches it', () => {
    const position: Position = { baseSha: '', headSha: '', newLine: 420, newPath: 'src/a.ts', oldPath: 'src/a.ts', positionType: 'text', startSha: '' }
    const { container } = render(view(position))
    // Line 420 is row 419, in piece 8.
    expect([7, 8, 9].map((index) => rowsIn(piece(container, index)))).toEqual([50, 50, 50])
    expect(container.querySelector('[data-diff-row=unified][data-selected="true"]')?.getAttribute('data-line-index')).toBe('419')
    expect(rowsIn(piece(container, 5))).toBe(0)
  })
})
