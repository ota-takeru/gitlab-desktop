import { Tooltip as BaseTooltip } from '@base-ui/react/tooltip'
import { type ReactElement, type ReactNode, useId, useState } from 'react'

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
  /**
   * The content describes the trigger (`aria-describedby`) while shown, for content that adds to the trigger's name.
   * Without it the tooltip is for the eye only: the trigger names itself, by its text or its own `aria-label`.
   */
  describes?: boolean
  /** The distance from the trigger in px, along `side`; negative moves it closer. */
  sideOffset?: number
}

// The gap MUI's Tooltip kept from its trigger.
const GAP = 14

export function Tooltip({ content, children, side = 'bottom', align = 'center', delay = 'normal', describes, sideOffset = 0 }: TooltipProps) {
  const popupId = useId()
  const [ownOpen, setOwnOpen] = useState(false)
  // An empty tooltip keeps its trigger in place, so the trigger is not mounted again when the content comes back.
  const empty = content === '' || content === null || content === undefined || content === false
  const open = !empty && ownOpen
  // The tooltip never names its trigger, which has a name of its own whether the tooltip is shown or not.
  const describeProps = describes && open ? { 'aria-describedby': popupId } : null

  return (
    <BaseTooltip.Root
      disabled={empty}
      disableHoverablePopup
      onOpenChange={setOwnOpen}
      open={open}
    >
      <BaseTooltip.Trigger
        closeDelay={0}
        delay={delay === 'slow' ? 600 : 350}
        render={children}
        {...describeProps}
      />
      <BaseTooltip.Portal>
        <BaseTooltip.Positioner
          align={align}
          className={styles.positioner}
          side={side}
          sideOffset={GAP + sideOffset}
        >
          <BaseTooltip.Popup className={styles.popup} id={popupId} role="tooltip">{content}</BaseTooltip.Popup>
        </BaseTooltip.Positioner>
      </BaseTooltip.Portal>
    </BaseTooltip.Root>
  )
}
