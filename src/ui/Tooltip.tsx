import { Tooltip as BaseTooltip } from '@base-ui/react/tooltip'
import { type ReactElement, type ReactNode, useEffect, useId, useState } from 'react'

import { type Align, type Side } from './overlayPlace'
import styles from './Tooltip.module.css'

/*
 * A tooltip on its child, which is rendered as the trigger (docs/base-ui-target-api.md, Tooltip): Base UI's Tooltip.
 */

export interface TooltipProps {
  /** Nothing, or an empty text, shows no tooltip. */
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

// The gap MUI's Tooltip kept from its trigger.
const GAP = 14

export function Tooltip({ content, children, side = 'bottom', align = 'center', delay = 'normal', describes, sideOffset = 0, wide, scrollHandoff }: TooltipProps) {
  const handoff = useScrollHandoff(scrollHandoff === true)
  const popupId = useId()
  const [ownOpen, setOwnOpen] = useState(false)
  // An empty tooltip keeps its trigger in place, so the trigger is not mounted again when the content comes back.
  const empty = content === '' || content === null || content === undefined || content === false
  const open = !empty && (scrollHandoff ? handoff.open : ownOpen)
  // As MUI's Tooltip did: a text names the trigger, other content names it while shown, and `describes` describes it.
  // The trigger's own aria-label comes first, as the props of the child win over the trigger's.
  const nameProps = empty ? null : describes
    ? { 'aria-describedby': open ? popupId : undefined }
    : typeof content === 'string' ? { 'aria-label': content } : { 'aria-labelledby': open ? popupId : undefined }
  const popupNames = [styles.popup, wide && styles.wide, scrollHandoff && handoff.scrolled && styles.instant, scrollHandoff && handoff.scrolled && !open && styles.hidden]
  return (
    <BaseTooltip.Root
      disabled={empty}
      disableHoverablePopup
      onOpenChange={(next) => {
        if (!scrollHandoff) setOwnOpen(next)
        else if (next) handoff.show()
        else handoff.hide()
      }}
      open={open}
    >
      <BaseTooltip.Trigger
        closeDelay={0}
        delay={delay === 'slow' ? 600 : 350}
        render={children}
        {...nameProps}
        {...(scrollHandoff ? { 'data-scroll-tooltip': handoff.id } : null)}
      />
      <BaseTooltip.Portal>
        <BaseTooltip.Positioner
          align={align}
          // A scroll hands the tooltip to the row under the pointer, so it does not follow its own row away.
          disableAnchorTracking={scrollHandoff}
          className={styles.positioner}
          side={side}
          sideOffset={GAP + sideOffset}
        >
          <BaseTooltip.Popup className={popupNames.filter(Boolean).join(' ')} id={popupId} role="tooltip">{content}</BaseTooltip.Popup>
        </BaseTooltip.Positioner>
      </BaseTooltip.Portal>
    </BaseTooltip.Root>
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
