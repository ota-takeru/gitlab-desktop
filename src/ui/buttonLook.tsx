// The kinds of Button and ButtonLink (docs/base-ui-target-api.md, "Buttons"), and the classes that show them.
import type { ReactNode } from 'react'
import styles from './buttonLook.module.css'
import rowStyles from './Row.module.css'

export type ButtonKind = 'primary' | 'secondary' | 'plain' | 'neutral' | 'quiet'

interface Look {
  danger?: boolean
  compact?: boolean
  pressed?: boolean
  tone?: 'muted' | 'success'
}

export function buttonLook(kind: ButtonKind, { danger, compact, pressed, tone }: Look) {
  // A pressed secondary button fills, and a pressed neutral one takes the primary colour, as the switches did.
  const shown = kind === 'secondary' && pressed ? 'primary' : kind === 'neutral' && pressed ? 'plain' : kind
  const frameless = shown === 'plain' || shown === 'neutral' || shown === 'quiet'
  const names = [
    styles.root,
    shown === 'primary' && styles.filled,
    shown === 'secondary' && styles.framed,
    frameless && styles.frameless,
    frameless && rowStyles.edgeControl,
    shown === 'plain' && styles.plain,
    shown === 'neutral' && styles.neutral,
    shown === 'quiet' && styles.quiet,
    danger && styles.danger,
    tone === 'muted' && styles.muted,
    tone === 'success' && styles.success,
    compact && styles.compact,
  ]
  return { className: names.filter(Boolean).join(' ') }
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
