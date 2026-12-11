import { Radio as BaseRadio } from '@base-ui/react/radio'
import { RadioGroup as BaseRadioGroup } from '@base-ui/react/radio-group'
import type { ComponentPropsWithRef, ReactNode } from 'react'
import choice from './choice.module.css'
import styles from './Radio.module.css'

/*
 * A group of radio buttons (docs/base-ui-target-api.md, RadioGroup and Radio): Base UI's RadioGroup, and Radio as a
 * native <button> inside a <label> that names it. The glyphs are Material's radio button glyphs, as MUI drew them.
 */

type GroupNativeProps = Omit<ComponentPropsWithRef<'div'>, 'aria-label' | 'children' | 'defaultValue' | 'onChange' | 'style'>

export interface RadioGroupProps extends GroupNativeProps {
  value: string
  onValueChange: (value: string) => void
  /** The group's name, its `aria-label`. */
  label: string
  children: ReactNode
}

export function RadioGroup({ value, onValueChange, label, className, children, ...props }: RadioGroupProps) {
  return (
    <BaseRadioGroup aria-label={label} className={className ? `${styles.group} ${className}` : styles.group} onValueChange={(next) => onValueChange(next as string)} value={value} {...props}>
      {children}
    </BaseRadioGroup>
  )
}

type RadioNativeProps = Omit<ComponentPropsWithRef<'label'>, 'children' | 'color' | 'onChange' | 'style'>

export interface RadioProps extends RadioNativeProps {
  value: string
  label: string
  disabled?: boolean
}

const ringPath = 'M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 18c-4.42 0-8-3.58-8-8s3.58-8 8-8 8 3.58 8 8-3.58 8-8 8z'
const dotPath = 'M8.465 8.465C9.37 7.56 10.62 7 12 7C14.76 7 17 9.24 17 12C17 13.38 16.44 14.63 15.535 15.535C14.63 16.44 13.38 17 12 17C9.24 17 7 14.76 7 12C7 10.62 7.56 9.37 8.465 8.465Z'

export function Radio({ value, label, disabled, className, ...props }: RadioProps) {
  return (
    <BaseRadio.Root
      className={choice.box}
      disabled={disabled}
      nativeButton
      // A <label> around the native button names it; Base UI puts its hidden input outside the label. `htmlFor` ties
      // the label to the button by Base UI's id as well: axe exempts a disabled control's label from colour contrast
      // only when the label points at it or holds an <input>, and a <button> inside the label is neither.
      render={(buttonProps) => (
        <label className={[choice.label, disabled && choice.labelDisabled, className].filter(Boolean).join(' ')} htmlFor={buttonProps.id} {...props}>
          <button type="button" {...buttonProps} />
          <span className={`${choice.text} ${styles.text}`}>{label}</span>
        </label>
      )}
      value={value}
    >
      <span aria-hidden className={styles.icons}>
        <svg className={choice.icon} focusable="false" viewBox="0 0 24 24"><path d={ringPath} /></svg>
        <svg className={`${choice.icon} ${styles.dot}`} focusable="false" viewBox="0 0 24 24"><path d={dotPath} /></svg>
      </span>
    </BaseRadio.Root>
  )
}
