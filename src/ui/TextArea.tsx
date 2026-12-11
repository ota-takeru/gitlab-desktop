import { Field as BaseField } from '@base-ui/react/field'
import { useEffect, useLayoutEffect, useRef, type ChangeEvent, type ComponentPropsWithRef, type FocusEvent, type MouseEvent, type Ref } from 'react'
import fieldStyles from './Field.module.css'
import { useFieldState } from './fieldParts'
import { FieldOutline, FieldShell } from './FieldShell'
import styles from './TextArea.module.css'

/*
 * A text area that grows with its text (docs/base-ui-target-api.md, TextArea): Base UI's Field.Control rendering a
 * <textarea>, in the app's field frame (src/ui/FieldShell.tsx) or bare. Inside a Field it shows the Field's label,
 * description and error. Its height follows its text between `minRows` and `maxRows`, as MUI's TextareaAutosize did.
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

/** The text's line height in px (Field.module.css and TextArea.module.css). */
const line = 20

/** Sets the text area's height to its text, between minRows and maxRows lines, as MUI's TextareaAutosize did. */
function useAutoHeight(value: string, minRows = 1, maxRows?: number) {
  const ref = useRef<HTMLTextAreaElement>(null)
  useLayoutEffect(() => {
    const area = ref.current
    if (!area) return
    const fit = () => {
      area.style.height = '0px'
      const content = area.scrollHeight
      const height = Math.min(Math.max(content, minRows * line), maxRows === undefined ? Infinity : maxRows * line)
      area.style.height = `${height}px`
      area.style.overflowY = maxRows !== undefined && content > height ? 'auto' : 'hidden'
    }
    fit()
    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(fit)
    observer?.observe(area)
    return () => observer?.disconnect()
  }, [value, minRows, maxRows])
  return ref
}

const join = (...names: (string | false | undefined)[]) => names.filter(Boolean).join(' ')

function setRef<T>(ref: Ref<T> | undefined, value: T | null) {
  if (typeof ref === 'function') ref(value)
  else if (ref) ref.current = value
}

export function TextArea({ value, onValueChange, onChange, minRows, maxRows, appearance = 'field', fill, className, ref, disabled, onBlur, onFocus, ...props }: TextAreaProps) {
  const field = useFieldState(disabled)
  const areaRef = useAutoHeight(value, minRows, maxRows)
  const focused = useRef(false)
  // MUI's InputBase called onBlur when a bare text area was disabled while it had the focus; MarkdownEditor relies on it.
  useEffect(() => {
    if (appearance === 'bare' && field.disabled && focused.current) {
      focused.current = false
      onBlur?.()
    }
  })
  // A name given to the control wins over the Field's label, as it did on MUI's input; Base UI would point at the label.
  const controlProps = props['aria-label'] ? { ...props, 'aria-labelledby': undefined } : props
  const area = (
    <BaseField.Control
      aria-label={field.ariaLabel}
      // Field.Control is typed for an <input>; the <textarea> it renders takes these.
      {...(controlProps as BaseField.Control.Props)}
      className={appearance === 'bare' ? styles.bareArea : join(fieldStyles.control, styles.area)}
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
      ref={(element: HTMLTextAreaElement | null) => {
        areaRef.current = element
        setRef(ref, element)
      }}
      render={<textarea rows={minRows ?? 1} />}
      value={value}
    />
  )
  // A press on the frame around the text puts the focus in the text, as MUI's InputBase did.
  const focusArea = (event: MouseEvent<HTMLDivElement>) => { if (event.target === event.currentTarget) event.currentTarget.querySelector('textarea')?.focus() }
  if (appearance === 'bare') {
    return <BaseField.Root className={join(styles.bare, fill && styles.fill, className)} data-field="" disabled={field.disabled} onClick={focusArea}>{area}</BaseField.Root>
  }
  return (
    <FieldShell className={className} field={field} fill={fill} shrink={value !== ''}>
      <div className={join(fieldStyles.frame, styles.frame)} data-field="" onClick={focusArea}>
        {area}
        <FieldOutline field={field} />
      </div>
    </FieldShell>
  )
}
