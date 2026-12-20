import type { ReactNode } from 'react'
import { InputControl, type InputProps } from '../ui/Input'
import { InputFrame } from '../ui/InputFrame'
import styles from './ConditionInput.module.css'

/** A search input with applied conditions before the text. */
export function ConditionInput({ conditions, className, size, leading, trailing, ...props }: InputProps & { conditions: ReactNode }) {
  return (
    <InputFrame className={[conditions && styles.frame, className].filter(Boolean).join(' ')} size={size} leading={leading} trailing={trailing}>
      {conditions}
      <InputControl {...props} />
    </InputFrame>
  )
}
