import MuiTooltip, { type TooltipProps } from '@mui/material/Tooltip'
import { isValidElement, useCallback, useId, useLayoutEffect, useRef, type ElementType, type SyntheticEvent, type ReactElement, type Ref } from 'react'

export type { TooltipProps }

/*
 * MUI's Tooltip, with the same props, that does not render again when its trigger mounts or when the screen it is on is
 * hidden or shown.
 *
 * MUI's Tooltip keeps its trigger's node in state, through the trigger's ref. So each Tooltip, and its trigger, rendered
 * a second time as it mounted. And a screen KeepAlive hides stays in the page, but React detaches its refs and attaches
 * them again when it shows, so every Tooltip on the screen rendered again each time a tab or a merge request was
 * switched: 300 to 1,900 renders a switch in the render audit of 2026-12-11. Here MUI gets the node only when the pointer,
 * the focus or a touch first reaches the trigger, or when the caller opens the Tooltip, and again only when it changes.
 */
export default function Tooltip({ children, id, ...props }: TooltipProps) {
  const ownId = useId()
  const tooltipId = id ?? ownId
  const trigger = (isValidElement(children) ? children : <span>{children}</span>) as ReactElement<Record<string, unknown>>
  // The trigger's own props go to MUI, which joins its handlers and class with them, as it does with a plain trigger.
  return <MuiTooltip id={tooltipId} {...props}><HeldTrigger {...trigger.props} opened={props.open === true} tooltipId={tooltipId} trigger={trigger} /></MuiTooltip>
}

type Handler = ((event: SyntheticEvent) => void) | undefined
type HeldTriggerProps = Record<string, unknown> & {
  onFocus?: Handler
  onMouseOver?: Handler
  onTouchStart?: Handler
  opened: boolean
  ref?: Ref<Element>
  tooltipId: string
  trigger: ReactElement<Record<string, unknown>>
}

function HeldTrigger({ onFocus, onMouseOver, onTouchStart, opened, ref: toTooltip, tooltipId, trigger, ...props }: HeldTriggerProps) {
  const toTrigger = (trigger.props as { ref?: Ref<Element> }).ref
  const attached = useRef<Element | null>(null)
  const passed = useRef<Element | null>(null)
  const pass = useCallback(() => {
    if (!attached.current || attached.current === passed.current) return
    passed.current = attached.current
    setRef(toTooltip, attached.current)
  }, [toTooltip])
  const attach = useCallback((node: Element | null) => {
    setRef(toTrigger, node)
    attached.current = node
    if (node) {
      // A trigger drawn as a new node while MUI has the old one gives MUI the new one.
      if (passed.current) pass()
    } else if (passed.current && document.getElementById(tooltipId)) {
      // A hidden screen's node stays in the page and comes back as it was, so MUI is not told. A Tooltip open on it is
      // closed, as MUI closes it when its trigger goes, rather than left over the screen that shows instead.
      passed.current = null
      setRef(toTooltip, null)
    }
  }, [pass, toTooltip, toTrigger, tooltipId])
  useLayoutEffect(() => {
    if (opened) pass()
  }, [opened, pass])
  // The trigger drawn again with MUI's props (its own among them, see Tooltip), as cloneElement would.
  const Trigger = trigger.type as ElementType
  return <Trigger {...props} onFocus={(event: SyntheticEvent) => { pass(); onFocus?.(event) }} onMouseOver={(event: SyntheticEvent) => { pass(); onMouseOver?.(event) }} onTouchStart={(event: SyntheticEvent) => { pass(); onTouchStart?.(event) }} ref={attach} />
}

function setRef(ref: Ref<Element> | undefined, node: Element | null) {
  if (typeof ref === 'function') ref(node)
  else if (ref) ref.current = node
}
