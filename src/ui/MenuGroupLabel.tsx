import type { ComponentPropsWithRef, ReactNode } from 'react'
import styles from './MenuGroupLabel.module.css'

/*
 * The small heading of a group in a menu or in a Select's list (docs/base-ui-target-api.md, Menu). MUI's Select,
 * while Select was on MUI, gave each child of its list the props of an option, so they all pass to the element.
 */

type NativeProps = Omit<ComponentPropsWithRef<'li'>, 'color' | 'style'>

export interface MenuGroupLabelProps extends NativeProps {
  children: ReactNode
}

export function MenuGroupLabel({ children, className, ...props }: MenuGroupLabelProps) {
  return <li className={className ? `${styles.label} ${className}` : styles.label} {...props}>{children}</li>
}
