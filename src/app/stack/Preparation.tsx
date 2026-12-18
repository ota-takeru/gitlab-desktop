import { useCallback, useEffect, useLayoutEffect, useRef, type ReactNode } from 'react'
import { ScreenReadinessContext, useScreenReady, type HoldScreen } from './context'


/**
 * While `waiting`, tells `onReady` once no read inside holds the screen any more
 * for a whole frame (reads that start from another's data get to start), or after
 * timeoutMs at most. Not waiting, the reads inside hold the screen around it
 * instead, so a screen with kept screens of its own (tabs) waits for theirs.
 */
export function Preparation({ children, onReady, waiting, timeoutMs }: { timeoutMs: number; children: ReactNode; onReady: () => void; waiting: boolean }) {
  const outer = useScreenReady()
  const onReadyRef = useRef(onReady)
  useLayoutEffect(() => { onReadyRef.current = onReady })
  const holds = useRef(0)
  const done = useRef(true)
  const frame = useRef(0)
  const finish = useCallback(() => {
    if (done.current) return
    done.current = true
    onReadyRef.current()
  }, [])
  const check = useCallback(() => {
    cancelAnimationFrame(frame.current)
    frame.current = requestAnimationFrame(() => { if (holds.current === 0) finish() })
  }, [finish])
  const hold = useCallback<HoldScreen>(() => {
    holds.current += 1
    cancelAnimationFrame(frame.current)
    let released = false
    return () => {
      if (released) return
      released = true
      holds.current -= 1
      if (holds.current === 0) check()
    }
  }, [check])
  useEffect(() => {
    if (!waiting) return
    const releaseOuter = outer?.()
    // The reads inside registered their holds in their own effects, which ran before this one.
    done.current = false
    check()
    const timer = setTimeout(finish, timeoutMs)
    return () => {
      done.current = true
      releaseOuter?.()
      clearTimeout(timer)
      cancelAnimationFrame(frame.current)
    }
  }, [check, finish, outer, timeoutMs, waiting])
  return <ScreenReadinessContext.Provider value={waiting ? hold : outer}>{children}</ScreenReadinessContext.Provider>
}
