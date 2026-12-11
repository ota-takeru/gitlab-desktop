import Chip from '@mui/material/Chip'
import type { ComponentPropsWithRef, ReactElement } from 'react'

/*
 * A count that asks for attention, such as unread comments (docs/base-ui-target-api.md, CountBadge). For now it
 * is MUI's Chip inside (D4 of docs/base-ui-migration.md): this step changes the call sites, s2-actions-internals
 * the inside.
 */

type NativeProps = Omit<ComponentPropsWithRef<'div'>, 'aria-label' | 'children' | 'color' | 'style'>

export interface CountBadgeProps extends NativeProps {
  count: number
  /** What the count is, read instead of the bare number: its `aria-label`. */
  label: string
  icon?: ReactElement
}

export function CountBadge({ count, label, icon, ...props }: CountBadgeProps) {
  // The label goes after the props, so a Tooltip around the badge does not replace it with its title.
  return <Chip color="primary" icon={icon} label={count} size="small" {...props} aria-label={label} />
}
