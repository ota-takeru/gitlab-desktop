import type { ComponentPropsWithRef } from 'react'
import styles from './Spinner.module.css'

/* A spinning ring for work in progress (docs/base-ui-target-api.md, Spinner). */

type NativeProps = Omit<ComponentPropsWithRef<'span'>, 'aria-label' | 'children' | 'color' | 'role' | 'style'>

export interface SpinnerProps extends NativeProps {
  /** The diameter in px. */
  size?: 16 | 20
  /** The progress bar's name, when no text beside it says what is loading. */
  label?: string
}

export function Spinner({ size = 20, label, className, ...props }: SpinnerProps) {
  return (
    <span aria-label={label} className={[styles.spinner, size === 16 ? styles.size16 : styles.size20, className].filter(Boolean).join(' ')} role="progressbar" {...props}>
      <svg className={styles.ring} viewBox="22 22 44 44">
        <circle className={styles.arc} cx="44" cy="44" fill="none" r="20.2" strokeWidth="3.6" />
      </svg>
    </span>
  )
}
