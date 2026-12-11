import { Checkbox as BaseCheckbox } from '@base-ui/react/checkbox'
import type { ComponentPropsWithRef } from 'react'
import styles from './choice.module.css'

/*
 * A checkbox, with its label when one is given (docs/base-ui-target-api.md, Checkbox): Base UI's Checkbox as a native
 * <button>, inside a <label> that names it. The glyphs are Material's check box glyphs, as MUI drew them.
 */

type NativeProps = Omit<ComponentPropsWithRef<'span'>, 'aria-checked' | 'children' | 'color' | 'defaultChecked' | 'onChange' | 'ref' | 'style'>

export interface CheckboxProps extends NativeProps {
  checked: boolean
  onCheckedChange: (checked: boolean) => void
  /** The visible label. Without it, give `aria-label`. */
  label?: string
  disabled?: boolean
}

const checkedPath = 'M19 3H5c-1.11 0-2 .9-2 2v14c0 1.1.89 2 2 2h14c1.11 0 2-.9 2-2V5c0-1.1-.89-2-2-2zm-9 14l-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z'
const uncheckedPath = 'M19 5v14H5V5h14m0-2H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2z'

export function Checkbox({ checked, onCheckedChange, label, disabled, className, ...props }: CheckboxProps) {
  const glyph = <svg aria-hidden className={styles.icon} focusable="false" viewBox="0 0 24 24"><path d={checked ? checkedPath : uncheckedPath} /></svg>
  return (
    <BaseCheckbox.Root
      checked={checked}
      className={label === undefined && className ? `${styles.box} ${className}` : styles.box}
      disabled={disabled}
      nativeButton
      onCheckedChange={(next) => onCheckedChange(next)}
      // A <label> around the native button names it; Base UI puts its hidden input outside the label. `htmlFor` ties
      // the label to the button by Base UI's id as well: axe exempts a disabled control's label from colour contrast
      // only when the label points at it or holds an <input>, and a <button> inside the label is neither.
      render={label === undefined ? <button type="button" /> : (buttonProps) => (
        <label className={[styles.label, disabled && styles.labelDisabled, className].filter(Boolean).join(' ')} htmlFor={buttonProps.id}>
          <button type="button" {...buttonProps} />
          <span className={styles.text}>{label}</span>
        </label>
      )}
      {...(props as ComponentPropsWithRef<typeof BaseCheckbox.Root>)}
    >
      {glyph}
    </BaseCheckbox.Root>
  )
}
