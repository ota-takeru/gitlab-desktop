import ListSubheader from '@mui/material/ListSubheader'
import type { ComponentPropsWithRef, ReactNode } from 'react'

/*
 * The small heading of a group in a menu or in a Select's list (docs/base-ui-target-api.md, Menu). For now it is
 * MUI's ListSubheader inside (D4 of docs/base-ui-migration.md). MUI's Select gives each child of its list the props
 * of an option, so they all pass to the element.
 */

type NativeProps = Omit<ComponentPropsWithRef<'li'>, 'color' | 'style'>

export interface MenuGroupLabelProps extends NativeProps {
  children: ReactNode
}

export function MenuGroupLabel({ children, ...props }: MenuGroupLabelProps) {
  return <ListSubheader {...props}>{children}</ListSubheader>
}
