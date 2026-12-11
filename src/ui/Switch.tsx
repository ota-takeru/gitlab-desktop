import { Switch as BaseSwitch } from '@base-ui/react/switch'
import type { ComponentPropsWithRef } from 'react'
import styles from './Switch.module.css'
import choice from './choice.module.css'

/*
 * A switch, with its label when one is given (docs/base-ui-target-api.md, Switch): Base UI's Switch as a native
 * <button>, inside a <label> that names it.
 */

type NativeProps = Omit<ComponentPropsWithRef<'span'>, 'aria-checked' | 'children' | 'color' | 'defaultChecked' | 'onChange' | 'ref' | 'style'>

export interface SwitchProps extends NativeProps {
  checked: boolean
  onCheckedChange: (checked: boolean) => void
  /** The visible label. Without it, give `aria-label`. */
  label?: string
  disabled?: boolean
  /** A caption-sized label, for a switch among the conditions of a list. */
  compact?: boolean
}

export function Switch({ checked, onCheckedChange, label, disabled, compact, className, ...props }: SwitchProps) {
  return (
    <BaseSwitch.Root
      checked={checked}
      className={label === undefined && className ? `${styles.root} ${className}` : styles.root}
      disabled={disabled}
      nativeButton
      onCheckedChange={(next) => onCheckedChange(next)}
      // A <label> around the native button names it; Base UI puts its hidden input outside the label. `htmlFor` ties
      // the label to the button by Base UI's id as well: axe exempts a disabled control's label from colour contrast
      // only when the label points at it or holds an <input>, and a <button> inside the label is neither.
      render={label === undefined ? <button type="button" /> : (buttonProps) => (
        <label className={[choice.label, disabled && choice.labelDisabled, className].filter(Boolean).join(' ')} htmlFor={buttonProps.id}>
          <button type="button" {...buttonProps} />
          <span className={compact ? `${choice.text} ${styles.compactText}` : choice.text}>{label}</span>
        </label>
      )}
      {...(props as ComponentPropsWithRef<typeof BaseSwitch.Root>)}
    >
      <span aria-hidden className={styles.track} />
      <BaseSwitch.Thumb className={styles.thumb} />
    </BaseSwitch.Root>
  )
}
