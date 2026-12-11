import MuiToggleButton from '@mui/material/ToggleButton'
import MuiToggleButtonGroup from '@mui/material/ToggleButtonGroup'
import { createContext, useContext, type ComponentPropsWithRef, type ReactNode } from 'react'

/*
 * A group of toggle buttons with one value (docs/base-ui-target-api.md, ToggleGroup and ToggleGroupItem). For
 * now it is MUI's ToggleButtonGroup inside (D4 of docs/base-ui-migration.md): this step changes the call sites,
 * s2-actions-internals the inside.
 */

const DenseContext = createContext(false)

type GroupNativeProps = Omit<ComponentPropsWithRef<'div'>, 'aria-label' | 'children' | 'color' | 'defaultValue' | 'onChange' | 'style'>

export interface ToggleGroupProps<T extends string> extends GroupNativeProps {
  value: T
  /** Called with the chosen value. A second press on the chosen item changes nothing. */
  onValueChange: (value: T) => void
  /** The group's name, its `aria-label`. */
  label: string
  disabled?: boolean
  /** 8 px at the sides of each item instead of 12 px, for a group in a toolbar or beside a field. */
  dense?: boolean
  children: ReactNode
}

export function ToggleGroup<T extends string>({ value, onValueChange, label, dense = false, children, ...props }: ToggleGroupProps<T>) {
  // The context stays outside: MUI's group marks its first and last child, so the items are its children.
  return (
    <DenseContext value={dense}>
      <MuiToggleButtonGroup aria-label={label} exclusive onChange={(_, next: T | null) => { if (next !== null) onValueChange(next) }} size="small" value={value} {...props}>
        {children}
      </MuiToggleButtonGroup>
    </DenseContext>
  )
}

type ItemNativeProps = Omit<ComponentPropsWithRef<'button'>, 'aria-label' | 'aria-pressed' | 'children' | 'color' | 'onChange' | 'onClick' | 'style' | 'type' | 'value'>

export interface ToggleGroupItemProps extends ItemNativeProps {
  value: string
  /** The item's name, its `aria-label`, for an item that shows only an icon. */
  label?: string
  children: ReactNode
}

// The items keep their 32 px min-height, so the callers' former smaller block padding changed nothing.
const denseSx = { px: 1 }

// The tooltip prop of the target API comes with s2-actions-internals: here it would add an import of MUI's
// Tooltip, so the callers keep their Tooltip around the item until then.
export function ToggleGroupItem({ label, children, ...props }: ToggleGroupItemProps) {
  const dense = useContext(DenseContext)
  // The label comes after the props, over the aria-label that a Tooltip around the item gives it.
  return <MuiToggleButton sx={dense ? denseSx : undefined} {...props} aria-label={label ?? (props as { 'aria-label'?: string })['aria-label']}>{children}</MuiToggleButton>
}

type ToggleNativeProps = Omit<ComponentPropsWithRef<'button'>, 'aria-label' | 'aria-pressed' | 'children' | 'color' | 'onChange' | 'onClick' | 'style' | 'type' | 'value'>

export interface ToggleProps extends ToggleNativeProps {
  pressed: boolean
  onPressedChange: (pressed: boolean) => void
  /** The button's name, its `aria-label`, for a button that shows only an icon. */
  label?: string
  children: ReactNode
}

/** A toggle button on its own, with the look of an item of a ToggleGroup. */
export function Toggle({ pressed, onPressedChange, label, children, ...props }: ToggleProps) {
  return <MuiToggleButton aria-label={label} onChange={() => onPressedChange(!pressed)} selected={pressed} size="small" value="on" {...props}>{children}</MuiToggleButton>
}
