import type { ComponentPropsWithRef, ReactNode } from 'react'
import styles from './NavList.module.css'

/*
 * A list of navigation rows with no padding (docs/base-ui-target-api.md, NavList). Its rows are Pressables given
 * the look of navItem.ts.
 */

type NativeProps = Omit<ComponentPropsWithRef<'ul'>, 'color' | 'style'>

export interface NavListProps extends NativeProps {
  /** The list's name, as aria-label. */
  label?: string
  children: ReactNode
}

export function NavList({ children, className, label, ...props }: NavListProps) {
  return <ul aria-label={label} className={className ? `${styles.list} ${className}` : styles.list} {...props}>{children}</ul>
}
