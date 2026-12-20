import { Field as BaseField } from '@base-ui/react/field'
import { useEffect, useRef, type ComponentPropsWithRef, type CSSProperties, type FocusEvent } from 'react'
import fieldStyles from './Field.module.css'
import styles from './TextArea.module.css'
import { InputFrame } from './InputFrame'

/*
 * A text area that grows with its text (docs/base-ui-target-api.md, TextArea): Base UI's Field.Control rendering a
 * <textarea>, in the app's field frame inside a Field (src/ui/Field.tsx), whose FieldLabel names it, or bare. Its height follows its text
 * between `minRows` and `maxRows`, as MUI's TextareaAutosize did, by CSS's field-sizing (TextArea.module.css).
 */

type NativeProps = Omit<ComponentPropsWithRef<'textarea'>, 'children' | 'color' | 'defaultValue' | 'onBlur' | 'onChange' | 'onFocus' | 'rows' | 'style' | 'value'>

export interface TextAreaProps extends NativeProps {
  value: string
  onValueChange?: (value: string) => void
  minRows?: number
  maxRows?: number
  /** In an editor, also called without an event when disabled while focused. */
  onBlur?: (event?: FocusEvent) => void
  onFocus?: (event: FocusEvent) => void
}

const join = (...names: (string | false | undefined)[]) => names.filter(Boolean).join(' ')

export function TextArea(props: TextAreaProps) {
  return <TextAreaControl {...props} />
}

/** A text area for an editor that draws its own frame. */
export function EditorTextArea(props: TextAreaProps) {
  return <TextAreaControl {...props} inEditor />
}

function TextAreaControl({ value, onValueChange, minRows, maxRows, inEditor = false, className, ref, disabled, onBlur, onFocus, ...props }: TextAreaProps & { inEditor?: boolean }) {
  const focused = useRef(false)
  // MUI's InputBase called onBlur when a bare text area was disabled while it had the focus; MarkdownEditor relies on it.
  useEffect(() => {
    if (inEditor && disabled && focused.current) {
      focused.current = false
      onBlur?.()
    }
  })
  const area = (
    <BaseField.Control
      // Field.Control is typed for an <input>; the <textarea> it renders takes these.
      {...(props as BaseField.Control.Props)}
      className={inEditor ? styles.bareArea : join(fieldStyles.control, styles.area)}
      disabled={disabled}
      onBlur={(event: FocusEvent) => {
        focused.current = false
        onBlur?.(event)
      }}
      onValueChange={value => onValueChange?.(value)}
      onFocus={(event: FocusEvent) => {
        focused.current = true
        onFocus?.(event)
      }}
      ref={ref}
      render={<textarea rows={minRows ?? 1} />}
      // The rows the height stays between (TextArea.module.css).
      style={{ '--min-rows': minRows ?? 1, '--max-rows': maxRows ?? 'none' } as CSSProperties}
      value={value}
    />
  )
  return <InputFrame className={join(inEditor ? styles.bare : styles.frame, className)}>{area}</InputFrame>
}
