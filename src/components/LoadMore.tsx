import { useEffect, useRef, type ReactNode, type RefObject } from 'react'

interface LoadMoreProps {
  children: ReactNode
  className: string
  rootRef: RefObject<HTMLDivElement | null>
  rootMargin: string
  onLoad?: () => void
}

export function LoadMore({ children, className, rootRef, rootMargin, onLoad }: LoadMoreProps) {
  const sentinelRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const sentinel = sentinelRef.current
    if (!onLoad || !sentinel || typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver((entries) => { if (entries.some((entry) => entry.isIntersecting)) onLoad() }, { root: rootRef.current, rootMargin })
    observer.observe(sentinel)
    return () => observer.disconnect()
  }, [onLoad, rootMargin, rootRef])
  return <div className={className} ref={sentinelRef}>{children}</div>
}
