import List from '@mui/material/List'
import type { ComponentPropsWithRef, ReactNode } from 'react'

/*
 * A list of navigation rows with no padding (docs/base-ui-target-api.md, NavList). For now it is MUI's List
 * inside (D4 of docs/base-ui-migration.md). Its rows are Pressables given the look of navItem.ts.
 */

type NativeProps = Omit<ComponentPropsWithRef<'ul'>, 'color' | 'style'>

export interface NavListProps extends NativeProps {
  /** The list's name, as aria-label. */
  label?: string
  children: ReactNode
}

export function NavList({ children, label, ...props }: NavListProps) {
  return <List aria-label={label} disablePadding {...props}>{children}</List>
}
