import { Toolbar as BaseToolbar } from '@base-ui/react/toolbar'
import type { ComponentPropsWithRef, ReactElement } from 'react'

/*
 * A row of controls with one tab stop, whose arrow keys, Home and End move between its items (docs/base-ui-target-api.md,
 * Toolbar and ToolbarItem): Base UI's Toolbar. The row draws nothing of its own; its items keep their look.
 */

export interface ToolbarProps extends Omit<ComponentPropsWithRef<'div'>, 'aria-label' | 'role'> {
  /** The row's name, its `aria-label`. */
  label: string
}

/** The focus stops at the ends instead of going round. */
export function Toolbar({ label, ...props }: ToolbarProps) {
  return <BaseToolbar.Root aria-label={label} loopFocus={false} {...props} />
}

/**
 * Makes its child, a button, one of the toolbar's items. Other props go to the child too, so a Tooltip or MenuTrigger
 * around the item reaches the button.
 */
export function ToolbarItem({ children, ...props }: Omit<ComponentPropsWithRef<'button'>, 'children'> & { children: ReactElement }) {
  return <BaseToolbar.Button render={children} {...props} />
}
