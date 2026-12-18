import { Bar } from './Row'
import { Input as BaseInput } from '@base-ui/react/input'
import type { ChangeEvent, ComponentPropsWithRef, ReactNode } from 'react'
import { InField } from './Field'
import styles from './Field.module.css'
import { useField } from './fieldParts'
import { FieldOutline } from './FieldOutline'

/*
 * A one-line text input (docs/base-ui-target-api.md, Input): Base UI's Input in the app's field frame, inside a Field
 * (src/ui/Field.tsx), whose FieldLabel names it. Its className goes on the frame inside a Field, and on the Field of
 * its own outside one.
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
  const field = useField()
  const off = Boolean(disabled ?? field?.disabled)
  const frame = join(styles.frame, size === 'dense' && styles.dense, leading !== undefined || tags !== undefined ? styles.leading : undefined, trailing !== undefined && styles.trailing, tags !== undefined && styles.tagged, field ? className : undefined)
  return (
    <InField className={className}>
      {/* A press on the frame around the text puts the focus in the text, as MUI's InputBase did. */}
      <div className={frame} data-field="" onClick={(event) => { if (event.target === event.currentTarget) event.currentTarget.querySelector('input')?.focus() }}>
        {leading === undefined ? null : <div className={`${styles.adornment} ${styles.start}`}>{leading}</div>}
        {tags}
        <BaseInput
          {...props}
          className={styles.control}
          disabled={off}
          onChange={(event: ChangeEvent<HTMLInputElement>) => {
            onChange?.(event)
            onValueChange?.(event.target.value)
          }}
          type={type}
          value={value}
        />
        {trailing === undefined ? null : <Bar className={`${styles.adornment} ${styles.end}`} end={trailing} />}
        <FieldOutline disabled={off} fill={fill} pinned={leading !== undefined || tags !== undefined || type === 'date'} />
      </div>
    </InField>
  )
}
