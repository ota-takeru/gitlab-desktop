import MuiTooltip, { type TooltipProps as MuiTooltipProps } from '@mui/material/Tooltip'
import { type ReactElement, type ReactNode, useEffect, useId, useState } from 'react'

import { type Align, type Side } from './overlayPlace'

/*
 * A tooltip on its child, which is rendered as the trigger (docs/base-ui-target-api.md, Tooltip). For now it is
 * MUI's Tooltip inside (D4 of docs/base-ui-migration.md): s2-overlays-calls changes the call sites,
 * s2-overlays-internals the inside.
 */

export interface TooltipProps {
  content: ReactNode
  /** The trigger. It must take a ref. */
  children: ReactElement
  side?: Side
  align?: Align
  /** `slow` waits 600 ms, for a tooltip that only repeats a cut-off text. */
  delay?: 'normal' | 'slow'
  /** The content describes the trigger (`aria-describedby`) instead of naming it (`aria-label`). */
  describes?: boolean
  /** The distance from the trigger in px, along `side`; negative moves it closer. */
  sideOffset?: number
  /** Up to 640 px or 80% of the window wide, for a long path. */
  wide?: boolean
  /**
   * When the page scrolls under a still pointer, the tooltip passes at once to the trigger that is now under the
   * pointer, and does not move with its own trigger. For the rows of a long list, such as the file paths.
   */
  scrollHandoff?: boolean
}

const PLACEMENT = { center: '', end: '-end', start: '-start' } as const

export function Tooltip({ content, children, side = 'bottom', align = 'center', delay = 'normal', describes, sideOffset, wide, scrollHandoff }: TooltipProps) {
  const handoff = useScrollHandoff(scrollHandoff === true)
  const slotProps: MuiTooltipProps['slotProps'] = {}
  if (sideOffset !== undefined) slotProps.popper = { modifiers: [{ name: 'offset', options: { offset: [0, sideOffset] } }] }
  if (wide) slotProps.tooltip = { sx: { maxWidth: 'min(640px, 80vw)' } }
  if (scrollHandoff) {
    // Popper's own scroll listener would move the tooltip with its row; a scroll hands it to the row under the pointer instead.
    slotProps.popper = { popperOptions: { modifiers: [{ name: 'eventListeners', options: { scroll: false } }] } }
    // Closing, the tooltip is placed once more by its row, already scrolled away, so it is hidden in that same render.
    if (handoff.scrolled && !handoff.open) slotProps.popper.sx = { visibility: 'hidden' }
    if (handoff.scrolled) slotProps.transition = { timeout: 0 }
  }
  return (
    <MuiTooltip
      describeChild={describes}
      enterDelay={delay === 'slow' ? 600 : undefined}
      placement={`${side}${PLACEMENT[align]}`}
      slotProps={slotProps}
      title={content}
      {...(scrollHandoff ? { 'data-scroll-tooltip': handoff.id, onClose: handoff.hide, onOpen: handoff.show, open: handoff.open } : null)}
    >
      {children}
    </MuiTooltip>
  )
}

/** Each scroll-handoff tooltip on screen, by the id its trigger carries, told by a scroll whether the pointer is now on it. */
const triggers = new Map<string, (open: boolean) => void>()
let pointer: { x: number; y: number } | undefined
let shown: string | undefined

const trackPointer = (event: PointerEvent) => { pointer = { x: event.clientX, y: event.clientY } }
const forgetPointer = (event: PointerEvent) => { if (!event.relatedTarget) pointer = undefined }
// A scroll moves the rows but sends no pointer events until it ends, so the trigger under the pointer is looked up here.
const followPointer = () => {
  if (!pointer) return
  const hit = document.elementFromPoint(pointer.x, pointer.y)?.closest<HTMLElement>('[data-scroll-tooltip]')?.dataset.scrollTooltip
  if (hit === shown) return
  if (shown) triggers.get(shown)?.(false)
  shown = hit && triggers.has(hit) ? hit : undefined
  if (shown) triggers.get(shown)?.(true)
}

function register(id: string, show: (open: boolean) => void) {
  if (triggers.size === 0) {
    document.addEventListener('pointermove', trackPointer, { capture: true, passive: true })
    document.addEventListener('pointerout', forgetPointer, { capture: true, passive: true })
    document.addEventListener('scroll', followPointer, { capture: true, passive: true })
  }
  triggers.set(id, show)
  return () => {
    triggers.delete(id)
    if (shown === id) shown = undefined
    if (triggers.size > 0) return
    pointer = undefined
    document.removeEventListener('pointermove', trackPointer, { capture: true })
    document.removeEventListener('pointerout', forgetPointer, { capture: true })
    document.removeEventListener('scroll', followPointer, { capture: true })
  }
}

function useScrollHandoff(enabled: boolean) {
  const id = useId()
  const [open, setOpen] = useState(false)
  // Shown or hidden by a scroll, the tooltip comes and goes at once, keeping up with the rows passing under the pointer.
  const [scrolled, setScrolled] = useState(false)
  useEffect(() => enabled ? register(id, (next) => { setScrolled(true); setOpen(next) }) : undefined, [enabled, id])
  const show = () => { shown = id; setScrolled(false); setOpen(true) }
  const hide = () => { if (shown === id) shown = undefined; setOpen(false) }
  return { hide, id, open, scrolled, show }
}
