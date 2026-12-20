import type { ComponentPropsWithRef } from 'react'
import styles from './Spinner.module.css'

/* A spinning ring for work in progress (docs/base-ui-target-api.md, Spinner). */

type NativeProps = Omit<ComponentPropsWithRef<'span'>, 'aria-label' | 'children' | 'color' | 'role' | 'style'>

export interface SpinnerProps extends NativeProps {
  /** sm is 16 px and md is 20 px. */
  size?: 'sm' | 'md'
  /** The progress bar's name, when no text beside it says what is loading. */
  label?: string
}

export function Spinner({ size = 'md', label, className, ...props }: SpinnerProps) {
  return (
    <span aria-label={label} className={[styles.spinner, styles[size], className].filter(Boolean).join(' ')} role="progressbar" {...props}>
      <svg className={styles.ring} viewBox="22 22 44 44">
        <circle className={styles.arc} cx="44" cy="44" fill="none" r="20.2" strokeWidth="3.6" />
      </svg>
    </span>
  )
}
