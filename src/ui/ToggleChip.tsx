import { Toggle } from '@base-ui/react/toggle'
import type { ComponentPropsWithRef, ReactElement, ReactNode } from 'react'
import { chipLook, chipStyles } from './chipLook'
import styles from './ToggleChip.module.css'

/*
 * A chip that turns something on or off, such as a filter (docs/base-ui-target-api.md, ToggleChip): Base UI's
 * Toggle, with the chip look.
 */

type NativeProps = Omit<ComponentPropsWithRef<'button'>, 'aria-busy' | 'aria-pressed' | 'children' | 'color' | 'onClick' | 'style' | 'type' | 'value' | 'defaultValue'>

export interface ToggleChipProps extends NativeProps {
  pressed: boolean
  /** Called with the state the chip asks for, the opposite of pressed. */
  onPressedChange: (pressed: boolean) => void
  children: ReactNode
  icon?: ReactElement
  disabled?: boolean
  /** The change is being sent: sets `aria-busy`. */
  busy?: boolean
  /** `md` is as tall as a small field, for a choice pressed often. */
  size?: 'sm' | 'md'
}

export function ToggleChip(props: ToggleChipProps) {
  return <ChipToggle {...props} reaction={false} />
}

export function ReactionChip(props: Omit<ToggleChipProps, 'size'>) {
  return <ChipToggle {...props} reaction />
}

function ChipToggle({ pressed, onPressedChange, children, icon, busy, size = 'sm', reaction, className, ...props }: ToggleChipProps & { reaction: boolean }) {
  const names = chipLook(pressed && !reaction, true, reaction && styles.reaction, size === 'md' && styles.md, className)
  return (
    <Toggle data-tone={pressed ? 'primary' : 'neutral'} aria-busy={busy || undefined} className={names} onPressedChange={onPressedChange} pressed={pressed} {...props}>
      {icon ? <span className={chipStyles.icon}>{icon}</span> : null}
      <span className={reaction ? `${chipStyles.label} ${styles.reactionLabel}` : chipStyles.label}>{children}</span>
    </Toggle>
  )
}
