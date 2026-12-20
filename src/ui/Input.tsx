import { Input as BaseInput } from '@base-ui/react/input'
import type { ComponentPropsWithRef } from 'react'
import { InputFrame, type InputFrameProps } from './InputFrame'
import styles from './Field.module.css'

type NativeProps = Omit<ComponentPropsWithRef<'input'>, 'children' | 'color' | 'defaultValue' | 'onChange' | 'size' | 'style' | 'type' | 'value'>

export interface InputProps extends NativeProps, Omit<InputFrameProps, 'children'> {
  /** Without it the input keeps its own text, as in the UI catalog's samples. */
  value?: string
  onValueChange?: (value: string) => void
  type?: 'text' | 'password' | 'date' | 'search'
}

export function Input({ size, leading, trailing, className, ...props }: InputProps) {
  return (
    <InputFrame className={className} size={size} leading={leading} trailing={trailing}>
      <InputControl {...props} />
    </InputFrame>
  )
}

/** The text control inside an InputFrame. */
export function InputControl({ value, onValueChange, type, ...props }: Omit<InputProps, keyof InputFrameProps>) {
  return <BaseInput {...props} className={styles.control} onValueChange={value => onValueChange?.(value)} type={type} value={value} />
}
