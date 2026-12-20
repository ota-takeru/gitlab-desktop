import type { MouseEvent, ReactNode } from 'react'
import { Bar } from './Row'
import styles from './Field.module.css'

export interface InputFrameProps {
  className?: string
  children: ReactNode
  /** sm is 28 px for a toolbar. md is the default. */
  size?: 'sm' | 'md'
  /** Shown before the text, such as a search icon. */
  leading?: ReactNode
  /** Shown after the text, such as a submit button or a match count. */
  trailing?: ReactNode
}

export function InputFrame({ children, className, size, leading, trailing }: InputFrameProps) {
  const frame = [
    styles.frame,
    size === 'sm' && styles.sm,
    leading !== undefined && styles.leading,
    trailing !== undefined && styles.trailing,
    className,
  ].filter(Boolean).join(' ')
  const focusControl = (event: MouseEvent<HTMLDivElement>) => {
    if (event.target === event.currentTarget) event.currentTarget.querySelector<HTMLElement>(':scope > input, :scope > textarea')?.focus()
  }
  return (
    <div className={frame} data-field="" onClick={focusControl}>
      {leading === undefined ? null : <div className={`${styles.adornment} ${styles.start}`}>{leading}</div>}
      {children}
      {trailing === undefined ? null : <Bar className={`${styles.adornment} ${styles.end}`} end={trailing} />}
    </div>
  )
}
