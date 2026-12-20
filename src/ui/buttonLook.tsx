import type { ReactNode } from 'react'
import styles from './buttonLook.module.css'
import rowStyles from './Row.module.css'

export interface ButtonLook {
  variant?: 'solid' | 'outline' | 'ghost' | 'text'
  tone?: 'primary' | 'neutral' | 'success' | 'danger'
  size?: 'sm' | 'md'
}

export function buttonLook({ variant = 'ghost', tone, size, pressed }: ButtonLook & { pressed?: boolean }) {
  const shown = pressed && variant === 'outline' ? 'solid' : variant
  const accent = tone ?? (shown === 'outline' || shown === 'text' ? 'neutral' : 'primary')
  const names = [
    styles.root,
    styles[shown],
    (shown === 'ghost' || shown === 'text') && rowStyles.edgeControl,
    size === 'sm' && styles.sm,
  ]
  return {
    className: names.filter(Boolean).join(' '),
    tone: pressed && shown === 'ghost' && accent === 'neutral' ? 'primary' : accent,
  }
}

/** The label with its icons, as the look places them. */
export function buttonContent(icon: ReactNode, children: ReactNode, endIcon: ReactNode) {
  return (
    <>
      {icon ? <span className={styles.startIcon}>{icon}</span> : null}
      {children}
      {endIcon ? <span className={styles.endIcon}>{endIcon}</span> : null}
    </>
  )
}
