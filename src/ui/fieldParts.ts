import { createContext, useContext, type ReactNode } from 'react'

/* The parts of a Field, which the control inside it shows (src/ui/Field.tsx), around its frame (src/ui/FieldShell.tsx). */

export interface FieldParts {
  label?: ReactNode
  labelHidden?: boolean
  description?: ReactNode
  error?: ReactNode | boolean
  disabled?: boolean
}

export const FieldContext = createContext<FieldParts | null>(null)

export interface FieldState {
  inField: boolean
  /** The label shown on the frame; undefined when it is hidden or there is none. */
  label?: ReactNode
  /** The hidden label, for the control's aria-label. */
  ariaLabel?: string
  /** The error, or else the description, shown under the frame. */
  message?: ReactNode
  invalid: boolean
  disabled: boolean
}

/** The parts of the Field around a control, with the control's own `disabled`. */
export function useFieldState(disabled: boolean | undefined): FieldState {
  const parts = useContext(FieldContext)
  const { label, labelHidden, description, error, disabled: fieldDisabled } = parts ?? {}
  const message = typeof error === 'boolean' || error == null ? description : error
  return {
    inField: parts !== null,
    label: labelHidden || label == null ? undefined : label,
    ariaLabel: labelHidden && typeof label === 'string' ? label : undefined,
    message: message ?? undefined,
    invalid: Boolean(error),
    disabled: Boolean(disabled ?? fieldDisabled),
  }
}
