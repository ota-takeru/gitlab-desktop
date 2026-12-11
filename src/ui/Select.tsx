import MenuItem from '@mui/material/MenuItem'
import MuiSelect, { type SelectChangeEvent } from '@mui/material/Select'
import TextField from '@mui/material/TextField'
import type { ComponentPropsWithRef, ReactNode } from 'react'
import { useFieldProps } from './fieldParts'

/*
 * A pull-down that chooses one of its items (docs/base-ui-target-api.md, Select and SelectItem). Inside a Field
 * it shows the Field's label, description and error. For now it is MUI's Select and MenuItem inside (D4 of
 * docs/base-ui-migration.md): this step changes the call sites, s2-inputs-internals the inside.
 */

export interface SelectProps<Value extends string> {
  value: Value
  onValueChange: (value: Value) => void
  /** What the closed pull-down shows for a value; by default the children of the chosen item. */
  renderValue?: (value: Value) => ReactNode
  /** field (default): framed like an Input. pill: on the pane's own surface, beside switches and chips. */
  appearance?: 'field' | 'pill'
  /** 28 px, for a toolbar. */
  size?: 'dense'
  /** The name of the pull-down when it is not in a Field with a visible label (its `aria-label`). */
  label?: string
  disabled?: boolean
  /** For layout only. */
  className?: string
  children: ReactNode
}

const pillSx = { bgcolor: 'transparent', typography: 'body2', '& .MuiSelect-icon': { fontSize: 18 } } as const

export function Select<Value extends string>({ value, onValueChange, renderValue, appearance = 'field', size, label, disabled, className, children }: SelectProps<Value>) {
  const field = useFieldProps(disabled)
  const change = (event: SelectChangeEvent<Value>) => onValueChange(event.target.value as Value)
  if (field.inField) {
    return (
      <TextField {...field.textField} className={className} onChange={(event) => onValueChange(event.target.value as Value)} select size={size} slotProps={{ select: { 'aria-label': label ?? field.ariaLabel, renderValue: renderValue as ((value: unknown) => ReactNode) | undefined } }} value={value}>
        {children}
      </TextField>
    )
  }
  return (
    <MuiSelect<Value> aria-label={label} className={className} disabled={disabled} displayEmpty onChange={change} renderValue={renderValue} size={size} sx={appearance === 'pill' ? pillSx : undefined} value={value}>
      {children}
    </MuiSelect>
  )
}

type NativeItemProps = Omit<ComponentPropsWithRef<'li'>, 'children' | 'color' | 'style' | 'value'>

export interface SelectItemProps extends NativeItemProps {
  value: string
  /** In the code font, such as a branch name. */
  mono?: boolean
  children: ReactNode
}

const monoItemSx = { fontFamily: 'code.fontFamily' } as const

/* MUI's Select reads `value` from its children and adds its own props to each; they pass on to MenuItem. */
export function SelectItem({ mono, ...props }: SelectItemProps) {
  return <MenuItem sx={mono ? monoItemSx : undefined} {...props} />
}
