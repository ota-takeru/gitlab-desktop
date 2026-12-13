/**
 * Follows a primary-button drag that starts on a resize handle. The handle captures the pointer, so the drag keeps
 * its col-resize cursor and its moves wherever the pointer goes. `onMove` gets each clamped width; `onEnd` gets the
 * last one when the button is released or the drag is cancelled. Returns whether a drag began.
 */
export function startResizeDrag(event: React.PointerEvent<HTMLElement>, width: number, clamp: (width: number) => number, onMove: (width: number) => void, onEnd: (width: number) => void): boolean {
  if (event.button !== 0) return false
  // No text is selected while dragging.
  event.preventDefault()
  const handle = event.currentTarget
  const startX = event.clientX
  let latest = width
  handle.setPointerCapture?.(event.pointerId)
  const move = (moved: PointerEvent) => {
    latest = clamp(width + moved.clientX - startX)
    onMove(latest)
  }
  const finish = () => {
    handle.removeEventListener('pointermove', move)
    handle.removeEventListener('pointerup', finish)
    handle.removeEventListener('pointercancel', finish)
    onEnd(latest)
  }
  handle.addEventListener('pointermove', move)
  handle.addEventListener('pointerup', finish)
  handle.addEventListener('pointercancel', finish)
  return true
}
