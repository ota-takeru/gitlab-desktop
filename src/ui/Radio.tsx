import FormControlLabel from '@mui/material/FormControlLabel'
import MuiRadio from '@mui/material/Radio'
import MuiRadioGroup from '@mui/material/RadioGroup'
import type { ComponentPropsWithRef, ReactNode } from 'react'

/*
 * A group of radio buttons (docs/base-ui-target-api.md, RadioGroup and Radio). For now it is MUI's RadioGroup,
 * and Radio in a FormControlLabel, inside (D4 of docs/base-ui-migration.md): this step changes the call sites,
 * s2-actions-internals the inside.
 */

type GroupNativeProps = Omit<ComponentPropsWithRef<'div'>, 'aria-label' | 'children' | 'defaultValue' | 'onChange' | 'style'>

export interface RadioGroupProps extends GroupNativeProps {
  value: string
  onValueChange: (value: string) => void
  /** The group's name, its `aria-label`. */
  label: string
  children: ReactNode
}

export function RadioGroup({ value, onValueChange, label, children, ...props }: RadioGroupProps) {
  return <MuiRadioGroup aria-label={label} onChange={(event) => onValueChange(event.target.value)} value={value} {...props}>{children}</MuiRadioGroup>
}

type RadioNativeProps = Omit<ComponentPropsWithRef<'label'>, 'children' | 'color' | 'onChange' | 'style'>

export interface RadioProps extends RadioNativeProps {
  value: string
  label: string
  disabled?: boolean
}

// A choice may be a long value, such as a host name, so the label breaks anywhere.
const labelSlot = { typography: { sx: { overflowWrap: 'anywhere' }, variant: 'body2' } } as const

export function Radio({ value, label, disabled, ...props }: RadioProps) {
  return <FormControlLabel control={<MuiRadio disabled={disabled} />} label={label} slotProps={labelSlot} value={value} {...props} />
}
