import { registerScrollItem, scrollController } from './scrollController'
import { useImperativeHandle, useLayoutEffect, useRef, type ComponentPropsWithRef, type RefObject } from 'react'
import { ScrollContext } from './useScrollElement'
import styles from './Scroll.module.css'

type ScrollProps = ComponentPropsWithRef<'div'> & {
  itemId?: string
  position?: RefObject<number | null>
  focusGutter?: boolean
  horizontalBarOnly?: boolean
}

export function Scroll({ children, className, ref, position, itemId, focusGutter, horizontalBarOnly, ...props }: ScrollProps) {
  const element = useRef<HTMLDivElement>(null)
  useImperativeHandle(ref, () => element.current!, [])
  useLayoutEffect(() => {
    if (itemId) return registerScrollItem(element.current, itemId)
  }, [itemId])
  // Hidden tabs retain their DOM position. A discarded tab needs a copy for remount.
  useLayoutEffect(() => {
    const host = element.current
    if (!position || !host) return
    return scrollController(host).track(position)
  }, [position])
  return <div {...props} data-scroll-area="" className={[styles.scroll, focusGutter && styles.focusGutter, horizontalBarOnly && styles.horizontalBarOnly, className].filter(Boolean).join(' ')} ref={element}>
    <ScrollContext value={element}>{children}</ScrollContext>
  </div>
}
