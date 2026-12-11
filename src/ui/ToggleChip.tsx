import Chip from '@mui/material/Chip'
import type { ComponentPropsWithRef, ReactElement, ReactNode } from 'react'
import styles from './ToggleChip.module.css'

/*
 * A chip that turns something on or off, such as a filter (docs/base-ui-target-api.md, ToggleChip). For now it is
 * MUI's Chip inside (D4 of docs/base-ui-migration.md): this step changes the call sites, s2-actions-internals the
 * inside.
 */

type NativeProps = Omit<ComponentPropsWithRef<'div'>, 'aria-busy' | 'aria-pressed' | 'children' | 'color' | 'onClick' | 'style'>

export interface ToggleChipProps extends NativeProps {
  pressed: boolean
  /** Called with the state the chip asks for, the opposite of pressed. */
  onPressedChange: (pressed: boolean) => void
  label: ReactNode
  icon?: ReactElement
  disabled?: boolean
  /** The change is being sent: sets `aria-busy`. */
  busy?: boolean
  /** An emoji reaction: 28 px, with the emoji and its count as the label; pressed shows in the primary colour, not filled. */
  reaction?: boolean
}

export function ToggleChip({ pressed, onPressedChange, label, icon, busy, reaction, className, ...props }: ToggleChipProps) {
  return (
    <Chip
      aria-busy={busy || undefined}
      aria-pressed={pressed}
      className={[className, reaction && styles.reaction].filter(Boolean).join(' ') || undefined}
      classes={reaction ? { label: styles.reactionLabel } : undefined}
      color={pressed ? 'primary' : 'default'}
      icon={icon}
      label={label}
      onClick={() => onPressedChange(!pressed)}
      size="small"
      variant={pressed && !reaction ? 'filled' : 'outlined'}
      {...props}
    />
  )
}
