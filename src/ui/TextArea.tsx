import InputBase from '@mui/material/InputBase'
import TextField from '@mui/material/TextField'
import type { ChangeEvent, ComponentPropsWithRef, FocusEvent } from 'react'
import { gridLine } from '../tokens'
import { useFieldProps } from './fieldParts'

/*
 * A text area that grows with its text (docs/base-ui-target-api.md, TextArea). Inside a Field it shows the
 * Field's label, description and error. For now it is MUI's TextField or InputBase inside (D4 of
 * docs/base-ui-migration.md): this step changes the call sites, s2-inputs-internals the inside.
 */

type NativeProps = Omit<ComponentPropsWithRef<'textarea'>, 'children' | 'color' | 'defaultValue' | 'onBlur' | 'onChange' | 'onFocus' | 'rows' | 'style' | 'value'>

export interface TextAreaProps extends NativeProps {
  value: string
  onValueChange?: (value: string) => void
  onChange?: (event: ChangeEvent<HTMLTextAreaElement>) => void
  minRows?: number
  maxRows?: number
  /**
   * field (default): framed like an Input. bare: no frame, in the code font with 8 px around the text, for the
   * text area of an editor that draws its own frame (MarkdownEditor).
   */
  appearance?: 'field' | 'bare'
  /** Takes the width of its container. */
  fill?: boolean
  /** With `appearance="bare"`, also called without an event when the text area is disabled while it has the focus. */
  onBlur?: (event?: FocusEvent) => void
  onFocus?: (event: FocusEvent) => void
}

const bareSx = { fontFamily: 'code.fontFamily', fontSize: 'body2.fontSize', lineHeight: gridLine(5), px: 1, py: 1 } as const

export function TextArea({ value, onValueChange, onChange, minRows, maxRows, appearance = 'field', fill, className, ref, disabled, placeholder, autoFocus, onBlur, onFocus, ...props }: TextAreaProps) {
  const field = useFieldProps(disabled)
  const change = (event: ChangeEvent<HTMLTextAreaElement>) => {
    onChange?.(event)
    onValueChange?.(event.target.value)
  }
  if (appearance === 'bare') {
    return <InputBase autoFocus={autoFocus} className={className} disabled={field.textField.disabled} fullWidth={fill} inputProps={{ 'aria-label': field.ariaLabel, ...props }} inputRef={ref} maxRows={maxRows} minRows={minRows} multiline onBlur={onBlur} onChange={change} onFocus={onFocus} placeholder={placeholder} sx={bareSx} value={value} />
  }
  return (
    <TextField
      {...field.textField}
      autoFocus={autoFocus}
      className={className}
      fullWidth={fill}
      inputRef={ref}
      maxRows={maxRows}
      minRows={minRows}
      multiline
      onBlur={onBlur}
      onChange={change}
      onFocus={onFocus}
      placeholder={placeholder}
      slotProps={{ htmlInput: { 'aria-label': field.ariaLabel, ...props } }}
      value={value}
    />
  )
}
