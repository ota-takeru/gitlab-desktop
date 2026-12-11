import { Toggle as BaseToggle } from '@base-ui/react/toggle'
import { ToggleGroup as BaseToggleGroup } from '@base-ui/react/toggle-group'
import { createContext, useContext, type ComponentPropsWithRef, type ReactNode } from 'react'
import styles from './ToggleGroup.module.css'
import { Tooltip } from './Tooltip'

/*
 * A group of toggle buttons with one value (docs/base-ui-target-api.md, ToggleGroup and ToggleGroupItem), and a
 * toggle button on its own with the same look (Toggle): Base UI's ToggleGroup and Toggle.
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

export function ToggleGroup<T extends string>({ value, onValueChange, label, dense = false, className, children, ...props }: ToggleGroupProps<T>) {
  return (
    <DenseContext value={dense}>
      <BaseToggleGroup<T>
        aria-label={label}
        className={className ? `${styles.group} ${className}` : styles.group}
        // Base UI empties the value when the chosen item is pressed again; the group keeps one value instead.
        onValueChange={(next) => { if (next[0] !== undefined) onValueChange(next[0]) }}
        value={[value]}
        {...props}
      >
        {children}
      </BaseToggleGroup>
    </DenseContext>
  )
}

type ItemNativeProps = Omit<ComponentPropsWithRef<'button'>, 'aria-label' | 'aria-pressed' | 'children' | 'color' | 'defaultValue' | 'onChange' | 'onClick' | 'style' | 'type' | 'value'>

export interface ToggleGroupItemProps extends ItemNativeProps {
  value: string
  /** The item's name, its `aria-label`, for an item that shows only an icon. */
  label?: string
  /** A tooltip; an empty one shows nothing. The label stays the item's name. */
  tooltip?: ReactNode
  children: ReactNode
}

export function ToggleGroupItem({ label, tooltip, className, children, ...props }: ToggleGroupItemProps) {
  const dense = useContext(DenseContext)
  const names = [styles.item, dense && styles.dense, className].filter(Boolean).join(' ')
  const item = <BaseToggle className={names} {...props} {...(label === undefined ? null : { 'aria-label': label })}>{children}</BaseToggle>
  return tooltip === undefined ? item : <Tooltip content={tooltip}>{item}</Tooltip>
}

type ToggleNativeProps = Omit<ComponentPropsWithRef<'button'>, 'aria-label' | 'aria-pressed' | 'children' | 'color' | 'defaultValue' | 'onChange' | 'onClick' | 'style' | 'type' | 'value'>

export interface ToggleProps extends ToggleNativeProps {
  pressed: boolean
  onPressedChange: (pressed: boolean) => void
  /** The button's name, its `aria-label`, for a button that shows only an icon. */
  label?: string
  children: ReactNode
}

/** A toggle button on its own, with the look of an item of a ToggleGroup. */
export function Toggle({ pressed, onPressedChange, label, className, children, ...props }: ToggleProps) {
  return <BaseToggle aria-label={label} className={className ? `${styles.item} ${className}` : styles.item} onPressedChange={onPressedChange} pressed={pressed} {...props}>{children}</BaseToggle>
}
