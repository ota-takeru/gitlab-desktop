import { useRef, type ReactNode } from 'react'
import { TabScrollBoxContext } from './tabScrollBoxContext'

/**
 * The box one MR tab scrolls in, below the MR header. Every tab has its own, of the same size whichever tab is
 * shown, so showing a kept tab lays out nothing around it and finds it where it was left.
 * What is inside and needs the box takes it from here (useScrollBox), rather than from the page's layout.
 */
export function TabScrollBox({ children, className, onBox }: { children: ReactNode; className: string; onBox?: (box: HTMLDivElement | null) => void }) {
  const box = useRef<HTMLDivElement | null>(null)
  return (
    <div className={className} ref={(element) => { box.current = element; onBox?.(element) }}>
      <TabScrollBoxContext value={box}>{children}</TabScrollBoxContext>
    </div>
  )
}
