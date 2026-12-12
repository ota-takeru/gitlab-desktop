import { Field as BaseField } from '@base-ui/react/field'
import type { ReactNode } from 'react'
import styles from './Field.module.css'
import type { FieldState } from './fieldParts'

/*
 * The frame every field control shares: Base UI's Field.Root around the label, the control's frame and the
 * description or error, drawn as MUI's outlined field was under the app's theme (Field.module.css).
 */

const join = (...names: (string | false | undefined)[]) => names.filter(Boolean).join(' ')

interface FieldShellProps {
  field: FieldState
  /** For layout only. */
  className?: string
  /** Takes the width of its container. */
  fill?: boolean
  /** A block that takes the width of its container, as MUI's Autocomplete was. */
  block?: boolean
  /** The label sits on the frame even while the control is empty and has no focus. */
  shrink?: boolean
  children: ReactNode
}

/** The control's root: the label on the frame, the frame (the children) and the text under it. */
export function FieldShell({ field, className, fill, block, shrink, children }: FieldShellProps) {
  const names = join(styles.root, block && styles.block, fill && styles.fill, field.label !== undefined && styles.labelled, shrink && styles.shrink, field.invalid && styles.error, className)
  return (
    <BaseField.Root className={names} disabled={field.disabled} invalid={field.invalid}>
      {field.label === undefined ? null : <BaseField.Label className={styles.label}>{field.label}</BaseField.Label>}
      {children}
      {field.message === undefined ? null : field.invalid
        ? <BaseField.Error className={styles.helper} match>{field.message}</BaseField.Error>
        : <BaseField.Description className={styles.helper}>{field.message}</BaseField.Description>}
    </BaseField.Root>
  )
}

/**
 * The frame's line, which opens a gap for the label when the label sits on it: MUI's notched outline. It is the last
 * child of the frame, which is positioned.
 */
export function FieldOutline({ field }: { field: FieldState }) {
  return (
    <fieldset aria-hidden className={styles.outline}>
      <legend className={styles.legend}>{field.label === undefined ? null : <span>{field.label}</span>}</legend>
    </fieldset>
  )
}
