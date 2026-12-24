import { useEffect, useRef, useState, type RefObject } from 'react'

import { grid } from '../tokens'

/** What fills the height of a picture up to the grid, measured whenever its size changes. */
export function useGridRest<T extends HTMLElement>(): [RefObject<T | null>, number] {
  const ref = useRef<T | null>(null)
  const [rest, setRest] = useState(0)
  useEffect(() => {
    const element = ref.current
    if (!element || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => {
      const height = element.getBoundingClientRect().height
      setRest(Math.ceil(height / grid - 0.01) * grid - height)
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  return [ref, rest]
}
