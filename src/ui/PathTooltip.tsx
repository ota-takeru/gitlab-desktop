import { Tooltip as BaseTooltip } from '@base-ui/react/tooltip'
import { useRender } from '@base-ui/react/use-render'
import { createContext, type ReactElement, type ReactNode, useContext, useEffect, useId, useMemo, useRef, useState } from 'react'

import type { Align, Side } from './overlayPlace'
import { textClass } from './textClass'
import styles from './PathTooltip.module.css'
import tooltip from './Tooltip.module.css'

interface PathData {
  directory: string
  name: string
  oldPath?: string
  notes?: string[]
  side: Side
  align: Align
}

const GroupContext = createContext<{ id: string; popupId: string } | null>(null)

/** One popup for all the rows in a file list. */
export function PathTooltipGroup({ children }: { children: ReactNode }) {
  return <PathTooltipGroupBase followScroll>{children}</PathTooltipGroupBase>
}

function PathTooltipGroupBase({ children, followScroll }: { children: ReactNode; followScroll: boolean }) {
  const id = useId()
  const popupId = useId()
  const group = useMemo(() => ({ id, popupId }), [id, popupId])
  const [handle] = useState(() => BaseTooltip.createHandle<PathData>())
  const [scrolled, setScrolled] = useState(false)
  const [open, setOpen] = useState(false)
  const active = useRef<string | null>(null)
  const hovering = useRef(false)

  useEffect(() => {
    if (!followScroll) return
    let pointer: { x: number; y: number } | undefined
    const track = (event: PointerEvent) => { pointer = { x: event.clientX, y: event.clientY } }
    const forget = (event: PointerEvent) => { if (!event.relatedTarget) pointer = undefined }
    const follow = () => {
      if (!pointer || !hovering.current) return
      const trigger = document.elementFromPoint(pointer.x, pointer.y)?.closest<HTMLElement>('[data-path-tooltip-group]')
      const next = trigger?.dataset.pathTooltipGroup === id ? trigger.id : null
      if (next === active.current) return
      setScrolled(true)
      if (next) handle.open(next)
      else handle.close()
    }
    document.addEventListener('pointermove', track, { capture: true, passive: true })
    document.addEventListener('pointerout', forget, { capture: true, passive: true })
    document.addEventListener('scroll', follow, { capture: true, passive: true })
    return () => {
      document.removeEventListener('pointermove', track, true)
      document.removeEventListener('pointerout', forget, true)
      document.removeEventListener('scroll', follow, true)
    }
  }, [followScroll, handle, id])

  return <BaseTooltip.Root handle={handle} disableHoverablePopup onOpenChange={(next, details) => {
    setOpen(next)
    if (next) {
      active.current = details.trigger?.id ?? null
      if (details.reason !== 'imperative-action') {
        setScrolled(false)
        hovering.current = details.reason === 'trigger-hover'
      }
    } else {
      active.current = null
      if (details.reason !== 'imperative-action') hovering.current = false
    }
  }}>
    {({ payload }) => <GroupContext value={group}>
      {children}
      <BaseTooltip.Portal>
        <BaseTooltip.Positioner align={payload?.align ?? 'center'} className={tooltip.positioner} disableAnchorTracking side={payload?.side ?? 'right'} sideOffset={14}>
          <BaseTooltip.Popup id={popupId} role="tooltip" className={[tooltip.popup, styles.wide, scrolled && styles.instant, scrolled && !open && styles.hidden].filter(Boolean).join(' ')}>
            {payload ? <>
              <div className={`${textClass(undefined, { mono: true })} ${styles.path}`} dir="ltr">
                {payload.oldPath ? <div className={styles.folder}>{payload.oldPath} →</div> : null}
                {payload.directory ? <div className={styles.folder}>{payload.directory}/</div> : null}
                <div className={textClass(undefined, { weight: 'bold' })}>{payload.name}</div>
              </div>
              {payload.notes?.map((note) => <div key={note}>{note}</div>)}
            </> : null}
          </BaseTooltip.Popup>
        </BaseTooltip.Positioner>
      </BaseTooltip.Portal>
    </GroupContext>}
  </BaseTooltip.Root>
}

export function PathTooltip(props: {
  children: ReactElement
  directory: string
  name: string
  oldPath?: string
  notes?: string[]
  side?: Side
  align?: Align
}) {
  const group = useContext(GroupContext)
  if (!group) return <PathTooltipGroupBase followScroll={false}><PathTrigger {...props} /></PathTooltipGroupBase>
  return <PathTrigger {...props} />
}

function PathTrigger({ children, directory, name, oldPath, notes, side = 'right', align = 'center' }: Parameters<typeof PathTooltip>[0]) {
  const group = useContext(GroupContext)!
  const id = useId()
  return <BaseTooltip.Trigger<PathData> id={id} data-path-tooltip-group={group.id} delay={350} closeDelay={0}
    payload={{ directory, name, oldPath, notes, side, align }}
    render={(props, state) => <TriggerElement element={children} props={props} describedBy={state.open ? group.popupId : undefined} />}
  />
}

function TriggerElement({ element, props, describedBy }: { element: ReactElement; props: object; describedBy?: string }) {
  return useRender({ render: element, props: { ...props, 'aria-describedby': describedBy } })
}
