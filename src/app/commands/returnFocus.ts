/** Preserve focus if the reader has already moved out of the closing editor. */
export function returnFocus(target?: HTMLElement | null, editor?: HTMLElement | null) {
  const active = document.activeElement
  if (target?.isConnected && (!active || active === document.body || editor?.contains(active))) {
    target.focus({ preventScroll: true })
  }
}
