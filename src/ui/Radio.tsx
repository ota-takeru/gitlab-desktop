import { Radio as BaseRadio } from '@base-ui/react/radio'
import { RadioGroup as BaseRadioGroup } from '@base-ui/react/radio-group'
import type { ComponentPropsWithRef, ReactNode } from 'react'
import choice from './choice.module.css'
import { ChoiceLabel } from './ChoiceLabel'
import styles from './Radio.module.css'
import { dotPath, ringPath } from './radioPaths'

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
  children: string
  disabled?: boolean
}

export function Radio({ value, children, disabled, className, ...props }: RadioProps) {
  return (
    <BaseRadio.Root
      className={choice.box}
      disabled={disabled}
      nativeButton
      render={(buttonProps) => (
        <ChoiceLabel buttonProps={buttonProps} className={className} disabled={disabled} textClassName={styles.text} {...props}>{children}</ChoiceLabel>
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
