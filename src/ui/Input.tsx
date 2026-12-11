import InputAdornment from '@mui/material/InputAdornment'
import TextField from '@mui/material/TextField'
import type { ChangeEvent, ComponentPropsWithRef, ReactNode } from 'react'
import { useFieldProps } from './fieldParts'

/*
 * A one-line text input (docs/base-ui-target-api.md, Input). Inside a Field it shows the Field's label,
 * description and error. For now it is MUI's TextField inside (D4 of docs/base-ui-migration.md): this step
 * changes the call sites, s2-inputs-internals the inside.
 */

// MUI's fields take the theme's 28 px size as size="dense" (the theme's MuiOutlinedInput). The declarations sit
// here, with the only component that passes it, so that no MUI field is named outside src/ui.
declare module '@mui/material/InputBase' {
  interface InputBasePropsSizeOverrides {
    /** 28px, for fields in a toolbar. */
    dense: true
  }
}

declare module '@mui/material/TextField' {
  interface TextFieldPropsSizeOverrides {
    /** 28px, for fields in a toolbar. */
    dense: true
  }
}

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

const taggedSx = { flexWrap: 'wrap', '& .MuiInputBase-input': { flex: 1, minWidth: 160, width: 'auto' } } as const
const dateLabel = { shrink: true } as const

export function Input({ value, onValueChange, onChange, type, size, leading, trailing, tags, fill, className, ref, disabled, placeholder, autoFocus, autoComplete, ...props }: InputProps) {
  const field = useFieldProps(disabled)
  const start = leading === undefined && tags === undefined ? undefined : <>
    {leading === undefined ? null : <InputAdornment position="start">{leading}</InputAdornment>}
    {tags}
  </>
  return (
    <TextField
      {...field.textField}
      autoComplete={autoComplete}
      autoFocus={autoFocus}
      className={className}
      fullWidth={fill}
      inputRef={ref}
      onChange={(event: ChangeEvent<HTMLInputElement>) => {
        onChange?.(event)
        onValueChange?.(event.target.value)
      }}
      placeholder={placeholder}
      size={size}
      slotProps={{
        htmlInput: { 'aria-label': field.ariaLabel, ...props },
        input: {
          startAdornment: start,
          endAdornment: trailing === undefined ? undefined : <InputAdornment position="end">{trailing}</InputAdornment>,
          sx: tags === undefined ? undefined : taggedSx,
        },
        inputLabel: type === 'date' ? dateLabel : undefined,
      }}
      type={type}
      value={value}
    />
  )
}
