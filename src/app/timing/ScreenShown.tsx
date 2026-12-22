import { memo, useEffectEvent, useLayoutEffect, useRef } from 'react'

import { noteShown, type ContentSize, type ShownContent } from '../../lib/timings/recorder'
import { useScreenActive, useScreenReady } from '../stack/context'

/**
 * Notes when the content it is rendered with shows, for the record of how long opening it took. A component of its
 * own, drawing nothing, so the screen does not render again for it; with a `size` that stays the same it does not
 * render again with the screen either. In a kept screen its effects run again each time the screen shows; one returned to
 * before it was hidden, while the next was still fading in over it, only becomes active again.
 */
export const ScreenShown = memo(function ScreenShown({ content, size }: { content: ShownContent; size?: () => ContentSize }) {
  // A screen being prepared is in the page, but out of sight.
  const heldBack = useScreenReady() !== null
  const active = useScreenActive()
  const shownBefore = useRef(false)
  const left = useRef(false)
  const note = useEffectEvent(() => {
    noteShown(content, shownBefore.current, size)
    shownBefore.current = true
    left.current = false
  })
  useLayoutEffect(() => { if (!heldBack) note() }, [heldBack])
  useLayoutEffect(() => {
    if (!active) return
    if (left.current) note()
    return () => { left.current = true }
  }, [active])
  return null
})
