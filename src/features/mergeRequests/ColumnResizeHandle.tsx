import { startResizeDrag } from '../shared/resizeDrag'
import styles from './ColumnResizeHandle.module.css'

/** Pixels per arrow key press. */
const KEY_STEP = 16

/**
 * Drags the right edge of a column. While dragging only the column's own style changes, so a long diff beside it
 * does not render again for every move; `onCommit` gets the width when the drag ends.
 */
export function ColumnResizeHandle({ column, defaultWidth, hint, label, max, min, onCommit, width }: { column: React.RefObject<HTMLElement | null>; defaultWidth: number; hint: string; label: string; max: number; min: number; onCommit: (width: number) => void; width: number }) {
  const clamp = (next: number) => Math.round(Math.min(max, Math.max(min, next)))
  const startDrag = (event: React.PointerEvent<HTMLElement>) => {
    startResizeDrag(event, width, clamp, (dragged) => {
      if (column.current) column.current.style.flexBasis = `${dragged}px`
    }, (dragged) => {
      // A click that moved nothing must not save a width the pane has only narrowed for now.
      if (dragged !== width) onCommit(dragged)
    })
  }
  const resizeWithKey = (event: React.KeyboardEvent) => {
    const next = event.key === 'ArrowLeft' ? width - KEY_STEP : event.key === 'ArrowRight' ? width + KEY_STEP : event.key === 'Home' ? min : event.key === 'End' ? max : null
    if (next === null) return
    event.preventDefault()
    onCommit(clamp(next))
  }
  // In the gap beside the column, with a line in its middle when pointed at or focused.
  return <div aria-label={label} aria-orientation="vertical" aria-valuemax={max} aria-valuemin={min} aria-valuenow={width} onDoubleClick={() => onCommit(clamp(defaultWidth))} onKeyDown={resizeWithKey} onPointerDown={startDrag} role="separator" tabIndex={0} title={hint} className={styles.handle} />
}
