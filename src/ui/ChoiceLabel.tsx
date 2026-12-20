import type { ComponentPropsWithRef } from 'react'
import styles from './choice.module.css'

interface ChoiceLabelProps extends Omit<ComponentPropsWithRef<'label'>, 'children' | 'htmlFor'> {
  buttonProps: ComponentPropsWithRef<'button'>
  children: string
  disabled?: boolean
  textClassName?: string
}

// Base UI puts the hidden input outside the label. Point at the visible button explicitly so axe
// recognises the label of a disabled control when it checks colour contrast.
export function ChoiceLabel({ buttonProps, children, className, disabled, textClassName, ...props }: ChoiceLabelProps) {
  return (
    <label {...props} className={[styles.label, disabled && styles.labelDisabled, className].filter(Boolean).join(' ')} htmlFor={buttonProps.id}>
      <button type="button" {...buttonProps} />
      <span className={textClassName ? `${styles.text} ${textClassName}` : styles.text}>{children}</span>
    </label>
  )
}
