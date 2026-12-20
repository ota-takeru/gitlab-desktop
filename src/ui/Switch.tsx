import { Switch as BaseSwitch } from '@base-ui/react/switch'
import type { ComponentPropsWithRef } from 'react'
import { ChoiceLabel } from './ChoiceLabel'
import styles from './Switch.module.css'

/*
 * A switch, with its label when one is given (docs/base-ui-target-api.md, Switch): Base UI's Switch as a native
 * <button>, inside a <label> that names it.
 */

type NativeProps = Omit<ComponentPropsWithRef<'span'>, 'aria-checked' | 'children' | 'color' | 'defaultChecked' | 'onChange' | 'ref' | 'style'>

export interface SwitchProps extends NativeProps {
  checked: boolean
  onCheckedChange: (checked: boolean) => void
  /** The visible label. Without it, give `aria-label`. */
  children?: string
  disabled?: boolean
  /** sm uses a caption-sized label, for a switch among the conditions of a list. */
  size?: 'sm' | 'md'
}

export function Switch({ checked, onCheckedChange, children, disabled, size, className, ...props }: SwitchProps) {
  return (
    <BaseSwitch.Root
      checked={checked}
      className={children === undefined && className ? `${styles.root} ${className}` : styles.root}
      disabled={disabled}
      nativeButton
      onCheckedChange={(next) => onCheckedChange(next)}
      render={children === undefined ? <button type="button" /> : (buttonProps) => (
        <ChoiceLabel buttonProps={buttonProps} className={className} disabled={disabled} textClassName={size === 'sm' ? styles.smallText : undefined}>{children}</ChoiceLabel>
      )}
      {...(props as ComponentPropsWithRef<typeof BaseSwitch.Root>)}
    >
      <span aria-hidden className={styles.track} />
      <BaseSwitch.Thumb className={styles.thumb} />
    </BaseSwitch.Root>
  )
}
