import { Input as BaseInput } from '@base-ui/react/input'
import { useState, type ChangeEvent, type ComponentPropsWithRef, type ReactNode } from 'react'
import styles from './Field.module.css'
import { useFieldState } from './fieldParts'
import { FieldOutline, FieldShell } from './FieldShell'

/*
 * A one-line text input (docs/base-ui-target-api.md, Input): Base UI's Input in the app's field frame
 * (src/ui/FieldShell.tsx). Inside a Field it shows the Field's label, description and error.
 */

type NativeProps = Omit<ComponentPropsWithRef<'input'>, 'children' | 'color' | 'defaultValue' | 'onChange' | 'size' | 'style' | 'type' | 'value'>

export interface InputProps extends NativeProps {
  /** Without it the input keeps its own text, as in the UI catalog's samples. */
  value?: string
  onValueChange?: (value: string) => void
  onChange?: (event: ChangeEvent<HTMLInputElement>) => void
  type?: 'text' | 'password' | 'date' | 'search'
  /** 28 px, for a toolbar. */
  size?: 'dense'
  /** Shown before the text, such as a search icon. */
  leading?: ReactNode
  /** Shown after the text, such as a submit button or a match count. */
  trailing?: ReactNode
  /**
   * Shown after `leading` and before the text, such as the applied conditions of a search field. With it the
   * field wraps onto more rows, and the text keeps at least 160 px.
   */
  tags?: ReactNode
  /** Takes the width of its container. */
  fill?: boolean
}

const join = (...names: (string | false | undefined)[]) => names.filter(Boolean).join(' ')

export function Input({ value, onValueChange, onChange, type, size, leading, trailing, tags, fill, className, disabled, ...props }: InputProps) {
  const field = useFieldState(disabled)
  // Whether an input without `value` holds text, which keeps the label on the frame's line.
  const [typed, setTyped] = useState(false)
  const filled = value === undefined ? typed : value !== ''
  const frame = join(styles.frame, size === 'dense' && styles.dense, leading !== undefined || tags !== undefined ? styles.leading : undefined, trailing !== undefined && styles.trailing, tags !== undefined && styles.tagged)
  return (
    <FieldShell className={className} field={field} fill={fill} shrink={filled || leading !== undefined || tags !== undefined || type === 'date'}>
      {/* A press on the frame around the text puts the focus in the text, as MUI's InputBase did. */}
      <div className={frame} data-field="" onClick={(event) => { if (event.target === event.currentTarget) event.currentTarget.querySelector('input')?.focus() }}>
        {leading === undefined ? null : <div className={`${styles.adornment} ${styles.start}`}>{leading}</div>}
        {tags}
        <BaseInput
          aria-label={field.ariaLabel}
          {...props}
          // A name given to the control wins over the Field's label, as it did on MUI's input; Base UI would point at the label.
          {...(props['aria-label'] ? { 'aria-labelledby': undefined } : null)}
          className={styles.control}
          onChange={(event: ChangeEvent<HTMLInputElement>) => {
            if (value === undefined) setTyped(event.target.value !== '')
            onChange?.(event)
            onValueChange?.(event.target.value)
          }}
          type={type}
          value={value}
        />
        {trailing === undefined ? null : <div className={`${styles.adornment} ${styles.end}`}>{trailing}</div>}
        <FieldOutline field={field} />
      </div>
    </FieldShell>
  )
}
