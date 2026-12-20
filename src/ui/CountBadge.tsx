import type { ComponentPropsWithRef, ReactElement } from 'react'
import { chipLook, chipStyles } from './chipLook'
import styles from './visuallyHidden.module.css'

/*
 * A count that asks for attention, such as unread comments (docs/base-ui-target-api.md, CountBadge): the app's own
 * chip, filled with the primary colour.
 */

type NativeProps = Omit<ComponentPropsWithRef<'div'>, 'aria-label' | 'children' | 'color' | 'style'>

export interface CountBadgeProps extends NativeProps {
  count: number
  /** What the count is, read instead of the bare number. */
  label: string
  icon?: ReactElement
}

export function CountBadge({ count, label, icon, className, ...props }: CountBadgeProps) {
  // A div has no role that takes a name, so the label is text read in place of the number, which is hidden from it.
  return (
    <div data-tone="primary" className={chipLook(true, false, className)} {...props}>
      {icon ? <span aria-hidden className={chipStyles.icon}>{icon}</span> : null}
      <span aria-hidden className={`${chipStyles.label} ${chipStyles.number}`}>{count}</span>
      <span className={styles.visuallyHidden}>{label}</span>
    </div>
  )
}
