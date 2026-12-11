import Box from '@mui/material/Box'
import { alpha, type Theme } from '@mui/material/styles'
import { memo, useEffect, useMemo, useRef, useState } from 'react'

import { hairline } from '../../components/hairline'
import type { ParsedLine } from './diffParser'
import { rulerMarks } from './diffOverviewMarks'

/** The thinnest mark, so a single line in a long file is still seen. */
const MIN_MARK_PX = 2
/** The shortest thumb, so it can be grabbed in a long file. */
const MIN_THUMB_PX = 16

/** The part of the file on screen, in lines: `[first, end)` of `total`. */
interface Shown { end: number; start: number }

/**
 * The vertical scrollbar of the diff's own scroll area, drawn as an editor's overview ruler: the whole file in the
 * ruler's height with its changes, line comments and search matches, and over them the part of the file on screen.
 * The marks and the part on screen are both placed by line, so a mark beside the thumb is a change on screen.
 * A click goes to the line at that height; the thumb can be dragged. Keyboard users reach the same places through the
 * outline, the search and the thread stepper, and scroll the area itself, so the ruler stays out of the tab order.
 */
export const DiffOverviewRuler = memo(function DiffOverviewRuler({ activeSearchMatch, lines, onJump, scroller, searchMatches, threadLines }: { activeSearchMatch: number; lines: ParsedLine[]; onJump: (lineIndex: number) => void; scroller: React.RefObject<HTMLElement | null>; searchMatches: ReadonlySet<number>; threadLines: ReadonlySet<number> }) {
  const marks = useMemo(() => rulerMarks(lines, threadLines, searchMatches, activeSearchMatch), [activeSearchMatch, lines, searchMatches, threadLines])
  const total = lines.length
  const shown = useShownLines(scroller, total)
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
      scrollLineToTop(view, first)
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
  return <Box aria-hidden data-testid="diff-overview-ruler" onPointerDown={startDrag} sx={(theme) => ({
    bgcolor: 'surface.list', ...hairline('left', { position: false }), cursor: 'pointer', flex: '0 0 16px', position: 'relative', touchAction: 'none', userSelect: 'none',
    '& [data-mark]': { left: 2, minHeight: MIN_MARK_PX, pointerEvents: 'none', position: 'absolute', right: 2 },
    ...markStyles(theme),
  })}>
    <Box ref={trackRef} sx={{ inset: '2px 0', position: 'absolute' }}>
      {marks.map((mark) => <span data-mark={mark.kind} key={`${mark.kind}:${mark.start}`} style={{ height: `${(mark.count / total) * 100}%`, top: `${(mark.start / total) * 100}%` }} />)}
      <Box data-ruler-thumb data-testid="diff-overview-thumb" style={{ height: `${((shown.end - shown.start) / total) * 100}%`, top: `${(shown.start / total) * 100}%` }} sx={(theme) => ({
        bgcolor: alpha(theme.palette.text.primary, 0.16), border: 1, borderColor: 'text.secondary', borderRadius: 1, boxSizing: 'border-box', cursor: 'grab', left: 0, minHeight: MIN_THUMB_PX, position: 'absolute', right: 0,
        '&:active': { bgcolor: alpha(theme.palette.text.primary, 0.28), cursor: 'grabbing' },
      })} />
    </Box>
  </Box>
})

/** The lines on screen in `scroller`, followed as it scrolls, resizes and its rows change. */
function useShownLines(scroller: React.RefObject<HTMLElement | null>, total: number): Shown {
  const [shown, setShown] = useState<Shown>({ end: total, start: 0 })
  useEffect(() => {
    const view = scroller.current
    if (!view) return
    let frame = 0
    const measure = () => {
      frame = 0
      const next = shownLines(view, total)
      setShown((last) => last.start === next.start && last.end === next.end ? last : next)
    }
    const schedule = () => { if (!frame) frame = requestAnimationFrame(measure) }
    // In the next frame, not here: the rows just committed would be laid out ahead of the frame.
    schedule()
    view.addEventListener('scroll', schedule, { passive: true })
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(schedule)
    observer?.observe(view)
    if (view.firstElementChild) observer?.observe(view.firstElementChild)
    // Pieces rendered in the background and opened threads change what is on screen without a scroll.
    const mutations = typeof MutationObserver === 'undefined' ? null : new MutationObserver(schedule)
    mutations?.observe(view, { childList: true, subtree: true })
    return () => {
      cancelAnimationFrame(frame)
      view.removeEventListener('scroll', schedule)
      observer?.disconnect()
      mutations?.disconnect()
    }
  }, [scroller, total])
  return shown.end > total ? { end: total, start: Math.min(shown.start, total) } : shown
}

/** The first line at the top of the view and the line after the last one at its bottom. */
function shownLines(view: HTMLElement, total: number): Shown {
  if (!total) return { end: 0, start: 0 }
  const rect = view.getBoundingClientRect()
  const atTop = view.scrollTop <= 0
  const atBottom = view.scrollTop + view.clientHeight >= view.scrollHeight - 1
  const start = atTop ? 0 : lineAt(view, rect.top) ?? 0
  const end = atBottom ? total : (lineAt(view, rect.bottom) ?? total - 1) + 1
  return { end: Math.min(total, Math.max(start + 1, end)), start: Math.min(start, total - 1) }
}

/**
 * The line of the row at height `y`, or of the last row above it. The pieces are measured first and only the rows of
 * the piece at `y`: a row in a piece off screen has no layout to read, and asking would force one.
 */
function lineAt(view: HTMLElement, y: number): number | null {
  const pieces = view.querySelectorAll<HTMLElement>('.diff-chunk')
  let low = 0
  let high = pieces.length
  while (low < high) {
    const middle = (low + high) >> 1
    if (pieces[middle].getBoundingClientRect().bottom > y) high = middle
    else low = middle + 1
  }
  // Below every piece: the last line; above the first or between pieces (an opened gap): the line before.
  const piece = pieces[Math.min(low, pieces.length - 1)]
  if (!piece) return null
  // A piece away from the view holds only its room: the line is placed in it by its height.
  if (piece.dataset.empty !== undefined) {
    const { first, count } = pieceLines(piece)
    const rect = piece.getBoundingClientRect()
    return first + Math.min(count - 1, Math.max(0, Math.floor(((y - rect.top) / (rect.height || 1)) * count)))
  }
  const rows = piece.querySelectorAll<HTMLElement>('.diff-row, .split-row')
  let found: number | null = null
  for (const row of rows) {
    const index = rowLine(row)
    if (index === null) continue
    if (row.getBoundingClientRect().top > y && found !== null) break
    found = index
  }
  return found
}

function rowLine(row: HTMLElement): number | null {
  const value = row.dataset.lineIndex ?? row.querySelector<HTMLElement>('[data-line-index]')?.dataset.lineIndex
  const index = Number(value)
  return value !== undefined && Number.isSafeInteger(index) ? index : null
}

/** The first line of a piece of rows and how many lines it holds, as the piece's element names them. */
function pieceLines(piece: HTMLElement): { count: number; first: number } {
  return { count: Math.max(1, Number(piece.dataset.pieceLines) || 1), first: Number(piece.dataset.pieceStart) || 0 }
}

/**
 * Scrolls the row of `line`, or of the last rendered line before it in its piece, to the top of the view. The pieces
 * are read again on every move, as those reached render their rows; in a piece still empty the line is placed by height.
 */
function scrollLineToTop(view: HTMLElement, line: number) {
  if (line <= 0) { view.scrollTop = 0; return }
  const pieces = [...view.querySelectorAll<HTMLElement>('.diff-chunk')]
  let low = 0
  let high = pieces.length - 1
  while (low < high) {
    const middle = (low + high + 1) >> 1
    if (pieceLines(pieces[middle]).first <= line) low = middle
    else high = middle - 1
  }
  const piece = pieces[low]
  if (!piece) return
  const viewTop = view.getBoundingClientRect().top
  if (piece.dataset.empty !== undefined) {
    const { first, count } = pieceLines(piece)
    const rect = piece.getBoundingClientRect()
    view.scrollTop += rect.top + (Math.min(count, line - first) / count) * rect.height - viewTop
    return
  }
  let found: HTMLElement | null = null
  for (const row of piece.querySelectorAll<HTMLElement>('.diff-row, .split-row')) {
    const index = rowLine(row)
    if (index === null) continue
    if (index > line) break
    found = row
  }
  view.scrollTop += (found ?? piece).getBoundingClientRect().top - viewTop
}

function markStyles(theme: Theme) {
  return {
    '& [data-mark="add"]': { bgcolor: theme.palette.success.main, opacity: 0.7 },
    '& [data-mark="remove"]': { bgcolor: theme.palette.error.main, opacity: 0.7 },
    // Comments and matches take the right half, so they read beside the change marks under them.
    '& [data-mark="thread"]': { bgcolor: theme.palette.primary.main, left: '50%' },
    '& [data-mark="search"]': { bgcolor: theme.palette.secondary.main, left: '50%', opacity: 0.6 },
    '& [data-mark="active"]': { bgcolor: theme.palette.secondary.main, left: 0 },
  }
}
