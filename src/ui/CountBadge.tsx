import type { ComponentPropsWithRef, ReactElement } from 'react'
import { chipLook, chipStyles } from './chipLook'

/*
 * A count that asks for attention, such as unread comments (docs/base-ui-target-api.md, CountBadge): the app's own
 * chip, filled with the primary colour.
 */

type NativeProps = Omit<ComponentPropsWithRef<'div'>, 'aria-label' | 'children' | 'color' | 'style'>

export interface CountBadgeProps extends NativeProps {
  count: number
  /** What the count is, read instead of the bare number: its `aria-label`. */
  label: string
  icon?: ReactElement
}

export function CountBadge({ count, label, icon, className, ...props }: CountBadgeProps) {
  // The label goes after the props, so a Tooltip around the badge does not replace it with its title.
  return (
    <div className={chipLook('primary', true, false, className)} {...props} aria-label={label}>
      {icon ? <span className={chipStyles.icon}>{icon}</span> : null}
      <span className={chipStyles.label}>{count}</span>
    </div>
  )
}
