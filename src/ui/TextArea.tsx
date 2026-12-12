import { Field as BaseField } from '@base-ui/react/field'
import { useEffect, useRef, type ChangeEvent, type ComponentPropsWithRef, type CSSProperties, type FocusEvent, type MouseEvent } from 'react'
import { InField } from './Field'
import fieldStyles from './Field.module.css'
import { useField } from './fieldParts'
import { FieldOutline } from './FieldOutline'
import styles from './TextArea.module.css'

/*
 * A text area that grows with its text (docs/base-ui-target-api.md, TextArea): Base UI's Field.Control rendering a
 * <textarea>, in the app's field frame inside a Field (src/ui/Field.tsx), whose FieldLabel names it, or bare. Its
 * className goes on the frame inside a Field, and on the Field of its own outside one. Its height follows its text
 * between `minRows` and `maxRows`, as MUI's TextareaAutosize did, by CSS's field-sizing (TextArea.module.css).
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

const join = (...names: (string | false | undefined)[]) => names.filter(Boolean).join(' ')

export function TextArea({ value, onValueChange, onChange, minRows, maxRows, appearance = 'field', fill, className, ref, disabled, onBlur, onFocus, ...props }: TextAreaProps) {
  const field = useField()
  const off = Boolean(disabled ?? field?.disabled)
  const focused = useRef(false)
  // MUI's InputBase called onBlur when a bare text area was disabled while it had the focus; MarkdownEditor relies on it.
  useEffect(() => {
    if (appearance === 'bare' && off && focused.current) {
      focused.current = false
      onBlur?.()
    }
  })
  const area = (
    <BaseField.Control
      // Field.Control is typed for an <input>; the <textarea> it renders takes these.
      {...(props as BaseField.Control.Props)}
      className={appearance === 'bare' ? styles.bareArea : join(fieldStyles.control, styles.area)}
      disabled={off}
      onBlur={(event: FocusEvent) => {
        focused.current = false
        onBlur?.(event)
      }}
      onChange={(event: ChangeEvent<HTMLInputElement>) => {
        onChange?.(event as unknown as ChangeEvent<HTMLTextAreaElement>)
        onValueChange?.(event.target.value)
      }}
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
  // A press on the frame around the text puts the focus in the text, as MUI's InputBase did.
  const focusArea = (event: MouseEvent<HTMLDivElement>) => { if (event.target === event.currentTarget) event.currentTarget.querySelector('textarea')?.focus() }
  if (appearance === 'bare') {
    return <BaseField.Root className={join(styles.bare, fill && styles.fill, className)} data-field="" disabled={off} onClick={focusArea}>{area}</BaseField.Root>
  }
  return (
    <InField className={className}>
      <div className={join(fieldStyles.frame, styles.frame, field ? className : undefined)} data-field="" onClick={focusArea}>
        {area}
        <FieldOutline disabled={off} fill={fill} />
      </div>
    </InField>
  )
}
