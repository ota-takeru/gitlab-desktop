import type { KeyboardEvent, PointerEvent } from 'react'
import styles from './ResizeHandle.module.css'

export interface ColumnWidth {
  width: number
  min: number
  max: number
  defaultWidth: number
  label: string
  hint?: string
  onWidthChange: (width: number) => void
}

interface ResizeHandleProps extends ColumnWidth {
  side?: 'start' | 'end'
  overlap?: boolean
  onResizingChange?: (active: boolean) => void
}

export function ResizeHandle({ width, min, max, defaultWidth, label, hint, side = 'start', overlap, onWidthChange, onResizingChange }: ResizeHandleProps) {
  const direction = side === 'start' ? 1 : -1
  const clamp = (value: number) => Math.round(Math.max(min, Math.min(max, value)))
  const resize = (event: KeyboardEvent) => {
    const step = 16 * direction
    const next = event.key === 'ArrowLeft' ? width - step : event.key === 'ArrowRight' ? width + step : event.key === 'Home' ? min : event.key === 'End' ? max : null
    if (next === null) return
    event.preventDefault()
    onWidthChange(clamp(next))
  }
  const start = (event: PointerEvent<HTMLDivElement>) => {
    const handle = event.currentTarget
    const column = handle.parentElement
    if (!column || event.button !== 0) return
    event.preventDefault()
    const { clientX, pointerId } = event
    let latest = width
    handle.setPointerCapture?.(pointerId)
    onResizingChange?.(true)
    const move = (moved: globalThis.PointerEvent) => {
      if (moved.pointerId !== pointerId) return
      latest = clamp(width + direction * (moved.clientX - clientX))
      column.style.setProperty('--resize-preview', `${latest}px`)
    }
    const finish = (end: globalThis.PointerEvent) => {
      if (end.pointerId !== pointerId) return
      handle.removeEventListener('pointermove', move)
      handle.removeEventListener('pointerup', finish)
      handle.removeEventListener('pointercancel', finish)
      handle.removeEventListener('lostpointercapture', finish)
      column.style.removeProperty('--resize-preview')
      onResizingChange?.(false)
      if (end.type === 'pointerup' && latest !== width) onWidthChange(latest)
    }
    handle.addEventListener('pointermove', move)
    handle.addEventListener('pointerup', finish)
    handle.addEventListener('pointercancel', finish)
    handle.addEventListener('lostpointercapture', finish)
  }
  return <div aria-label={label} aria-orientation="vertical" aria-valuemax={max} aria-valuemin={min} aria-valuenow={width}
    className={styles.handle} data-side={side} data-overlap={overlap || undefined} onDoubleClick={() => onWidthChange(clamp(defaultWidth))}
    onKeyDown={resize} onPointerDown={start} role="separator" tabIndex={0} title={hint} />
}
