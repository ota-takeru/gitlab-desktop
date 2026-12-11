import MuiCheckbox from '@mui/material/Checkbox'
import FormControlLabel from '@mui/material/FormControlLabel'
import type { ComponentPropsWithRef } from 'react'

/*
 * A checkbox, with its label when one is given (docs/base-ui-target-api.md, Checkbox). For now it is MUI's
 * Checkbox in a FormControlLabel inside (D4 of docs/base-ui-migration.md): this step changes the call sites,
 * s2-actions-internals the inside.
 */

type NativeProps = Omit<ComponentPropsWithRef<'span'>, 'aria-checked' | 'children' | 'color' | 'defaultChecked' | 'onChange' | 'ref' | 'style'>

export interface CheckboxProps extends NativeProps {
  checked: boolean
  onCheckedChange: (checked: boolean) => void
  /** The visible label. Without it, give `aria-label`. */
  label?: string
  disabled?: boolean
}

export function Checkbox({ checked, onCheckedChange, label, disabled, className, 'aria-label': ariaLabel, ...props }: CheckboxProps) {
  const box = <MuiCheckbox checked={checked} className={label === undefined ? className : undefined} disabled={disabled} onChange={(_, next) => onCheckedChange(next)} slotProps={ariaLabel === undefined ? undefined : { input: { 'aria-label': ariaLabel } }} {...props} />
  return label === undefined ? box : <FormControlLabel className={className} control={box} label={label} />
}
