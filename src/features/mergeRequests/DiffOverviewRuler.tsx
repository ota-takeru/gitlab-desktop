import { cssVars } from '../../ui/cssVars'
import { scrollController } from '../../ui/scrollController'
import { memo, useEffect, useMemo, useRef, useState } from 'react'

import { Surface } from '../../ui/Surface'
import type { ParsedLine } from './diffParser'
import { rulerMarks } from './diffOverviewMarks'
import styles from './DiffOverviewRuler.module.css'

/** The part of the file on screen, in lines: `[first, end)` of `total`. */
interface Shown { end: number; start: number }

/**
 * The vertical scrollbar of the diff's own scroll area, drawn as an editor's overview ruler: the whole file in the
 * ruler's height with its changes, line comments and search matches, and over them the part of the file on screen.
 * The marks and the part on screen are both placed by line, so a mark beside the thumb is a change on screen.
 * A click goes to the line at that height; the thumb can be dragged. Keyboard users reach the same places through the
 * outline, the search and the thread stepper, and scroll the area itself, so the ruler stays out of the tab order.
 */
export const DiffOverviewRuler = memo(function DiffOverviewRuler({ activeSearchMatch, lines, lineIndices, onJump, scroller, searchMatches, threadLines }: { activeSearchMatch: number; lines: ParsedLine[]; lineIndices: ReadonlyMap<string, number>; onJump: (lineIndex: number) => void; scroller: React.RefObject<HTMLElement | null>; searchMatches: ReadonlySet<number>; threadLines: ReadonlySet<number> }) {
  const marks = useMemo(() => rulerMarks(lines, threadLines, searchMatches, activeSearchMatch), [activeSearchMatch, lines, searchMatches, threadLines])
  const total = lines.length
  const shown = useShownLines(scroller, total, lineIndices)
  const trackRef = useRef<HTMLDivElement>(null)
  if (!total) return null
  const ratioAt = (clientY: number) => {
    const rect = trackRef.current?.getBoundingClientRect()
    return rect?.height ? Math.min(1, Math.max(0, (clientY - rect.top) / rect.height)) : 0
  }
  const startDrag = (event: React.PointerEvent<HTMLElement>) => {
    if (event.button !== 0) return
    const view = scroller.current
    if (!view) return
    const shownLines = Math.max(1, shown.end - shown.start)
    const onThumb = event.target instanceof Element && Boolean(event.target.closest('[data-ruler-thumb]'))
    // A press beside the thumb goes to that line, as a click on the code's place in the file.
    if (!onThumb) { onJump(Math.min(total - 1, Math.floor(ratioAt(event.clientY) * total))); return }
    event.preventDefault()
    const grab = ratioAt(event.clientY) * total - shown.start
    const target = event.currentTarget
    target.setPointerCapture?.(event.pointerId)
    const move = (moveEvent: PointerEvent) => {
      const first = Math.round(Math.min(total - shownLines, Math.max(0, ratioAt(moveEvent.clientY) * total - grab)))
      onJump(first)
    }
    const end = () => {
      target.removeEventListener('pointermove', move)
      target.removeEventListener('pointerup', end)
      target.removeEventListener('pointercancel', end)
    }
    target.addEventListener('pointermove', move)
    target.addEventListener('pointerup', end)
    target.addEventListener('pointercancel', end)
  }
  return <Surface divider="left" positioned aria-hidden className={styles.ruler} data-testid="diff-overview-ruler" onPointerDown={startDrag}>
    <div className={styles.track} ref={trackRef}>
      {marks.map((mark) => <span data-mark={mark.kind} key={`${mark.kind}:${mark.start}`} style={cssVars({ '--ruler-height': `${(mark.count / total) * 100}%`, '--ruler-top': `${(mark.start / total) * 100}%` })} />)}
      <div className={styles.thumb} data-ruler-thumb data-testid="diff-overview-thumb" style={cssVars({ '--ruler-height': `${((shown.end - shown.start) / total) * 100}%`, '--ruler-top': `${(shown.start / total) * 100}%` })} />
    </div>
  </Surface>
})

/** The lines on screen in `scroller`, followed as it scrolls, resizes and its rows change. */
function useShownLines(scroller: React.RefObject<HTMLElement | null>, total: number, indices: ReadonlyMap<string, number>): Shown {
  const [shown, setShown] = useState<Shown>({ end: total, start: 0 })
  useEffect(() => {
    const view = scroller.current
    if (!view || !total) return
    const controller = scrollController(view)
    let frame = 0
    const measure = () => {
      frame = 0
      const range = controller.visibleRange(id => indices.has(id))
      // Hold the thumb while a distant block is mounting or a long thread fills the viewport.
      if (!range) return
      const first = indices.get(range.first)!
      const last = indices.get(range.last)!
      // A split row may pair a deletion and an addition in different runs.
      const start = view.scrollTop <= 0 ? 0 : Math.min(first, last)
      const end = view.scrollTop + view.clientHeight >= view.scrollHeight - 1 ? total : Math.max(first, last) + 1
      setShown(previous => previous.start === start && previous.end === end ? previous : { start, end })
    }
    const schedule = () => { if (!frame) frame = requestAnimationFrame(measure) }
    schedule()
    const unsubscribe = controller.subscribe(schedule)
    return () => {
      unsubscribe()
      cancelAnimationFrame(frame)
    }
  }, [indices, scroller, total])
  return shown.end > total ? { end: total, start: Math.min(shown.start, total) } : shown
}
