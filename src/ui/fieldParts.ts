import { createContext, useContext, type ReactNode } from 'react'

/* The parts of a Field, which the control inside it shows (src/ui/Field.tsx). */

export interface FieldParts {
  label?: ReactNode
  labelHidden?: boolean
  description?: ReactNode
  error?: ReactNode | boolean
  disabled?: boolean
}

export const FieldContext = createContext<FieldParts | null>(null)

/** The props of MUI's TextField that show the parts of the Field around a control. */
export function useFieldProps(disabled: boolean | undefined) {
  const parts = useContext(FieldContext)
  const { label, labelHidden, description, error, disabled: fieldDisabled } = parts ?? {}
  const message = typeof error === 'boolean' || error == null ? description : error
  return {
    inField: parts !== null,
    ariaLabel: labelHidden && typeof label === 'string' ? label : undefined,
    textField: {
      disabled: disabled ?? fieldDisabled,
      error: Boolean(error),
      helperText: message ?? undefined,
      label: labelHidden ? undefined : label,
    },
  }
}
