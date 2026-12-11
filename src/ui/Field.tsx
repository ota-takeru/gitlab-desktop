import type { ReactNode } from 'react'
import { FieldContext } from './fieldParts'

/*
 * The label, description and error of one control (docs/base-ui-target-api.md, Field). Its child is an Input,
 * TextArea, Select or Combobox. For now the control inside is MUI's TextField, which draws the label in its frame
 * (D4 of docs/base-ui-migration.md), so Field renders nothing of its own and hands these parts to the control.
 * s2-inputs-internals builds it on Base UI's Field.
 */

export interface FieldProps {
  label?: ReactNode
  /** The label is not shown and becomes the control's `aria-label`; give it as text. */
  labelHidden?: boolean
  /** The explanation under the control. */
  description?: ReactNode
  /** Marks the control as wrong; a text is shown under the control in place of the description. */
  error?: ReactNode | boolean
  disabled?: boolean
  children: ReactNode
}

export function Field({ children, ...parts }: FieldProps) {
  return <FieldContext.Provider value={parts}>{children}</FieldContext.Provider>
}
