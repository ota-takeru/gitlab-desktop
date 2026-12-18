import { scrollController } from './scrollController'
import { useImperativeHandle, useLayoutEffect, useRef, type ComponentPropsWithRef, type RefObject } from 'react'
import { ScrollContext } from './useScrollElement'
import styles from './Scroll.module.css'

type ScrollProps = ComponentPropsWithRef<'div'> & {
  position?: RefObject<number | null>
  horizontalBarOnly?: boolean
}

export function Scroll({ children, className, ref, position, horizontalBarOnly, ...props }: ScrollProps) {
  const element = useRef<HTMLDivElement>(null)
  useImperativeHandle(ref, () => element.current!, [])
  // Hidden tabs retain their DOM position. A discarded tab needs a copy for remount.
  useLayoutEffect(() => {
    const host = element.current
    if (!position || !host) return
    return scrollController(host).track(position)
  }, [position])
  return <div {...props} data-scroll-area="" className={[styles.scroll, horizontalBarOnly && styles.horizontalBarOnly, className].filter(Boolean).join(' ')} ref={element}>
    <ScrollContext value={element}>{children}</ScrollContext>
  </div>
}
