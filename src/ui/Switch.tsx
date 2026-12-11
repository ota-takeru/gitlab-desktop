import FormControlLabel from '@mui/material/FormControlLabel'
import MuiSwitch from '@mui/material/Switch'
import type { ComponentPropsWithRef } from 'react'

/*
 * A switch, with its label when one is given (docs/base-ui-target-api.md, Switch). For now it is MUI's Switch
 * in a FormControlLabel inside (D4 of docs/base-ui-migration.md): this step changes the call sites,
 * s2-actions-internals the inside.
 */

type NativeProps = Omit<ComponentPropsWithRef<'span'>, 'aria-checked' | 'children' | 'color' | 'defaultChecked' | 'onChange' | 'ref' | 'style'>

export interface SwitchProps extends NativeProps {
  checked: boolean
  onCheckedChange: (checked: boolean) => void
  /** The visible label. Without it, give `aria-label`. */
  label?: string
  disabled?: boolean
  /** A muted caption-sized label, for a switch among the conditions of a list. */
  compact?: boolean
}

const compactLabel = { typography: { color: 'text.secondary', variant: 'caption' } } as const

export function Switch({ checked, onCheckedChange, label, disabled, compact, className, 'aria-label': ariaLabel, ...props }: SwitchProps) {
  const control = <MuiSwitch checked={checked} className={label === undefined ? className : undefined} disabled={disabled} onChange={(_, next) => onCheckedChange(next)} slotProps={ariaLabel === undefined ? undefined : { input: { 'aria-label': ariaLabel } }} {...props} />
  return label === undefined ? control : <FormControlLabel className={className} control={control} label={label} slotProps={compact ? compactLabel : undefined} />
}
